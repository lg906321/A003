const WebSocket = require('ws');
const documentService = require('../services/DocumentService');
const { verifyToken } = require('../utils/auth');
const { generateUserId, getUserColor } = require('../utils/helpers');

class WebSocketService {
  constructor(server) {
    this.wss = new WebSocket.Server({ server, path: '/ws' });
    this.rooms = new Map();
    this.clients = new Map();
    this.setup();
  }

  setup() {
    this.wss.on('connection', (ws, req) => {
      let user = null;
      let currentRoom = null;

      const send = (data) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(data));
        }
      };

      ws.on('message', async (message) => {
        try {
          const data = JSON.parse(message.toString());
          await this.handleMessage(ws, data, user, currentRoom, send);
        } catch (error) {
          console.error('WebSocket message error:', error);
          send({ type: 'error', message: 'Invalid message format' });
        }
      });

      ws.on('close', () => {
        if (user && currentRoom) {
          this.handleDisconnect(user, currentRoom);
        }
      });

      ws.on('error', (error) => {
        console.error('WebSocket error:', error);
      });
    });
  }

  async handleMessage(ws, data, user, currentRoom, send) {
    const { type, payload } = data;

    switch (type) {
      case 'join': {
        const { token, documentId, name } = payload;
        let decodedUser = null;

        if (token) {
          decodedUser = verifyToken(token);
        }

        user = {
          id: decodedUser?.id || generateUserId(),
          name: decodedUser?.name || name || 'Anonymous',
          color: decodedUser?.color || getUserColor(Date.now() % 10),
          ws,
        };

        let doc = await documentService.getDocument(documentId);
        if (!doc) {
          doc = await documentService.createDocument(user.id, 'Untitled Document');
        }

        if (!this.rooms.has(documentId)) {
          this.rooms.set(documentId, new Map());
        }

        const room = this.rooms.get(documentId);
        room.set(user.id, user);
        currentRoom = documentId;
        this.clients.set(ws, { user, room: documentId });

        const collaborators = Array.from(room.values()).map(u => ({
          id: u.id,
          name: u.name,
          color: u.color,
        }));

        const userPermission = this.getUserPermission(doc, user.id);

        send({
          type: 'document',
          payload: {
            id: doc.id,
            title: doc.title,
            content: doc.content,
            version: doc.version,
            collaborators,
            permission: userPermission,
          },
        });

        this.broadcastToRoom(documentId, {
          type: 'user_join',
          payload: {
            user: {
              id: user.id,
              name: user.name,
              color: user.color,
            },
          },
        }, user.id);

        break;
      }

      case 'operation': {
        if (!currentRoom || !user) return;

        const doc = await documentService.getDocument(currentRoom);
        if (!doc) {
          send({ type: 'error', message: 'Document not found' });
          return;
        }

        const hasPermission = documentService.checkPermission(doc, user.id, 'write');
        if (!hasPermission) {
          send({ type: 'error', message: 'Permission denied' });
          return;
        }

        const result = await documentService.applyOperation(
          currentRoom,
          payload.operation,
          user.id,
          payload.version
        );

        if (result.success) {
          send({
            type: 'operation_ack',
            payload: {
              newVersion: result.newVersion,
              operation: result.operation,
            },
          });

          this.broadcastToRoom(currentRoom, {
            type: 'operation',
            payload: {
              userId: user.id,
              operation: result.operation,
              version: result.newVersion,
            },
          }, user.id);
        } else {
          send({ type: 'error', message: result.error });
        }

        break;
      }

      case 'cursor': {
        if (!currentRoom || !user) return;

        this.broadcastToRoom(currentRoom, {
          type: 'cursor',
          payload: {
            userId: user.id,
            position: payload.position,
            selectionStart: payload.selectionStart,
            selectionEnd: payload.selectionEnd,
          },
        }, user.id);

        break;
      }

      case 'leave': {
        if (currentRoom && user) {
          this.handleDisconnect(user, currentRoom);
          currentRoom = null;
        }
        break;
      }

      case 'ping': {
        send({ type: 'pong', timestamp: Date.now() });
        break;
      }
    }
  }

  getUserPermission(doc, userId) {
    if (doc.owner === userId) {
      return 'admin';
    }
    const collaborator = doc.collaborators.find(c => c.userId === userId);
    return collaborator ? collaborator.permission : 'read';
  }

  broadcastPermissionChange(documentId, userId, permission) {
    if (!this.rooms.has(documentId)) return;

    const room = this.rooms.get(documentId);
    const user = room.get(userId);

    if (user) {
      const message = JSON.stringify({
        type: 'permission_update',
        payload: {
          userId,
          permission,
        },
      });

      if (user.ws.readyState === WebSocket.OPEN) {
        user.ws.send(message);
      }
    }
  }

  handleDisconnect(user, roomId) {
    if (this.rooms.has(roomId)) {
      const room = this.rooms.get(roomId);
      room.delete(user.id);

      this.broadcastToRoom(roomId, {
        type: 'user_leave',
        payload: {
          userId: user.id,
        },
      });

      if (room.size === 0) {
        this.rooms.delete(roomId);
      }
    }
  }

  broadcastToRoom(roomId, message, excludeUserId = null) {
    if (!this.rooms.has(roomId)) return;

    const room = this.rooms.get(roomId);
    const messageStr = JSON.stringify(message);

    for (const [userId, user] of room) {
      if (excludeUserId && userId === excludeUserId) continue;
      if (user.ws.readyState === WebSocket.OPEN) {
        user.ws.send(messageStr);
      }
    }
  }

  getRoomUsers(roomId) {
    if (!this.rooms.has(roomId)) return [];
    return Array.from(this.rooms.get(roomId).values()).map(u => ({
      id: u.id,
      name: u.name,
      color: u.color,
    }));
  }

  getDocumentRoom(documentId) {
    return this.rooms.get(documentId) || null;
  }
}

module.exports = WebSocketService;
