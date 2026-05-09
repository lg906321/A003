require('dotenv').config();
const http = require('http');
const express = require('express');
const cors = require('cors');
const connectDB = require('./utils/db');
const WebSocketService = require('./ws/WebSocketService');

const authRoutes = require('./routes/auth');
const documentRoutes = require('./routes/documents');

const app = express();
const server = http.createServer(app);

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

let wsService = null;

app.use('/api/auth', authRoutes);
app.use('/api/documents', (req, res, next) => {
  req.wsService = wsService;
  next();
}, documentRoutes);

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: Date.now() });
});

const start = async () => {
  try {
    await connectDB();
    
    wsService = new WebSocketService(server);
    console.log('WebSocket service initialized');

    const PORT = process.env.PORT || 3000;
    server.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      console.log(`HTTP: http://localhost:${PORT}`);
      console.log(`WebSocket: ws://localhost:${PORT}/ws`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
};

start();
