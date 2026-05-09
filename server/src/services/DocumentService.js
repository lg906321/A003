const Document = require('../models/Document');
const VersionHistory = require('../models/VersionHistory');
const Operation = require('../../../shared/operations');

class DocumentService {
  constructor() {
    this.documents = new Map();
  }

  async getDocument(id) {
    if (this.documents.has(id)) {
      return this.documents.get(id);
    }

    let doc = await Document.findOne({ id });
    if (!doc) {
      return null;
    }

    const docState = {
      id: doc.id,
      title: doc.title,
      content: doc.content,
      version: doc.version,
      owner: doc.owner,
      collaborators: doc.collaborators,
      history: [],
    };

    this.documents.set(id, docState);
    return docState;
  }

  async createDocument(ownerId, title = 'Untitled Document') {
    const { v4: uuidv4 } = require('uuid');
    const id = uuidv4();

    const doc = new Document({
      id,
      title,
      owner: ownerId,
      collaborators: [{
        userId: ownerId,
        permission: 'admin',
      }],
    });

    await doc.save();

    const docState = {
      id,
      title,
      content: '',
      version: 0,
      owner: ownerId,
      collaborators: [{ userId: ownerId, permission: 'admin' }],
      history: [],
    };

    this.documents.set(id, docState);
    return docState;
  }

  async applyOperation(documentId, operation, userId, expectedVersion) {
    const doc = await this.getDocument(documentId);
    if (!doc) {
      return { success: false, error: 'Document not found' };
    }

    let op = Operation.fromJSON(operation);
    const baseContent = doc.content;

    if (expectedVersion < doc.version) {
      const numOpsToTransform = doc.version - expectedVersion;
      const startIdx = Math.max(0, doc.history.length - numOpsToTransform);

      for (let i = startIdx; i < doc.history.length; i++) {
        const historyItem = doc.history[i];
        const [transformedOp, _] = Operation.transform(op, historyItem.operation);
        op = transformedOp;
      }
    }

    let newContent;
    try {
      newContent = op.apply(doc.content);
    } catch (err) {
      console.error('Failed to apply operation:', err);
      return { success: false, error: 'Invalid operation for current document state' };
    }

    doc.content = newContent;
    doc.version += 1;

    doc.history.push({
      version: doc.version,
      operation: op,
      userId,
      timestamp: Date.now(),
      baseContent: baseContent,
    });

    if (doc.history.length > 200) {
      doc.history = doc.history.slice(-100);
    }

    if (doc.version % 10 === 0) {
      try {
        const versionHistory = new VersionHistory({
          documentId,
          version: doc.version,
          content: newContent,
          userId,
        });
        await versionHistory.save();
      } catch (err) {
        console.error('Failed to save version history:', err);
      }
    }

    try {
      const dbDoc = await Document.findOne({ id: documentId });
      if (dbDoc) {
        dbDoc.content = newContent;
        dbDoc.version = doc.version;
        dbDoc.updatedAt = new Date();
        await dbDoc.save();
      }
    } catch (err) {
      console.error('Failed to persist document to MongoDB:', err);
    }

    return {
      success: true,
      operation: op.toJSON(),
      newVersion: doc.version,
      newContent,
    };
  }

  async getVersionHistory(documentId, userId) {
    const versions = await VersionHistory.find({ documentId })
      .sort({ version: -1 })
      .limit(50);
    return versions;
  }

  async restoreVersion(documentId, version, userId) {
    const versionHistory = await VersionHistory.findOne({ documentId, version });
    if (!versionHistory) {
      return { success: false, error: 'Version not found' };
    }

    const doc = await this.getDocument(documentId);
    if (!doc) {
      return { success: false, error: 'Document not found' };
    }

    doc.content = versionHistory.content;
    doc.version += 1;

    try {
      const dbDoc = await Document.findOne({ id: documentId });
      if (dbDoc) {
        dbDoc.content = versionHistory.content;
        dbDoc.version = doc.version;
        dbDoc.updatedAt = new Date();
        await dbDoc.save();
      }
    } catch (err) {
      console.error('Failed to restore document:', err);
    }

    try {
      const newVersion = new VersionHistory({
        documentId,
        version: doc.version,
        content: versionHistory.content,
        userId,
        description: `Restored to version ${version}`,
      });
      await newVersion.save();
    } catch (err) {
      console.error('Failed to save restore history:', err);
    }

    return {
      success: true,
      content: versionHistory.content,
      version: doc.version,
    };
  }

  async addCollaborator(documentId, userId, permission = 'read') {
    const doc = await this.getDocument(documentId);
    if (!doc) {
      return { success: false, error: 'Document not found' };
    }

    const existingIndex = doc.collaborators.findIndex(c => c.userId === userId);
    if (existingIndex >= 0) {
      doc.collaborators[existingIndex].permission = permission;
    } else {
      doc.collaborators.push({ userId, permission });
    }

    try {
      const dbDoc = await Document.findOne({ id: documentId });
      if (dbDoc) {
        dbDoc.collaborators = doc.collaborators;
        await dbDoc.save();
      }
    } catch (err) {
      console.error('Failed to update collaborators:', err);
    }

    return { success: true, collaborators: doc.collaborators };
  }

  async removeCollaborator(documentId, userId) {
    const doc = await this.getDocument(documentId);
    if (!doc) {
      return { success: false, error: 'Document not found' };
    }

    doc.collaborators = doc.collaborators.filter(c => c.userId !== userId);

    try {
      const dbDoc = await Document.findOne({ id: documentId });
      if (dbDoc) {
        dbDoc.collaborators = doc.collaborators;
        await dbDoc.save();
      }
    } catch (err) {
      console.error('Failed to update collaborators:', err);
    }

    return { success: true, collaborators: doc.collaborators };
  }

  checkPermission(doc, userId, requiredPermission) {
    if (doc.owner === userId) {
      return true;
    }

    const collaborator = doc.collaborators.find(c => c.userId === userId);
    if (!collaborator) {
      return requiredPermission === 'read';
    }

    const permissionLevels = {
      read: 1,
      comment: 2,
      write: 3,
      admin: 4,
    };
    return permissionLevels[collaborator.permission] >= permissionLevels[requiredPermission];
  }
}

module.exports = new DocumentService();
