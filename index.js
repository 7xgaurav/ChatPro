const express = require('express');
const app = express();
const { Server } = require("socket.io");
const http = require('http');
const path = require('path');

const server = http.createServer(app);
const io = new Server(server);

// Store active rooms and users
const rooms = new Map();
const users = new Map();

// Serve static files
app.use(express.static(__dirname));

// Routes
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'login.html'));
});

app.get('/chat', (req, res) => {
    res.sendFile(path.join(__dirname, 'chat.html'));
});

// Generate unique user color
function getUserColor(userId) {
    const colors = [
        '#4361ee', '#3a0ca3', '#4cc9f0', '#f72585', 
        '#7209b7', '#3f37c9', '#4ea8de', '#560bad',
        '#4895ef', '#b5179e', '#f15bb5', '#00bbf9'
    ];
    return colors[userId.charCodeAt(0) % colors.length];
}

io.on("connection", (socket) => {
    console.log(`User connected: ${socket.id}`);
    
    // Handle user joining with name and theme
    socket.on('join-room', (data) => {
        const { room, userName, userTheme = 'default' } = data;
        
        if (!room || !userName) {
            socket.emit('join-error', 'Room ID and username are required');
            return;
        }
        
        socket.join(room);
        
        // Initialize room if it doesn't exist
        if (!rooms.has(room)) {
            rooms.set(room, {
                users: new Map(),
                createdAt: new Date(),
                messageCount: 0
            });
        }
        
        const roomData = rooms.get(room);
        const userColor = getUserColor(socket.id);
        
        // Store user information
        const userInfo = {
            id: socket.id,
            userName: userName,
            color: userColor,
            theme: userTheme,
            joinedAt: new Date(),
            isOnline: true
        };
        
        roomData.users.set(socket.id, userInfo);
        users.set(socket.id, { room, userInfo });
        
        // Notify others in the room
        socket.to(room).emit('user-joined', { 
            user: userInfo,
            roomUsers: Array.from(roomData.users.values())
        });
        
        // Send current room state to the joining user
        socket.emit('room-joined', {
            room: room,
            user: userInfo,
            roomUsers: Array.from(roomData.users.values()),
            roomStats: {
                userCount: roomData.users.size,
                messageCount: roomData.messageCount,
                roomAge: Math.floor((new Date() - roomData.createdAt) / 60000)
            }
        });
        
        // Update all users in room about new user count
        io.to(room).emit('room-users-update', {
            users: Array.from(roomData.users.values()),
            count: roomData.users.size
        });
        
        console.log(`User ${userName} joined room ${room}`);
    });
    
    // Handle messages
    socket.on('message', ({ room, msg }) => {
        const roomData = rooms.get(room);
        const userInfo = users.get(socket.id);
        
        if (roomData && userInfo) {
            roomData.messageCount++;
            
            const messageData = {
                id: Date.now().toString(),
                user: userInfo.userInfo,
                message: msg,
                timestamp: new Date(),
                type: 'user'
            };
            
            socket.to(room).emit('new-message', messageData);
            console.log(`Message in room ${room} from ${userInfo.userInfo.userName}: ${msg}`);
        }
    });
    
    // Handle theme change
    socket.on('change-theme', ({ room, theme }) => {
        const userInfo = users.get(socket.id);
        if (userInfo) {
            userInfo.userInfo.theme = theme;
            socket.emit('theme-changed', { theme });
            console.log(`User ${userInfo.userInfo.userName} changed theme to ${theme}`);
        }
    });
    
    // Handle typing indicators
    socket.on('typing', (room) => {
        const userInfo = users.get(socket.id);
        if (userInfo) {
            socket.to(room).emit('user-typing', { 
                user: userInfo.userInfo 
            });
        }
    });
    
    socket.on('stop-typing', (room) => {
        socket.to(room).emit('user-stop-typing');
    });
    
    // Leave room
    socket.on('leave-room', (room) => {
        const userInfo = users.get(socket.id);
        
        if (userInfo && rooms.has(room)) {
            const roomData = rooms.get(room);
            roomData.users.delete(socket.id);
            
            // Notify others in the room
            socket.to(room).emit('user-left', { 
                user: userInfo.userInfo,
                roomUsers: Array.from(roomData.users.values())
            });
            
            // Update user count
            io.to(room).emit('room-users-update', {
                users: Array.from(roomData.users.values()),
                count: roomData.users.size
            });
            
            // Clean up empty rooms
            if (roomData.users.size === 0) {
                rooms.delete(room);
                console.log(`Room ${room} deleted (empty)`);
            }
            
            users.delete(socket.id);
            console.log(`User ${userInfo.userInfo.userName} left room ${room}`);
        }
    });
    
    // Handle disconnection
    socket.on("disconnect", () => {
        const userInfo = users.get(socket.id);
        
        if (userInfo) {
            const { room, userInfo: userData } = userInfo;
            
            if (rooms.has(room)) {
                const roomData = rooms.get(room);
                roomData.users.delete(socket.id);
                
                // Notify others in the room
                io.to(room).emit('user-disconnected', { 
                    user: userData,
                    roomUsers: Array.from(roomData.users.values())
                });
                
                // Update user count
                io.to(room).emit('room-users-update', {
                    users: Array.from(roomData.users.values()),
                    count: roomData.users.size
                });
                
                // Clean up empty rooms
                if (roomData.users.size === 0) {
                    rooms.delete(room);
                }
            }
            
            users.delete(socket.id);
            console.log(`User ${userData.userName} disconnected`);
        }
    });
});

server.listen(3000, () => {
    console.log("Professional Chat Server running on port 3000");
    console.log("Access the application at: http://localhost:3000");
});