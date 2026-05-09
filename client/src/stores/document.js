import { defineStore } from 'pinia';
import { ref, reactive } from 'vue';
import Operation from '../utils/operations';
import CollaborationClient from '../utils/collaboration';

const API_BASE = '/api';

async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    ...options,
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'Request failed');
  }
  return data;
}

export const useDocumentStore = defineStore('document', () => {
  const document = ref(null);
  const content = ref('');
  const version = ref(0);
  const collaborators = ref([]);
  const collaboratorsDetail = ref([]);
  const remoteCursors = reactive({});
  const isConnected = ref(false);
  const history = ref([]);
  const comments = ref([]);
  const permission = ref('admin');

  let client = null;
  let currentDocumentId = null;
  let editorRef = null;
  let baseVersion = 0;
  let localOperations = [];
  let isAwaitingAck = false;
  let isResyncing = false;
  let localStorageKey = null;

  function setEditorRef(ref) {
    editorRef = ref;
  }

  function getLocalStorageKey(docId) {
    return `collab_${docId}_offline_ops`;
  }

  function loadOfflineOps(docId) {
    try {
      const key = getLocalStorageKey(docId);
      const stored = localStorage.getItem(key);
      if (stored) {
        const parsed = JSON.parse(stored);
        return parsed.map(item => ({
          operation: Operation.fromJSON(item.operation),
          version: item.version,
          content: item.content,
        }));
      }
    } catch (e) {
      console.warn('Failed to load offline ops:', e);
    }
    return [];
  }

  function saveOfflineOps(docId, ops) {
    try {
      const key = getLocalStorageKey(docId);
      const serializable = ops.map(item => ({
        operation: item.operation.toJSON(),
        version: item.version,
        content: item.content,
      }));
      localStorage.setItem(key, JSON.stringify(serializable));
    } catch (e) {
      console.warn('Failed to save offline ops:', e);
    }
  }

  function clearOfflineOps(docId) {
    try {
      const key = getLocalStorageKey(docId);
      localStorage.removeItem(key);
    } catch (e) {
    }
  }

  function initCollaboration(documentId, user, token) {
    currentDocumentId = documentId;
    localStorageKey = getLocalStorageKey(documentId);

    const offlineOps = loadOfflineOps(documentId);
    if (offlineOps.length > 0) {
      console.log(`Loaded ${offlineOps.length} offline operations`);
      localOperations = offlineOps;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    client = new CollaborationClient(wsUrl);

    client.on('connect', () => {
      console.log('WebSocket connected');
      isConnected.value = true;
      isResyncing = true;
      client.join(documentId, token, user.name);
    });

    client.on('disconnect', () => {
      console.log('WebSocket disconnected');
      isConnected.value = false;
    });

    client.on('reconnect', () => {
      console.log('WebSocket reconnected');
      isConnected.value = true;
      isResyncing = true;
      client.join(documentId, token, user.name);
    });

    client.on('document', (doc) => {
      handleServerDocument(doc);
    });

    client.on('operation', (payload) => {
      handleRemoteOperation(payload);
    });

    client.on('operation_ack', (payload) => {
      handleOperationAck(payload);
    });

    client.on('cursor', (payload) => {
      if (payload.userId === user.id) return;
      remoteCursors[payload.userId] = {
        position: payload.position,
        selectionStart: payload.selectionStart,
        selectionEnd: payload.selectionEnd,
      };
    });

    client.on('user_join', (payload) => {
      const exists = collaborators.value.some(c => c.id === payload.user.id);
      if (!exists) {
        collaborators.value.push(payload.user);
      }
    });

    client.on('user_leave', (payload) => {
      collaborators.value = collaborators.value.filter(c => c.id !== payload.userId);
      if (remoteCursors[payload.userId]) {
        delete remoteCursors[payload.userId];
      }
    });

    client.on('permission_update', (payload) => {
      if (payload.userId === user.id) {
        permission.value = payload.permission;
      }
    });

    client.on('collaborators_update', (payload) => {
      if (payload.collaborators) {
        collaboratorsDetail.value = payload.collaborators;
      }
    });

    client.connect();
  }

  function handleServerDocument(doc) {
    console.log('Received document from server, version:', doc.version);
    console.log('Local base version:', baseVersion, 'Local version:', version.value);
    console.log('Pending local operations:', localOperations.length);

    document.value = { id: doc.id, title: doc.title };
    collaborators.value = doc.collaborators;
    if (doc.permission) {
      permission.value = doc.permission;
    }

    const serverContent = doc.content;
    const serverVersion = doc.version;

    if (localOperations.length === 0) {
      console.log('No local operations, using server content directly');
      content.value = serverContent;
      version.value = serverVersion;
      baseVersion = serverVersion;
      isResyncing = false;
      return;
    }

    const numOpsToReplay = localOperations.length;
    console.log(`Need to replay ${numOpsToReplay} local operations against server version ${serverVersion}`);

    let currentContent = serverContent;
    let opsToReplay = [];

    for (let i = 0; i < localOperations.length; i++) {
      const localItem = localOperations[i];
      const opVersion = localItem.version;

      let transformedOp = localItem.operation;

      if (serverVersion > opVersion) {
        console.log(`Op ${i+1} was created at v${opVersion}, server is at v${serverVersion} - but we can't retrieve history ops`);
      }

      try {
        currentContent = transformedOp.apply(currentContent);
        opsToReplay.push({
          operation: transformedOp,
          version: serverVersion + i,
          content: currentContent,
        });
      } catch (e) {
        console.warn(`Failed to apply local operation ${i}:`, e);
        break;
      }
    }

    if (opsToReplay.length > 0) {
      console.log(`Reapplied ${opsToReplay.length} local operations, final content length: ${currentContent.length}`);
      
      content.value = currentContent;
      localOperations = opsToReplay;
      version.value = serverVersion;
      baseVersion = serverVersion;
      isAwaitingAck = false;

      saveOfflineOps(currentDocumentId, localOperations);

      if (editorRef && editorRef.value) {
        try {
          editorRef.value.setValue(currentContent);
        } catch (e) {
          console.warn('Failed to set editor value:', e);
        }
      }

      setTimeout(() => {
        sendQueuedOperations();
      }, 100);
    } else {
      console.log('No valid local operations to replay, using server content');
      content.value = serverContent;
      version.value = serverVersion;
      baseVersion = serverVersion;
      localOperations = [];
      clearOfflineOps(currentDocumentId);
    }

    isResyncing = false;
  }

  function handleRemoteOperation(payload) {
    if (isResyncing) {
      console.log('Ignoring remote op during resync');
      return;
    }

    const serverOp = Operation.fromJSON(payload.operation);
    const serverVersion = payload.version;

    if (serverVersion <= version.value) {
      console.log('Ignoring old operation');
      return;
    }

    console.log('Received remote operation, version:', serverVersion);
    console.log('Local version:', version.value);
    console.log('Pending ops:', localOperations.length, 'awaiting ack:', isAwaitingAck);

    let transformOp = serverOp;
    for (let i = 0; i < localOperations.length; i++) {
      const [newOp, _] = Operation.transform(transformOp, localOperations[i].operation);
      transformOp = newOp;
    }

    if (localOperations.length > 0) {
      for (let i = 0; i < localOperations.length; i++) {
        const localItem = localOperations[i];
        const [_, transformedLocal] = Operation.transform(serverOp, localItem.operation);
        localOperations[i].operation = transformedLocal;
      }
    }

    content.value = transformOp.apply(content.value);

    if (editorRef && editorRef.value) {
      editorRef.value.applyOperation(transformOp.toJSON());
    }

    version.value = serverVersion;
    saveOfflineOps(currentDocumentId, localOperations);
  }

  function handleOperationAck(payload) {
    if (localOperations.length === 0) {
      version.value = payload.newVersion;
      baseVersion = payload.newVersion;
      return;
    }

    const acknowledged = localOperations.shift();
    console.log('Operation acked, remaining:', localOperations.length);

    version.value = payload.newVersion;
    baseVersion = payload.newVersion;
    isAwaitingAck = false;

    saveOfflineOps(currentDocumentId, localOperations);

    if (localOperations.length > 0) {
      sendQueuedOperations();
    }
  }

  function sendQueuedOperations() {
    if (!client || !client.isConnected) return;
    if (localOperations.length === 0) return;
    if (isAwaitingAck) return;
    if (isResyncing) return;

    const next = localOperations[0];
    console.log('Sending operation, version:', baseVersion);
    isAwaitingAck = true;
    client.sendOperation(next.operation.toJSON(), baseVersion);
  }

  function sendLocalOperation(operationJson, localVersion) {
    if (isResyncing) {
      console.log('Deferring local op during resync');
      return;
    }

    const op = Operation.fromJSON(operationJson);
    const localItem = {
      operation: op,
      version: version.value,
      content: content.value,
    };

    localOperations.push(localItem);
    saveOfflineOps(currentDocumentId, localOperations);

    console.log('Queued local operation, total:', localOperations.length);

    if (!isAwaitingAck && client && client.isConnected) {
      sendQueuedOperations();
    }
  }

  function sendCursor(position, selectionStart, selectionEnd) {
    if (client) {
      client.sendCursor(position, selectionStart, selectionEnd);
    }
  }

  async function loadHistory(documentId) {
    history.value = await apiRequest(`${API_BASE}/documents/${documentId}/history`);
    return history.value;
  }

  async function restoreVersion(documentId, versionNum, userId) {
    const result = await apiRequest(`${API_BASE}/documents/${documentId}/restore`, {
      method: 'POST',
      body: JSON.stringify({ version: versionNum, userId }),
    });
    if (result.success) {
      content.value = result.content;
      version.value = result.version;
      baseVersion = result.version;
      localOperations = [];
      isAwaitingAck = false;
      clearOfflineOps(currentDocumentId);

      if (editorRef && editorRef.value) {
        editorRef.value.applyOperation({ ops: [{ type: 'retain', count: 0 }] });
      }
    }
    return result;
  }

  async function loadComments(documentId) {
    comments.value = await apiRequest(`${API_BASE}/documents/${documentId}/comments`);
    return comments.value;
  }

  async function addComment(documentId, commentData) {
    const comment = await apiRequest(`${API_BASE}/documents/${documentId}/comments`, {
      method: 'POST',
      body: JSON.stringify(commentData),
    });
    comments.value.unshift(comment);
    return comment;
  }

  async function replyToComment(documentId, commentId, replyData) {
    const comment = await apiRequest(`${API_BASE}/documents/${documentId}/comments/${commentId}/reply`, {
      method: 'POST',
      body: JSON.stringify(replyData),
    });
    const index = comments.value.findIndex(c => c.id === commentId);
    if (index !== -1) {
      comments.value[index] = comment;
    }
    return comment;
  }

  async function resolveComment(documentId, commentId, userId) {
    const comment = await apiRequest(`${API_BASE}/documents/${documentId}/comments/${commentId}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ userId }),
    });
    const index = comments.value.findIndex(c => c.id === commentId);
    if (index !== -1) {
      comments.value[index] = comment;
    }
    return comment;
  }

  async function updateTitle(documentId, title) {
    await apiRequest(`${API_BASE}/documents/${documentId}`, {
      method: 'PUT',
      body: JSON.stringify({ title }),
    });
    if (document.value) {
      document.value.title = title;
    }
  }

  async function createDocument(userId, title) {
    return await apiRequest(`${API_BASE}/documents`, {
      method: 'POST',
      body: JSON.stringify({ userId, title }),
    });
  }

  async function addCollaborator(documentId, userId, permission, requestingUserId) {
    const result = await apiRequest(`${API_BASE}/documents/${documentId}/collaborators`, {
      method: 'POST',
      body: JSON.stringify({ userId, permission, requestingUserId }),
    });
    if (result.collaborators) {
      collaboratorsDetail.value = result.collaborators;
    }
    return result;
  }

  async function updateCollaboratorPermission(documentId, userId, permission, requestingUserId) {
    const result = await apiRequest(`${API_BASE}/documents/${documentId}/collaborators/${userId}`, {
      method: 'PUT',
      body: JSON.stringify({ permission, requestingUserId }),
    });
    if (result.collaborators) {
      collaboratorsDetail.value = result.collaborators;
    }
    return result;
  }

  async function removeCollaborator(documentId, userId, requestingUserId) {
    const result = await apiRequest(`${API_BASE}/documents/${documentId}/collaborators/${userId}`, {
      method: 'DELETE',
      body: JSON.stringify({ requestingUserId }),
    });
    if (result.collaborators) {
      collaboratorsDetail.value = result.collaborators;
    }
    return result;
  }

  function exportDocument(documentId, format) {
    const url = `${API_BASE}/documents/${documentId}/export/${format}`;
    const link = document.createElement('a');
    link.href = url;
    link.download = '';
    link.click();
  }

  function disconnect() {
    if (client) {
      client.leave();
      client.disconnect();
      client = null;
    }
    isAwaitingAck = false;
    isResyncing = false;
  }

  function $reset() {
    if (localOperations.length === 0) {
      clearOfflineOps(currentDocumentId);
    }
    disconnect();
    document.value = null;
    content.value = '';
    version.value = 0;
    baseVersion = 0;
    localOperations = [];
    collaborators.value = [];
    collaboratorsDetail.value = [];
    for (const key in remoteCursors) {
      delete remoteCursors[key];
    }
    isConnected.value = false;
    history.value = [];
    comments.value = [];
    permission.value = 'admin';
    editorRef = null;
    currentDocumentId = null;
  }

  return {
    document,
    content,
    version,
    collaborators,
    collaboratorsDetail,
    remoteCursors,
    isConnected,
    history,
    comments,
    permission,
    initCollaboration,
    sendLocalOperation,
    sendCursor,
    loadHistory,
    restoreVersion,
    loadComments,
    addComment,
    replyToComment,
    resolveComment,
    updateTitle,
    createDocument,
    addCollaborator,
    updateCollaboratorPermission,
    removeCollaborator,
    exportDocument,
    disconnect,
    $reset,
    setEditorRef,
  };
});
