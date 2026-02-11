require("dotenv").config();
const express = require("express");
const http = require("http");
const cors = require("cors");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const User = require("./models/User");
const GroupMessage = require("./models/GroupMessage");
const PrivateMessage = require("./models/PrivateMessage");

const app = express();
const server = http.createServer(app);
const { Server } = require("socket.io");

const io = new Server(server, {
  cors: { origin: "*", methods: ["GET", "POST"] }
});

const PORT = process.env.PORT || 3000;
const ROOMS = ["devops", "cloud computing", "covid19", "sports", "nodeJS"];

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve frontend files
app.use("/public", express.static(__dirname + "/public"));
app.use("/view", express.static(__dirname + "/view"));

function signToken(payload) {
  return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: "2h" });
}

function authMiddleware(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) return res.status(401).json({ message: "Missing token" });
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (e) {
    return res.status(401).json({ message: "Invalid token" });
  }
}

// Home
app.get("/", (req, res) => res.redirect("/view/login.html"));

// Rooms
app.get("/api/rooms", (req, res) => {
  res.json({ rooms: ROOMS });
});

// ✅ Signup (UPDATED error handling)
app.post("/api/signup", async (req, res) => {
  try {
    const { username, firstname, lastname, password } = req.body;

    if (!username || !firstname || !lastname || !password) {
      return res.status(400).json({ message: "All fields are required." });
    }

    const existing = await User.findOne({ username: username.trim() });
    if (existing) {
      return res.status(409).json({ message: "Username already exists." });
    }

    const hashed = await bcrypt.hash(password, 10);

    const user = await User.create({
      username: username.trim(),
      firstname: firstname.trim(),
      lastname: lastname.trim(),
      password: hashed
    });

    return res.status(201).json({
      message: "Signup successful",
      user: { username: user.username, firstname: user.firstname, lastname: user.lastname }
    });
  } catch (err) {
    // ✅ Mongoose validation errors (bad username, minlength, etc.)
    if (err.name === "ValidationError") {
      const firstMsg = Object.values(err.errors)[0]?.message || err.message;
      return res.status(400).json({ message: firstMsg });
    }

    // ✅ Duplicate username error from DB unique index
    if (err.code === 11000) {
      return res.status(409).json({ message: "Username already exists." });
    }

    // ✅ Other errors
    return res.status(500).json({ message: err.message || "Server error" });
  }
});

// Login
app.post("/api/login", async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ message: "Missing username/password" });

    const user = await User.findOne({ username: username.trim() });
    if (!user) return res.status(401).json({ message: "Invalid credentials" });

    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(401).json({ message: "Invalid credentials" });

    const token = signToken({ username: user.username });

    return res.json({
      message: "Login successful",
      token,
      user: { username: user.username, firstname: user.firstname, lastname: user.lastname }
    });
  } catch (err) {
    return res.status(500).json({ message: "Server error", error: err.message });
  }
});

// List users (for private chat dropdown)
app.get("/api/users", authMiddleware, async (req, res) => {
  const users = await User.find({}, { username: 1, firstname: 1, lastname: 1, _id: 0 }).sort({ username: 1 });
  res.json({ users });
});

// Load group messages by room
app.get("/api/messages/group/:room", authMiddleware, async (req, res) => {
  const room = req.params.room;
  const messages = await GroupMessage.find({ room }).sort({ date_sent: 1 }).limit(200);
  res.json({ messages });
});

// Load private messages with another user
app.get("/api/messages/private/:otherUser", authMiddleware, async (req, res) => {
  const me = req.user.username;
  const other = req.params.otherUser;

  const messages = await PrivateMessage.find({
    $or: [
      { from_user: me, to_user: other },
      { from_user: other, to_user: me }
    ]
  })
    .sort({ date_sent: 1 })
    .limit(200);

  res.json({ messages });
});

// Socket auth
io.use((socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error("Missing token"));
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    socket.user = decoded;
    next();
  } catch {
    next(new Error("Invalid token"));
  }
});

const onlineUsers = new Map(); // username -> socket.id

io.on("connection", (socket) => {
  const username = socket.user.username;
  onlineUsers.set(username, socket.id);

  socket.on("disconnect", () => {
    onlineUsers.delete(username);
  });

  socket.on("joinRoom", async ({ room }) => {
    if (!ROOMS.includes(room)) return;

    for (const r of socket.rooms) {
      if (r !== socket.id) socket.leave(r);
    }

    socket.join(room);
    socket.emit("roomJoined", { room });
    socket.to(room).emit("systemMsg", { message: `${username} joined ${room}` });
  });

  socket.on("leaveRoom", ({ room }) => {
    socket.leave(room);
    socket.emit("roomLeft", { room });
    socket.to(room).emit("systemMsg", { message: `${username} left ${room}` });
  });

  // ✅ UPDATED ONLY: enforce "only chat within the room they joined"
  socket.on("groupMessage", async ({ room, message }) => {
    if (!room || !message) return;
    if (!ROOMS.includes(room)) return;

    // ✅ must be in the room to send messages to it
    if (!socket.rooms.has(room)) {
      socket.emit("systemMsg", { message: "You are not in this room." });
      return;
    }

    const doc = await GroupMessage.create({
      from_user: username,
      room,
      message
    });

    io.to(room).emit("groupMessage", {
      from_user: doc.from_user,
      room: doc.room,
      message: doc.message,
      date_sent: doc.date_sent
    });
  });

  socket.on("privateMessage", async ({ to_user, message }) => {
    if (!to_user || !message) return;
    if (to_user === username) return;

    const doc = await PrivateMessage.create({
      from_user: username,
      to_user,
      message
    });

    socket.emit("privateMessage", doc);

    const toSocketId = onlineUsers.get(to_user);
    if (toSocketId) {
      io.to(toSocketId).emit("privateMessage", doc);
    }
  });

  socket.on("typingPrivate", ({ to_user, isTyping }) => {
    const toSocketId = onlineUsers.get(to_user);
    if (toSocketId) {
      io.to(toSocketId).emit("typingPrivate", { from_user: username, isTyping: !!isTyping });
    }
  });
});

// DB connect
async function start() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log("MongoDB connected");
    server.listen(PORT, () => console.log(`Server running http://localhost:${PORT}`));
  } catch (err) {
    console.error("DB connection error:", err.message);
    process.exit(1);
  }
}

start();
