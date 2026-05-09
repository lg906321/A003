<template>
  <div class="login-container">
    <div class="login-card">
      <h1>协同编辑器</h1>
      <p>多人实时协作 · 版本历史 · 评论批注</p>

      <div class="form-group">
        <label>用户名</label>
        <input
          v-model="name"
          type="text"
          placeholder="请输入您的名字"
          @keyup.enter="handleLogin"
        />
      </div>

      <div class="form-group">
        <label>邮箱 (可选)</label>
        <input
          v-model="email"
          type="email"
          placeholder="请输入邮箱"
          @keyup.enter="handleLogin"
        />
      </div>

      <div class="form-group">
        <label>文档ID (可选，留空创建新文档)</label>
        <input
          v-model="documentId"
          type="text"
          placeholder="例如: 或输入要加入的文档ID"
        />
      </div>

      <button @click="handleLogin" class="btn-primary" :disabled="loading">
        {{ loading ? '登录中...' : '开始协作' }}
      </button>

      <button @click="handleGuestLogin" class="btn-secondary" :disabled="loading">
        匿名登录
      </button>

      <p class="error" v-if="error">{{ error }}</p>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useUserStore } from '../stores/user';
import { useDocumentStore } from '../stores/document';

const router = useRouter();
const userStore = useUserStore();

const name = ref('');
const email = ref('');
const documentId = ref('');
const loading = ref(false);
const error = ref('');

async function handleLogin() {
  if (!name.value.trim()) {
    error.value = '请输入用户名';
    return;
  }

  loading.value = true;
  error.value = '';

  try {
    await userStore.login(name.value.trim(), email.value.trim() || undefined);
    navigateToEditor();
  } catch (err) {
    error.value = err.message;
  } finally {
    loading.value = false;
  }
}

async function handleGuestLogin() {
  loading.value = true;
  error.value = '';

  try {
    await userStore.loginAsGuest(name.value.trim() || undefined);
    navigateToEditor();
  } catch (err) {
    error.value = err.message;
  } finally {
    loading.value = false;
  }
}

async function navigateToEditor() {
  const documentStore = useDocumentStore();

  if (documentId.value.trim()) {
    router.push(`/editor/${documentId.value.trim()}`);
  } else {
    try {
      const doc = await documentStore.createDocument(
        userStore.user.id,
        '新文档'
      );
      router.push(`/editor/${doc.id}`);
    } catch (err) {
      error.value = err.message;
    }
  }
}
</script>

<style scoped>
.login-container {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
}

.login-card {
  background: white;
  padding: 40px;
  border-radius: 16px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
  width: 100%;
  max-width: 400px;
}

.login-card h1 {
  margin: 0 0 8px;
  font-size: 28px;
  color: #1a1a2e;
}

.login-card > p {
  margin: 0 0 32px;
  color: #666;
  font-size: 14px;
}

.form-group {
  margin-bottom: 20px;
}

.form-group label {
  display: block;
  margin-bottom: 8px;
  color: #333;
  font-weight: 500;
  font-size: 14px;
}

.form-group input {
  width: 100%;
  padding: 12px 16px;
  border: 2px solid #e5e7eb;
  border-radius: 8px;
  font-size: 14px;
  outline: none;
  transition: border-color 0.2s;
}

.form-group input:focus {
  border-color: #667eea;
}

.btn-primary,
.btn-secondary {
  width: 100%;
  padding: 14px;
  border: none;
  border-radius: 8px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-primary {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  margin-bottom: 12px;
}

.btn-primary:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(102, 126, 234, 0.4);
}

.btn-secondary {
  background: white;
  color: #666;
  border: 2px solid #e5e7eb;
}

.btn-secondary:hover {
  border-color: #667eea;
  color: #667eea;
}

.error {
  margin-top: 16px;
  color: #e74c3c;
  font-size: 14px;
}
</style>
