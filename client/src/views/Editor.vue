<template>
  <div class="editor-layout">
    <header class="header">
      <div class="header-left">
        <button class="btn-icon" @click="goBack" title="返回">
          ←
        </button>
        <input
          v-model="title"
          class="title-input"
          @blur="saveTitle"
          @keyup.enter="saveTitle"
        />
      </div>

      <div class="header-center">
        <div class="connection-status" :class="{ connected: documentStore.isConnected }">
          <span class="dot"></span>
          {{ documentStore.isConnected ? '已连接' : '未连接' }}
        </div>
        <span class="version-info">版本: {{ documentStore.version }}</span>
        <span class="permission-badge" :class="permissionClass">
          {{ permissionLabel }}
        </span>
      </div>

      <div class="header-right">
        <div class="collaborators">
          <div
            v-for="collab in documentStore.collaborators"
            :key="collab.id"
            class="collaborator-avatar"
            :style="{ backgroundColor: collab.color }"
            :title="collab.name"
          >
            {{ collab.name.charAt(0).toUpperCase() }}
          </div>
        </div>
        <button class="btn-action" @click="toggleCommentsPanel">
          评论 ({{ unresolvedCommentsCount }})
        </button>
        <button class="btn-action" @click="toggleHistoryPanel">
          历史
        </button>
        <div class="dropdown-container">
          <button 
            class="btn-action export-btn" 
            @click="toggleExportMenu"
            ref="exportBtnRef"
          >
            导出
          </button>
          <ExportMenu
            :visible="showExportMenu"
            :documentId="documentStore.document?.id"
            @close="showExportMenu = false"
          />
        </div>
        <button class="btn-action share-btn" @click="openShareModal" v-if="isAdmin">
          分享
        </button>
        <button class="btn-icon" @click="copyShareLink" title="分享链接">
          ↗
        </button>
      </div>
    </header>

    <div class="editor-main">
      <div class="editor-wrapper">
        <MonacoEditor
          ref="editorRef"
          v-model="documentStore.content"
          :readOnly="!canEdit"
          @cursorChange="handleCursorChange"
          @localOperation="handleLocalOperation"
        />
      </div>

      <div class="sidebar" v-if="showCommentsPanel || showHistoryPanel">
        <div class="sidebar-tabs">
          <button
            class="tab-btn"
            :class="{ active: showCommentsPanel }"
            @click="switchToComments"
          >
            评论
          </button>
          <button
            class="tab-btn"
            :class="{ active: showHistoryPanel }"
            @click="switchToHistory"
          >
            历史
          </button>
        </div>

        <div class="sidebar-content">
          <div v-if="showCommentsPanel" class="comments-panel">
            <div class="add-comment" v-if="hasSelection && canComment">
              <textarea
                v-model="newCommentText"
                placeholder="对选中内容添加评论..."
                class="comment-input"
              ></textarea>
              <div class="comment-actions">
                <button class="btn-cancel" @click="newCommentText = ''">取消</button>
                <button class="btn-primary" @click="submitComment" :disabled="!newCommentText.trim()">发送</button>
              </div>
            </div>
            <div class="comment-disabled" v-else-if="hasSelection && !canComment">
              您没有评论权限
            </div>

            <div class="comments-list">
              <div
                v-for="comment in documentStore.comments"
                :key="comment.id"
                class="comment-item"
                :class="{ resolved: comment.isResolved }"
              >
                <div class="comment-header">
                  <div
                    class="comment-avatar"
                    :style="{ backgroundColor: getUserColor(comment.userId) }"
                  >
                    {{ comment.userName.charAt(0).toUpperCase() }}
                  </div>
                  <div class="comment-info">
                    <span class="comment-author">{{ comment.userName }}</span>
                    <span class="comment-time">{{ formatTime(comment.createdAt) }}</span>
                  </div>
                  <button
                    v-if="!comment.isResolved && canComment"
                    class="btn-resolve"
                    @click="resolveComment(comment.id)"
                  >
                    解决
                  </button>
                </div>

                <div class="comment-selected-text" v-if="comment.selectedText">
                  "{{ comment.selectedText }}"
                </div>

                <div class="comment-content">{{ comment.content }}</div>

                <div class="replies" v-if="comment.replies && comment.replies.length > 0">
                  <div v-for="reply in comment.replies" :key="reply.id" class="reply-item">
                    <div class="reply-header">
                      <span class="reply-author">{{ reply.userName }}</span>
                      <span class="reply-time">{{ formatTime(reply.createdAt) }}</span>
                    </div>
                    <div class="reply-content">{{ reply.content }}</div>
                  </div>
                </div>

                <div class="reply-form" v-if="canComment">
                  <input
                    v-model="replyTexts[comment.id]"
                    class="reply-input"
                    placeholder="回复..."
                    @keyup.enter="submitReply(comment.id)"
                  />
                  <button
                    class="btn-reply"
                    @click="submitReply(comment.id)"
                    :disabled="!replyTexts[comment.id]?.trim()"
                  >
                    回复
                  </button>
                </div>
              </div>

              <div v-if="documentStore.comments.length === 0" class="empty-state">
                暂无评论
              </div>
            </div>
          </div>

          <div v-if="showHistoryPanel" class="history-panel">
            <div class="history-list">
              <div
                v-for="version in documentStore.history"
                :key="version.version"
                class="version-item"
              >
                <div class="version-header">
                  <span class="version-number">v{{ version.version }}</span>
                  <span class="version-time">{{ formatTime(version.timestamp) }}</span>
                </div>
                <div class="version-info">
                  <span class="version-author" :style="{ color: getUserColor(version.userId) }">
                    {{ getCollaboratorName(version.userId) }}
                  </span>
                  <span v-if="version.description" class="version-desc">
                    {{ version.description }}
                  </span>
                </div>
                <button
                  class="btn-restore"
                  @click="restoreVersion(version.version)"
                  v-if="isAdmin"
                >
                  恢复
                </button>
              </div>

              <div v-if="documentStore.history.length === 0" class="empty-state">
                暂无历史版本，每10次操作自动保存
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <ShareModal
      :visible="showShareModal"
      :documentId="documentStore.document?.id || ''"
      :ownerId="documentStore.document?.owner || ''"
      :collaborators="allCollaborators"
      :currentUserId="userStore.user?.id || ''"
      @close="showShareModal = false"
    />

    <div v-if="showToast" class="toast" :class="toastType">
      {{ toastMessage }}
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch, nextTick, onBeforeUnmount } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useUserStore } from '../stores/user';
import { useDocumentStore } from '../stores/document';
import MonacoEditor from '../components/MonacoEditor.vue';
import ShareModal from '../components/ShareModal.vue';
import ExportMenu from '../components/ExportMenu.vue';

const route = useRoute();
const router = useRouter();
const userStore = useUserStore();
const documentStore = useDocumentStore();

const editorRef = ref(null);
const exportBtnRef = ref(null);

const title = ref('');
const showCommentsPanel = ref(false);
const showHistoryPanel = ref(false);
const showShareModal = ref(false);
const showExportMenu = ref(false);
const newCommentText = ref('');
const replyTexts = ref({});
const hasSelection = ref(false);

const showToast = ref(false);
const toastMessage = ref('');
const toastType = ref('success');

let lastCursorPosition = 0;
let selectionStart = 0;
let selectionEnd = 0;

const unresolvedCommentsCount = computed(() => {
  return documentStore.comments.filter(c => !c.isResolved).length;
});

const canEdit = computed(() => {
  return documentStore.permission === 'admin' || documentStore.permission === 'write';
});

const canComment = computed(() => {
  return canEdit.value || documentStore.permission === 'comment';
});

const isAdmin = computed(() => {
  return documentStore.permission === 'admin';
});

const permissionClass = computed(() => {
  const classes = {
    admin: 'permission-admin',
    write: 'permission-write',
    comment: 'permission-comment',
    read: 'permission-read',
    none: 'permission-none',
  };
  return classes[documentStore.permission] || 'permission-read';
});

const permissionLabel = computed(() => {
  const labels = {
    admin: '管理员',
    write: '编辑',
    comment: '评论',
    read: '查看',
    none: '无权限',
  };
  return labels[documentStore.permission] || '查看';
});

const allCollaborators = computed(() => {
  const details = documentStore.collaboratorsDetail;
  if (details && details.length > 0) {
    return details;
  }
  if (documentStore.document?.owner) {
    return [{
      userId: documentStore.document.owner,
      permission: 'admin',
    }];
  }
  return [];
});

function handleCursorChange(position) {
  lastCursorPosition = position;
  documentStore.sendCursor(position, selectionStart, selectionEnd);
}

function handleLocalOperation(operation, version) {
  documentStore.sendLocalOperation(operation, version);
}

async function saveTitle() {
  if (documentStore.document && title.value !== documentStore.document.title) {
    await documentStore.updateTitle(documentStore.document.id, title.value);
    showToastMessage('文档标题已保存', 'success');
  }
}

function toggleCommentsPanel() {
  if (showCommentsPanel.value) {
    showCommentsPanel.value = false;
  } else {
    showCommentsPanel.value = true;
    showHistoryPanel.value = false;
    loadComments();
  }
}

function toggleHistoryPanel() {
  if (showHistoryPanel.value) {
    showHistoryPanel.value = false;
  } else {
    showHistoryPanel.value = true;
    showCommentsPanel.value = false;
    loadHistory();
  }
}

function toggleExportMenu() {
  showExportMenu.value = !showExportMenu.value;
}

function openShareModal() {
  showShareModal.value = true;
}

function switchToComments() {
  showCommentsPanel.value = true;
  showHistoryPanel.value = false;
  loadComments();
}

function switchToHistory() {
  showHistoryPanel.value = true;
  showCommentsPanel.value = false;
  loadHistory();
}

async function loadComments() {
  if (documentStore.document) {
    await documentStore.loadComments(documentStore.document.id);
  }
}

async function loadHistory() {
  if (documentStore.document) {
    await documentStore.loadHistory(documentStore.document.id);
  }
}

async function submitComment() {
  if (!newCommentText.value.trim()) return;

  await documentStore.addComment(documentStore.document.id, {
    userId: userStore.user.id,
    userName: userStore.user.name,
    content: newCommentText.value,
    selectionStart: Math.min(selectionStart, selectionEnd),
    selectionEnd: Math.max(selectionStart, selectionEnd),
    selectedText: documentStore.content.slice(
      Math.min(selectionStart, selectionEnd),
      Math.max(selectionStart, selectionEnd)
    ) || '',
  });

  newCommentText.value = '';
  showToastMessage('评论已添加', 'success');
}

async function submitReply(commentId) {
  const text = replyTexts.value[commentId];
  if (!text?.trim()) return;

  await documentStore.replyToComment(documentStore.document.id, commentId, {
    userId: userStore.user.id,
    userName: userStore.user.name,
    content: text,
  });

  replyTexts.value[commentId] = '';
  showToastMessage('回复已发送', 'success');
}

async function resolveComment(commentId) {
  await documentStore.resolveComment(documentStore.document.id, commentId, userStore.user.id);
  showToastMessage('评论已解决', 'success');
}

async function restoreVersion(version) {
  const result = await documentStore.restoreVersion(
    documentStore.document.id,
    version,
    userStore.user.id
  );
  if (result.success) {
    showToastMessage(`已恢复到版本 ${version}`, 'success');
    loadHistory();
  }
}

function copyShareLink() {
  const link = window.location.href;
  navigator.clipboard.writeText(link).then(() => {
    showToastMessage('链接已复制到剪贴板', 'success');
  }).catch(() => {
    showToastMessage('复制失败，请手动复制地址栏', 'error');
  });
}

function getUserColor(userId) {
  const colors = [
    '#4285f4', '#ea4335', '#34a853', '#fbbc05',
    '#8e44ad', '#e91e63', '#00bcd4', '#ff5722',
  ];
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = userId.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colors[Math.abs(hash) % colors.length];
}

function getCollaboratorName(userId) {
  const user = documentStore.collaborators.find(c => c.id === userId);
  return user ? user.name : '未知用户';
}

function formatTime(dateString) {
  const date = new Date(dateString);
  const now = new Date();
  const diff = now - date;

  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`;
  if (diff < 604800000) return `${Math.floor(diff / 86400000)}天前`;

  return date.toLocaleDateString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function showToastMessage(message, type = 'success') {
  toastMessage.value = message;
  toastType.value = type;
  showToast.value = true;
  setTimeout(() => {
    showToast.value = false;
  }, 3000);
}

function goBack() {
  documentStore.$reset();
  router.push('/');
}

function handleClickOutside(event) {
  if (showExportMenu.value && exportBtnRef.value) {
    if (!exportBtnRef.value.contains(event.target) && 
        !event.target.closest('.export-menu')) {
      showExportMenu.value = false;
    }
  }
}

watch(() => documentStore.document, (doc) => {
  if (doc) {
    title.value = doc.title;
  }
});

onMounted(async () => {
  const documentId = route.params.documentId;
  if (!documentId) {
    router.push('/');
    return;
  }

  nextTick(() => {
    documentStore.setEditorRef(editorRef);
  });

  documentStore.initCollaboration(
    documentId,
    userStore.user,
    userStore.token
  );

  document.addEventListener('click', handleClickOutside);
});

onBeforeUnmount(() => {
  document.removeEventListener('click', handleClickOutside);
});

onUnmounted(() => {
  documentStore.disconnect();
});
</script>

<style scoped>
.editor-layout {
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: #f5f7fa;
}

.header {
  height: 56px;
  background: white;
  border-bottom: 1px solid #e5e7eb;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px;
  flex-shrink: 0;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 200px;
}

.title-input {
  font-size: 16px;
  font-weight: 600;
  border: none;
  outline: none;
  background: transparent;
  padding: 6px 8px;
  border-radius: 4px;
  transition: background 0.2s;
}

.title-input:hover {
  background: #f3f4f6;
}

.title-input:focus {
  background: #eef2ff;
}

.header-center {
  display: flex;
  align-items: center;
  gap: 16px;
}

.connection-status {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: #ef4444;
}

.connection-status.connected {
  color: #22c55e;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
}

.version-info {
  font-size: 13px;
  color: #6b7280;
}

.permission-badge {
  padding: 4px 10px;
  border-radius: 12px;
  font-size: 12px;
  font-weight: 500;
}

.permission-admin {
  background: #fef3c7;
  color: #d97706;
}

.permission-write {
  background: #dbeafe;
  color: #2563eb;
}

.permission-comment {
  background: #d1fae5;
  color: #059669;
}

.permission-read {
  background: #f3f4f6;
  color: #6b7280;
}

.permission-none {
  background: #fee2e2;
  color: #dc2626;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 200px;
  justify-content: flex-end;
}

.btn-icon {
  width: 32px;
  height: 32px;
  border: none;
  background: transparent;
  border-radius: 6px;
  cursor: pointer;
  font-size: 18px;
  color: #374151;
  display: flex;
  align-items: center;
  justify-content: center;
}

.btn-icon:hover {
  background: #f3f4f6;
}

.btn-action {
  padding: 8px 12px;
  border: none;
  background: #f3f4f6;
  border-radius: 6px;
  cursor: pointer;
  font-size: 13px;
  color: #374151;
  transition: all 0.2s;
}

.btn-action:hover {
  background: #e5e7eb;
}

.export-btn,
.share-btn {
  position: relative;
}

.dropdown-container {
  position: relative;
}

.collaborators {
  display: flex;
  align-items: center;
}

.collaborator-avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  font-size: 12px;
  font-weight: 600;
  margin-left: -8px;
  border: 2px solid white;
  cursor: pointer;
}

.collaborator-avatar:first-child {
  margin-left: 0;
}

.editor-main {
  flex: 1;
  display: flex;
  overflow: hidden;
}

.editor-wrapper {
  flex: 1;
  position: relative;
}

.sidebar {
  width: 380px;
  background: white;
  border-left: 1px solid #e5e7eb;
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
}

.sidebar-tabs {
  display: flex;
  border-bottom: 1px solid #e5e7eb;
}

.tab-btn {
  flex: 1;
  padding: 14px;
  border: none;
  background: transparent;
  font-size: 14px;
  cursor: pointer;
  color: #6b7280;
  transition: all 0.2s;
}

.tab-btn.active {
  color: #4f46e5;
  font-weight: 600;
  border-bottom: 2px solid #4f46e5;
}

.sidebar-content {
  flex: 1;
  overflow-y: auto;
}

.comments-panel,
.history-panel {
  padding: 16px;
}

.add-comment {
  margin-bottom: 20px;
}

.comment-disabled {
  padding: 16px;
  margin-bottom: 20px;
  background: #fef3c7;
  color: #92400e;
  border-radius: 8px;
  font-size: 13px;
  text-align: center;
}

.comment-input {
  width: 100%;
  min-height: 80px;
  padding: 12px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  font-size: 14px;
  resize: vertical;
  outline: none;
  font-family: inherit;
}

.comment-input:focus {
  border-color: #6366f1;
}

.comment-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 8px;
}

.btn-cancel {
  padding: 8px 16px;
  border: none;
  background: transparent;
  border-radius: 6px;
  cursor: pointer;
  color: #6b7280;
  font-size: 13px;
}

.btn-cancel:hover {
  background: #f3f4f6;
}

.btn-primary {
  padding: 8px 16px;
  border: none;
  background: #4f46e5;
  color: white;
  border-radius: 6px;
  cursor: pointer;
  font-size: 13px;
}

.btn-primary:hover:not(:disabled) {
  background: #4338ca;
}

.btn-primary:disabled {
  background: #c7d2fe;
  cursor: not-allowed;
}

.comments-list,
.history-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.comment-item {
  padding: 12px;
  background: #f9fafb;
  border-radius: 8px;
  border-left: 3px solid #4f46e5;
}

.comment-item.resolved {
  opacity: 0.6;
  border-left-color: #9ca3af;
}

.comment-header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}

.comment-avatar,
.reply-avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  font-size: 12px;
  font-weight: 600;
  flex-shrink: 0;
}

.comment-info {
  flex: 1;
}

.comment-author {
  display: block;
  font-weight: 600;
  font-size: 13px;
  color: #111827;
}

.comment-time {
  font-size: 11px;
  color: #9ca3af;
}

.btn-resolve {
  padding: 4px 10px;
  border: none;
  background: #d1fae5;
  color: #059669;
  border-radius: 4px;
  cursor: pointer;
  font-size: 12px;
}

.btn-resolve:hover {
  background: #a7f3d0;
}

.comment-selected-text {
  font-size: 12px;
  color: #6b7280;
  font-style: italic;
  margin-bottom: 8px;
  padding-left: 8px;
  border-left: 2px solid #d1d5db;
}

.comment-content {
  font-size: 14px;
  color: #111827;
  line-height: 1.5;
}

.replies {
  margin-top: 12px;
  padding-left: 20px;
  border-left: 2px solid #e5e7eb;
}

.reply-item {
  margin-bottom: 10px;
}

.reply-header {
  display: flex;
  gap: 8px;
  margin-bottom: 4px;
}

.reply-author {
  font-weight: 600;
  font-size: 12px;
  color: #111827;
}

.reply-time {
  font-size: 11px;
  color: #9ca3af;
}

.reply-content {
  font-size: 13px;
  color: #374151;
}

.reply-form {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}

.reply-input {
  flex: 1;
  padding: 8px 12px;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  font-size: 13px;
  outline: none;
}

.reply-input:focus {
  border-color: #6366f1;
}

.btn-reply {
  padding: 8px 14px;
  border: none;
  background: #4f46e5;
  color: white;
  border-radius: 6px;
  cursor: pointer;
  font-size: 12px;
}

.btn-reply:hover:not(:disabled) {
  background: #4338ca;
}

.btn-reply:disabled {
  background: #c7d2fe;
  cursor: not-allowed;
}

.version-item {
  padding: 12px;
  background: #f9fafb;
  border-radius: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.version-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.version-number {
  font-weight: 600;
  color: #111827;
  font-size: 14px;
}

.version-time {
  font-size: 12px;
  color: #9ca3af;
}

.version-info {
  display: flex;
  align-items: center;
  gap: 8px;
}

.version-author {
  font-size: 13px;
  font-weight: 500;
}

.version-desc {
  font-size: 12px;
  color: #6b7280;
  font-style: italic;
}

.btn-restore {
  align-self: flex-start;
  padding: 6px 12px;
  border: none;
  background: #eef2ff;
  color: #4f46e5;
  border-radius: 4px;
  cursor: pointer;
  font-size: 12px;
  margin-top: 4px;
}

.btn-restore:hover {
  background: #e0e7ff;
}

.empty-state {
  text-align: center;
  padding: 40px 20px;
  color: #9ca3af;
  font-size: 14px;
}

.toast {
  position: fixed;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  padding: 12px 24px;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 500;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  z-index: 1000;
}

.toast.success {
  background: #dcfce7;
  color: #166534;
}

.toast.error {
  background: #fee2e2;
  color: #991b1b;
}
</style>
