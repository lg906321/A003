const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const documentService = require('../services/DocumentService');
const exportService = require('../services/ExportService');
const Comment = require('../models/Comment');

const VALID_PERMISSIONS = ['read', 'comment', 'write', 'admin'];

router.post('/', async (req, res) => {
  try {
    const { title, ownerId } = req.body;
    const doc = await documentService.createDocument(ownerId, title);
    res.status(201).json(doc);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const doc = await documentService.getDocument(req.params.id);
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }
    res.json({
      id: doc.id,
      title: doc.title,
      content: doc.content,
      version: doc.version,
      owner: doc.owner,
      collaborators: doc.collaborators,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const { title } = req.body;
    const { Document } = require('../models/Document');
    const doc = await Document.findOne({ id: req.params.id });
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }
    doc.title = title || doc.title;
    doc.updatedAt = new Date();
    await doc.save();
    res.json({ message: 'Document updated' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/history', async (req, res) => {
  try {
    const versions = await documentService.getVersionHistory(req.params.id, req.query.userId);
    res.json(versions);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/:id/restore', async (req, res) => {
  try {
    const { version, userId } = req.body;
    const result = await documentService.restoreVersion(req.params.id, version, userId);
    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/export/:format', async (req, res) => {
  try {
    const doc = await documentService.getDocument(req.params.id);
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }

    const format = req.params.format.toLowerCase();
    
    if (format === 'markdown' || format === 'md') {
      const result = exportService.exportToMarkdown(doc);
      res.setHeader('Content-Type', result.mimeType + '; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(result.filename)}"`);
      res.send(result.content);
    } else if (format === 'html') {
      const result = await exportService.exportToHtml(doc);
      res.setHeader('Content-Type', result.mimeType + '; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(result.filename)}"`);
      res.send(result.content);
    } else {
      return res.status(400).json({ error: 'Unsupported export format. Use "markdown" or "html".' });
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/:id/collaborators', async (req, res) => {
  try {
    const { userId, permission = 'read', requestingUserId } = req.body;
    
    if (!VALID_PERMISSIONS.includes(permission)) {
      return res.status(400).json({ error: `Invalid permission. Must be one of: ${VALID_PERMISSIONS.join(', ')}` });
    }

    const doc = await documentService.getDocument(req.params.id);
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }

    const hasPermission = documentService.checkPermission(doc, requestingUserId || userId, 'admin');
    if (!hasPermission) {
      return res.status(403).json({ error: 'Permission denied' });
    }

    const result = await documentService.addCollaborator(req.params.id, userId, permission);
    
    if (req.wsService) {
      req.wsService.broadcastPermissionChange(req.params.id, userId, permission);
      
      const room = req.wsService.getDocumentRoom(req.params.id);
      if (room) {
        const roomUsers = Array.from(room.values()).map(u => ({
          id: u.id,
          name: u.name,
          color: u.color,
        }));
        req.wsService.broadcastToRoom(req.params.id, {
          type: 'collaborators_update',
          payload: { collaborators: result.collaborators, onlineUsers: roomUsers },
        });
      }
    }

    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/:id/collaborators/:userId', async (req, res) => {
  try {
    const { permission, requestingUserId } = req.body;
    
    if (!VALID_PERMISSIONS.includes(permission)) {
      return res.status(400).json({ error: `Invalid permission. Must be one of: ${VALID_PERMISSIONS.join(', ')}` });
    }

    const doc = await documentService.getDocument(req.params.id);
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }

    const hasPermission = documentService.checkPermission(doc, requestingUserId, 'admin');
    if (!hasPermission) {
      return res.status(403).json({ error: 'Permission denied' });
    }

    const result = await documentService.addCollaborator(req.params.id, req.params.userId, permission);
    
    if (req.wsService) {
      req.wsService.broadcastPermissionChange(req.params.id, req.params.userId, permission);
      
      const room = req.wsService.getDocumentRoom(req.params.id);
      if (room) {
        const roomUsers = Array.from(room.values()).map(u => ({
          id: u.id,
          name: u.name,
          color: u.color,
        }));
        req.wsService.broadcastToRoom(req.params.id, {
          type: 'collaborators_update',
          payload: { collaborators: result.collaborators, onlineUsers: roomUsers },
        });
      }
    }

    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:id/collaborators/:userId', async (req, res) => {
  try {
    const { requestingUserId } = req.body;
    const doc = await documentService.getDocument(req.params.id);
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }

    const hasPermission = documentService.checkPermission(doc, requestingUserId, 'admin');
    if (!hasPermission) {
      return res.status(403).json({ error: 'Permission denied' });
    }

    const result = await documentService.removeCollaborator(req.params.id, req.params.userId);
    
    if (req.wsService) {
      req.wsService.broadcastPermissionChange(req.params.id, req.params.userId, 'none');
      
      const room = req.wsService.getDocumentRoom(req.params.id);
      if (room) {
        const roomUsers = Array.from(room.values()).map(u => ({
          id: u.id,
          name: u.name,
          color: u.color,
        }));
        req.wsService.broadcastToRoom(req.params.id, {
          type: 'collaborators_update',
          payload: { collaborators: result.collaborators, onlineUsers: roomUsers },
        });
      }
    }

    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/comments', async (req, res) => {
  try {
    const comments = await Comment.find({ documentId: req.params.id }).sort({ createdAt: -1 });
    res.json(comments);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/:id/comments', async (req, res) => {
  try {
    const doc = await documentService.getDocument(req.params.id);
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }

    const hasPermission = documentService.checkPermission(doc, req.body.userId, 'comment');
    if (!hasPermission) {
      return res.status(403).json({ error: 'Permission denied to comment' });
    }

    const { userId, userName, content, selectionStart, selectionEnd, selectedText } = req.body;
    const comment = new Comment({
      id: uuidv4(),
      documentId: req.params.id,
      userId,
      userName,
      content,
      selectionStart,
      selectionEnd,
      selectedText,
    });
    await comment.save();
    res.status(201).json(comment);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/:id/comments/:commentId/reply', async (req, res) => {
  try {
    const { userId, userName, content } = req.body;
    const comment = await Comment.findOne({ id: req.params.commentId });
    if (!comment) {
      return res.status(404).json({ error: 'Comment not found' });
    }
    comment.replies.push({
      id: uuidv4(),
      userId,
      userName,
      content,
      createdAt: new Date(),
    });
    await comment.save();
    res.json(comment);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/:id/comments/:commentId/resolve', async (req, res) => {
  try {
    const { userId } = req.body;
    const comment = await Comment.findOne({ id: req.params.commentId });
    if (!comment) {
      return res.status(404).json({ error: 'Comment not found' });
    }
    comment.isResolved = true;
    comment.resolvedBy = userId;
    comment.resolvedAt = new Date();
    await comment.save();
    res.json(comment);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
