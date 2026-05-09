class CollaborationClient {
  constructor(wsUrl, options = {}) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = options.maxReconnectAttempts || 10;
    this.reconnectDelay = options.reconnectDelay || 1000;
    this.isConnected = false;
    this.isReconnecting = false;
    this.offlineQueue = [];
    this.eventHandlers = {};
  }

  on(event, handler) {
    if (!this.eventHandlers[event]) {
      this.eventHandlers[event] = [];
    }
    this.eventHandlers[event].push(handler);
  }

  off(event, handler) {
    if (!this.eventHandlers[event]) return;
    this.eventHandlers[event] = this.eventHandlers[event].filter(h => h !== handler);
  }

  emit(event, data) {
    const handlers = this.eventHandlers[event];
    if (handlers) {
      handlers.forEach(handler => handler(data));
    }
  }

  connect() {
    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(this.wsUrl);

        this.ws.onopen = () => {
          console.log('WebSocket connected');
          this.isConnected = true;
          this.reconnectAttempts = 0;
          this.emit('connect');
          resolve();
        };

        this.ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            this.handleMessage(data);
          } catch (error) {
            console.error('Failed to parse message:', error);
          }
        };

        this.ws.onclose = () => {
          console.log('WebSocket disconnected');
          this.isConnected = false;
          this.emit('disconnect');
          this.attemptReconnect();
        };

        this.ws.onerror = (error) => {
          console.error('WebSocket error:', error);
          this.emit('error', error);
          reject(error);
        };
      } catch (error) {
        reject(error);
      }
    });
  }

  attemptReconnect() {
    if (this.isReconnecting) return;
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.log('Max reconnect attempts reached');
      this.emit('reconnectFailed');
      return;
    }

    this.isReconnecting = true;
    this.reconnectAttempts++;
    const delay = this.reconnectDelay * Math.pow(1.5, this.reconnectAttempts - 1);

    console.log(`Attempting to reconnect (${this.reconnectAttempts}/${this.maxReconnectAttempts})...`);

    setTimeout(() => {
      this.isReconnecting = false;
      this.connect().then(() => {
        this.emit('reconnect');
      }).catch(() => {
        // Error handled by attemptReconnect call on close
      });
    }, delay);
  }

  handleMessage(data) {
    const { type, payload } = data;
    switch (type) {
      case 'document':
        this.emit('document', payload);
        break;
      case 'operation':
        this.emit('operation', payload);
        break;
      case 'operation_ack':
        this.emit('operation_ack', payload);
        break;
      case 'cursor':
        this.emit('cursor', payload);
        break;
      case 'user_join':
        this.emit('user_join', payload);
        break;
      case 'user_leave':
        this.emit('user_leave', payload);
        break;
      case 'permission_update':
        this.emit('permission_update', payload);
        break;
      case 'collaborators_update':
        this.emit('collaborators_update', payload);
        break;
      case 'error':
        this.emit('error', payload);
        break;
      case 'pong':
        break;
    }
  }

  send(type, payload) {
    const message = JSON.stringify({ type, payload });
    if (this.isConnected && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(message);
    } else {
      this.offlineQueue.push({ type, payload });
    }
  }

  join(documentId, token, name) {
    this.send('join', { documentId, token, name });
  }

  sendOperation(operation, version) {
    this.send('operation', { operation, version });
  }

  sendCursor(position, selectionStart, selectionEnd) {
    this.send('cursor', { position, selectionStart, selectionEnd });
  }

  leave() {
    this.send('leave', {});
  }

  flushOfflineQueue() {
    while (this.offlineQueue.length > 0 && this.isConnected) {
      const { type, payload } = this.offlineQueue.shift();
      this.send(type, payload);
    }
  }

  disconnect() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.isConnected = false;
    this.isReconnecting = false;
  }
}

export default CollaborationClient;
