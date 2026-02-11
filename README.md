# 101418340 – Lab Test 1 Chat Application

## Student Information

Name: Arina Mirzakhani
Student ID: 101418340
Course: COMP 3133
Lab Test: Chat Application

---

## Application Overview

This project is a real-time chat application built using Node.js, Express, Socket.io, and MongoDB.
It allows users to sign up, log in, join chat rooms, send group messages, send private messages, and see typing indicators.

---

## Technologies Used

### Backend

* Node.js
* Express.js
* Socket.io
* MongoDB
* Mongoose
* JWT (authentication)
* bcrypt (password hashing)

### Frontend

* HTML5
* CSS3
* Bootstrap
* jQuery
* Fetch API

---

## Features Implemented

### User Authentication

* Signup with unique username
* Login with username and password
* Password hashing using bcrypt
* Session stored in localStorage
* Logout functionality

### Room-Based Chat

Predefined chat rooms:

* devops
* cloud computing
* covid19
* sports
* nodeJS

Users can:

* Join a room
* Send messages in the room
* Leave the room

Messages are stored in MongoDB.

### Private Chat

* One-to-one messaging between users
* Select a user from dropdown
* Chat messages stored in MongoDB

### Typing Indicator

* Shows “User is typing…” during private chat

---

## MongoDB Schemas

### User Schema

Stores user account details:

* username (unique)
* firstname
* lastname
* password
* createdOn date

### Group Message Schema

Stores messages sent in rooms:

* from_user
* room
* message
* date_sent

### Private Message Schema

Stores private messages:

* from_user
* to_user
* message
* date_sent

---


## How to Run the Application

1. Install dependencies

```
npm install
```

2. Create a .env file in the root folder:

```
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=your_secret_key
PORT=3000
```

3. Start the server

```
node server.js
```

4. Open in browser

```
http://localhost:3000
```


