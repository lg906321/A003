<template>
  <div class="modal-overlay" v-if="visible" @click.self="close">
    <div class="modal-container">
      <div class="modal-header">
        <h3 class="modal-title">分享文档</h3>
        <button class="btn-close" @click="close">×</button>
      </div>

      <div class="modal-body">
        <div class="share-link-section">
          <label class="section-label">分享链接</label>
          <div class="link-input-wrapper">
            <input type="text" class="link-input" :value="shareLink" readonly />
            <button class="btn-copy" @click="copyShareLink">复制</button>
          </div>
        </div>

        <div class="invite-section">
          <label class="section-label">邀请协作者</label>
          <div class="invite-form">
            <input
              v-model="inviteUserId"
              type="text"
              class="user-id-input"
              placeholder="输入用户 ID"
            />
            <select v-model="invitePermission" class="permission-select">
              <option value="read">仅查看</option>
              <option value="comment">查看+评论</option>
              <option value="write">编辑</option>
              <option value="admin">管理员</option>
            </select>
            <button class="btn-invite" @click="inviteCollaborator" :disabled="!inviteUserId.trim()">
              邀请
            </button>
          </div>
        </div>

        <div class="collaborators-section" v-if="collaborators.length > 0">
          <label class="section-label">协作者列表</label>
          <div class="collaborators-list">
            <div v-for="collab in collaborators" :key="collab.userId" class="collaborator-item">
              <div class="collaborator-info">
                <div class="collaborator-avatar" :style="{ backgroundColor: getUserColor(collab.userId) }">
                  {{ getInitials(collab.userId) }}
                </div>
                <div class="collaborator-details">
                  <span class="collaborator-id">{{ collab.userId.substring(0, 8) }}...</span>
                  <span class="collaborator-owner" v-if="collab.userId === ownerId">（所有者）</span>
                </div>
              </div>
              <div class="collaborator-actions" v-if="collab.userId !== ownerId">
                <select
                  :value="collab.permission"
                  @change="updatePermission(collab.userId, $event.target.value)"
                  class="permission-select-small"
                >
                  <option value="read">仅查看</option>
                  <option value="comment">查看+评论</option>
                  <option value="write">编辑</option>
                  <option value="admin">管理员</option>
                </select>
                <button class="btn-remove" @click="removeCollaborator(collab.userId)">移除</button>
              </div>
              <div class="permission-badge" v-else-if="collab.userId === ownerId">
                {{ getPermissionLabel(collab.permission) }}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="modal-footer">
        <div class="permission-hint">
          <strong>权限说明：</strong>
          <span class="hint-item">仅查看：只能阅读文档</span>
          <span class="hint-item">查看+评论：可阅读和添加评论</span>
          <span class="hint-item">编辑：可阅读、评论和编辑</span>
          <span class="hint-item">管理员：拥有所有权限，可管理分享</span>
        </div>
      </div>

      <div v-if="toastMessage" class="toast" :class="toastType">
        {{ toastMessage }}
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue';

const props = defineProps({
  visible: {
    type: Boolean,
    default: false,
  },
  documentId: {
    type: String,
    required: true,
  },
  ownerId: {
    type: String,
    required: true,
  },
  collaborators: {
    type: Array,
    default: () => [],
  },
  currentUserId: {
    type: String,
    required: true,
  },
});

const emit = defineEmits(['close', 'update:collaborators']);

const inviteUserId = ref('');
const invitePermission = ref('read');
const toastMessage = ref('');
const toastType = ref('success');

const shareLink = computed(() => {
  return `${window.location.origin}${window.location.pathname}?id=${props.documentId}`;
});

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

function getInitials(userId) {
  return userId ? userId.charAt(0).toUpperCase() : '?';
}

function getPermissionLabel(permission) {
  const labels = {
    read: '仅查看',
    comment: '查看+评论',
    write: '编辑',
    admin: '管理员',
  };
  return labels[permission] || permission;
}

function showToast(message, type = 'success') {
  toastMessage.value = message;
  toastType.value = type;
  setTimeout(() => {
    toastMessage.value = '';
  }, 2000);
}

function close() {
  emit('close');
}

async function copyShareLink() {
  try {
    await navigator.clipboard.writeText(shareLink.value);
    showToast('链接已复制到剪贴板', 'success');
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = shareLink.value;
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    showToast('链接已复制到剪贴板', 'success');
  }
}

async function inviteCollaborator() {
  if (!inviteUserId.value.trim()) return;
  
  try {
    const { useDocumentStore } = await import('../stores/document');
    const documentStore = useDocumentStore();
    
    await documentStore.addCollaborator(
      props.documentId,
      inviteUserId.value.trim(),
      invitePermission.value,
      props.currentUserId
    );
    
    showToast('邀请发送成功', 'success');
    inviteUserId.value = '';
    invitePermission.value = 'read';
  } catch (error) {
    showToast(error.message || '邀请失败', 'error');
  }
}

async function updatePermission(userId, permission) {
  try {
    const { useDocumentStore } = await import('../stores/document');
    const documentStore = useDocumentStore();
    
    await documentStore.updateCollaboratorPermission(
      props.documentId,
      userId,
      permission,
      props.currentUserId
    );
    
    showToast('权限已更新', 'success');
  } catch (error) {
    showToast(error.message || '更新权限失败', 'error');
  }
}

async function removeCollaborator(userId) {
  if (!confirm('确定要移除此协作者吗？')) return;
  
  try {
    const { useDocumentStore } = await import('../stores/document');
    const documentStore = useDocumentStore();
    
    await documentStore.removeCollaborator(
      props.documentId,
      userId,
      props.currentUserId
    );
    
    showToast('已移除协作者', 'success');
  } catch (error) {
    showToast(error.message || '移除失败', 'error');
  }
}
</script>

<style scoped>
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.modal-container {
  background: white;
  border-radius: 12px;
  width: 100%;
  max-width: 500px;
  max-height: 80vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.15);
}

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 24px;
  border-bottom: 1px solid #e5e7eb;
}

.modal-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: #111827;
}

.btn-close {
  width: 32px;
  height: 32px;
  border: none;
  background: transparent;
  font-size: 24px;
  color: #6b7280;
  cursor: pointer;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.btn-close:hover {
  background: #f3f4f6;
  color: #374151;
}

.modal-body {
  flex: 1;
  overflow-y: auto;
  padding: 20px 24px;
}

.section-label {
  display: block;
  font-size: 13px;
  font-weight: 600;
  color: #374151;
  margin-bottom: 10px;
}

.share-link-section,
.invite-section,
.collaborators-section {
  margin-bottom: 24px;
}

.share-link-section:last-child,
.invite-section:last-child,
.collaborators-section:last-child {
  margin-bottom: 0;
}

.link-input-wrapper {
  display: flex;
  gap: 8px;
}

.link-input {
  flex: 1;
  padding: 10px 12px;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  font-size: 14px;
  background: #f9fafb;
  color: #6b7280;
}

.btn-copy {
  padding: 10px 16px;
  border: none;
  background: #4f46e5;
  color: white;
  border-radius: 6px;
  font-size: 14px;
  cursor: pointer;
  font-weight: 500;
}

.btn-copy:hover {
  background: #4338ca;
}

.invite-form {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.user-id-input {
  flex: 1;
  min-width: 150px;
  padding: 10px 12px;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  font-size: 14px;
  outline: none;
}

.user-id-input:focus {
  border-color: #6366f1;
  box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.1);
}

.permission-select,
.permission-select-small {
  padding: 10px 12px;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  font-size: 14px;
  background: white;
  cursor: pointer;
  outline: none;
}

.permission-select:focus,
.permission-select-small:focus {
  border-color: #6366f1;
}

.permission-select-small {
  padding: 6px 8px;
  font-size: 12px;
}

.btn-invite {
  padding: 10px 20px;
  border: none;
  background: #10b981;
  color: white;
  border-radius: 6px;
  font-size: 14px;
  cursor: pointer;
  font-weight: 500;
}

.btn-invite:hover:not(:disabled) {
  background: #059669;
}

.btn-invite:disabled {
  background: #d1d5db;
  cursor: not-allowed;
}

.collaborators-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.collaborator-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px;
  background: #f9fafb;
  border-radius: 8px;
}

.collaborator-info {
  display: flex;
  align-items: center;
  gap: 12px;
}

.collaborator-avatar {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  font-size: 14px;
  font-weight: 600;
}

.collaborator-details {
  display: flex;
  align-items: center;
  gap: 6px;
}

.collaborator-id {
  font-size: 14px;
  font-weight: 500;
  color: #111827;
  font-family: monospace;
}

.collaborator-owner {
  font-size: 12px;
  color: #6b7280;
}

.collaborator-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.btn-remove {
  padding: 6px 12px;
  border: none;
  background: #fef2f2;
  color: #dc2626;
  border-radius: 4px;
  font-size: 12px;
  cursor: pointer;
}

.btn-remove:hover {
  background: #fee2e2;
}

.permission-badge {
  padding: 4px 10px;
  background: #eef2ff;
  color: #4f46e5;
  border-radius: 12px;
  font-size: 12px;
  font-weight: 500;
}

.modal-footer {
  padding: 16px 24px;
  border-top: 1px solid #e5e7eb;
}

.permission-hint {
  font-size: 12px;
  color: #6b7280;
}

.hint-item {
  display: inline-block;
  margin-left: 8px;
  padding: 2px 8px;
  background: #f3f4f6;
  border-radius: 4px;
}

.toast {
  position: absolute;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  padding: 10px 20px;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 500;
  z-index: 10;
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
