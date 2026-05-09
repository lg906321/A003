<template>
  <div class="export-menu" v-if="visible">
    <div class="export-menu-header">
      <span class="export-title">导出文档</span>
    </div>
    <div class="export-options">
      <button class="export-option" @click="exportMarkdown">
        <span class="export-icon">📄</span>
        <span class="export-text">
          <span class="export-format">Markdown</span>
          <span class="export-desc">导出为 .md 文件</span>
        </span>
      </button>
      <button class="export-option" @click="exportHtml">
        <span class="export-icon">🌐</span>
        <span class="export-text">
          <span class="export-format">HTML</span>
          <span class="export-desc">导出为 .html 文件（可用浏览器打印为 PDF）</span>
        </span>
      </button>
    </div>
    <div class="export-hint">
      提示：导出 HTML 后，可在浏览器中使用 Ctrl+P 或 Cmd+P 打印为 PDF
    </div>
  </div>
</template>

<script setup>
import { defineProps, defineEmits } from 'vue';

const props = defineProps({
  visible: {
    type: Boolean,
    default: false,
  },
  documentId: {
    type: String,
    required: true,
  },
});

const emit = defineEmits(['close']);

async function exportMarkdown() {
  const { useDocumentStore } = await import('../stores/document');
  const documentStore = useDocumentStore();
  documentStore.exportDocument(props.documentId, 'markdown');
  emit('close');
}

async function exportHtml() {
  const { useDocumentStore } = await import('../stores/document');
  const documentStore = useDocumentStore();
  documentStore.exportDocument(props.documentId, 'html');
  emit('close');
}
</script>

<style scoped>
.export-menu {
  position: absolute;
  top: 100%;
  right: 0;
  margin-top: 8px;
  background: white;
  border-radius: 12px;
  box-shadow: 0 10px 40px rgba(0, 0, 0, 0.15);
  width: 320px;
  z-index: 100;
  overflow: hidden;
  border: 1px solid #e5e7eb;
}

.export-menu-header {
  padding: 14px 16px;
  border-bottom: 1px solid #e5e7eb;
}

.export-title {
  font-size: 14px;
  font-weight: 600;
  color: #111827;
}

.export-options {
  padding: 8px;
}

.export-option {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border: none;
  background: transparent;
  border-radius: 8px;
  cursor: pointer;
  text-align: left;
  transition: background 0.15s;
}

.export-option:hover {
  background: #f3f4f6;
}

.export-icon {
  font-size: 24px;
}

.export-text {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.export-format {
  font-size: 14px;
  font-weight: 500;
  color: #111827;
}

.export-desc {
  font-size: 12px;
  color: #6b7280;
}

.export-hint {
  padding: 12px 16px;
  background: #f9fafb;
  font-size: 12px;
  color: #6b7280;
  border-top: 1px solid #e5e7eb;
}
</style>
