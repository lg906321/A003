<template>
  <div class="monaco-editor-container" ref="editorContainer"></div>
</template>

<script setup>
import { ref, onMounted, onUnmounted, watch, computed, nextTick } from 'vue';
import * as monaco from 'monaco-editor';
import { useDocumentStore } from '../stores/document';
import Operation from '../utils/operations';

const props = defineProps({
  modelValue: {
    type: String,
    default: '',
  },
  readOnly: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(['update:modelValue', 'cursorChange', 'localOperation']);

const editorContainer = ref(null);
const documentStore = useDocumentStore();

let editor = null;
let decorations = [];
let isApplyingRemote = false;
let lastKnownModelValue = '';

const remoteUserCursors = computed(() => documentStore.remoteCursors);
const collaborators = computed(() => documentStore.collaborators);

function getPositionOffset(lineNumber, column) {
  const model = editor.getModel();
  let offset = 0;
  for (let i = 1; i < lineNumber; i++) {
    offset += model.getLineLength(i) + 1;
  }
  offset += column - 1;
  return offset;
}

function offsetToPosition(offset) {
  const model = editor.getModel();
  const value = model.getValue();
  let line = 1;
  let column = 1;
  let current = 0;

  while (current < offset && current < value.length) {
    if (value[current] === '\n') {
      line++;
      column = 1;
    } else {
      column++;
    }
    current++;
  }

  return { lineNumber: line, column };
}

function createOperationFromMonacoChanges(changes, originalContent) {
  const ops = new Operation();
  let docIndex = 0;
  const contentLen = originalContent.length;

  for (const change of changes) {
    const range = change.range;
    const startOffset = getPositionOffset(range.startLineNumber, range.startColumn);
    const endOffset = getPositionOffset(range.endLineNumber, range.endColumn);
    const deletedLen = endOffset - startOffset;
    const insertedText = change.text;

    if (startOffset > docIndex) {
      ops.add(Operation.retain(startOffset - docIndex));
      docIndex = startOffset;
    }

    if (deletedLen > 0) {
      const deletedText = originalContent.slice(startOffset, endOffset);
      ops.add(Operation.delete(deletedText));
      docIndex += deletedLen;
    }

    if (insertedText.length > 0) {
      ops.add(Operation.insert(insertedText));
    }
  }

  if (docIndex < contentLen) {
    ops.add(Operation.retain(contentLen - docIndex));
  }

  return Operation.simplify(ops);
}

function applyOperationToEditor(operation) {
  isApplyingRemote = true;

  try {
    const model = editor.getModel();
    const op = Operation.fromJSON(operation);
    const currentValue = model.getValue();

    let docIndex = 0;
    const edits = [];

    for (const opItem of op.ops) {
      if (opItem.type === 'retain') {
        docIndex += opItem.count;
      } else if (opItem.type === 'insert') {
        const pos = offsetToPosition(docIndex);
        edits.push({
          range: new monaco.Range(pos.lineNumber, pos.column, pos.lineNumber, pos.column),
          text: opItem.text,
          forceMoveMarkers: true,
        });
      } else if (opItem.type === 'delete') {
        const startPos = offsetToPosition(docIndex);
        const endPos = offsetToPosition(docIndex + opItem.text.length);
        edits.push({
          range: new monaco.Range(startPos.lineNumber, startPos.column, endPos.lineNumber, endPos.column),
          text: '',
          forceMoveMarkers: true,
        });
        docIndex += opItem.text.length;
      }
    }

    if (edits.length > 0) {
      model.applyEdits(edits);
      lastKnownModelValue = model.getValue();
      emit('update:modelValue', lastKnownModelValue);
    }
  } finally {
    nextTick(() => {
      isApplyingRemote = false;
    });
  }
}

function updateRemoteCursors() {
  if (!editor) return;

  const newDecorations = [];

  for (const [userId, cursorInfo] of Object.entries(remoteUserCursors.value)) {
    const user = collaborators.value.find(c => c.id === userId);
    if (!user) continue;

    const color = user.color;
    const position = cursorInfo.position;
    const selectionStart = cursorInfo.selectionStart;
    const selectionEnd = cursorInfo.selectionEnd;

    if (selectionStart !== undefined && selectionEnd !== undefined && selectionStart !== selectionEnd) {
      const startPos = offsetToPosition(Math.min(selectionStart, selectionEnd));
      const endPos = offsetToPosition(Math.max(selectionStart, selectionEnd));
      newDecorations.push({
        range: new monaco.Range(startPos.lineNumber, startPos.column, endPos.lineNumber, endPos.column),
        options: {
          inlineClassName: 'remote-selection',
          inlineClassNameAffectsLetterSpacing: true,
          hoverMessage: { value: user.name },
          className: 'remote-selection-bg',
        },
      });
    }

    const cursorPos = offsetToPosition(position !== undefined ? position : (selectionStart !== undefined ? selectionStart : 0));
    newDecorations.push({
      range: new monaco.Range(cursorPos.lineNumber, cursorPos.column, cursorPos.lineNumber, cursorPos.column),
      options: {
        afterContentClassName: 'remote-cursor',
        hoverMessage: { value: user.name },
        beforeContentClassName: '',
      },
    });
  }

  decorations = editor.deltaDecorations(decorations, newDecorations);
}

onMounted(() => {
  lastKnownModelValue = props.modelValue;

  editor = monaco.editor.create(editorContainer.value, {
    value: props.modelValue,
    language: 'plaintext',
    theme: 'vs',
    automaticLayout: true,
    readOnly: props.readOnly,
    minimap: { enabled: false },
    fontSize: 14,
    wordWrap: 'on',
    lineNumbers: 'on',
    renderLineHighlight: 'line',
    scrollBeyondLastLine: false,
    formatOnPaste: true,
    formatOnType: true,
    tabSize: 2,
    insertSpaces: true,
    trimAutoWhitespace: false,
  });

  editor.onDidChangeModelContent((event) => {
    if (isApplyingRemote) {
      return;
    }

    const originalContent = lastKnownModelValue;
    lastKnownModelValue = editor.getValue();

    const operation = createOperationFromMonacoChanges(event.changes, originalContent);

    if (operation.ops.length > 0) {
      emit('localOperation', operation.toJSON(), documentStore.version);
      emit('update:modelValue', lastKnownModelValue);
    }
  });

  editor.onDidChangeCursorPosition((event) => {
    const position = getPositionOffset(event.position.lineNumber, event.position.column);
    emit('cursorChange', position);
  });

  editor.onDidChangeCursorSelection((event) => {
    const selection = event.selection;
    const start = getPositionOffset(selection.startLineNumber, selection.startColumn);
    const end = getPositionOffset(selection.endLineNumber, selection.endColumn);
    documentStore.sendCursor(start, start, end);
  });
});

watch(() => props.modelValue, (newValue) => {
  if (!editor) return;

  const currentValue = editor.getValue();
  if (currentValue !== newValue && !isApplyingRemote) {
    isApplyingRemote = true;
    editor.setValue(newValue);
    lastKnownModelValue = newValue;
    nextTick(() => {
      isApplyingRemote = false;
    });
  }
});

watch(remoteUserCursors, () => {
  if (editor) {
    updateRemoteCursors();
  }
}, { deep: true });

watch(() => props.readOnly, (newReadOnly) => {
  if (editor) {
    editor.updateOptions({ readOnly: newReadOnly });
  }
});

onUnmounted(() => {
  if (editor) {
    editor.dispose();
    editor = null;
  }
});

defineExpose({
  applyOperation: applyOperationToEditor,
});
</script>

<style>
.monaco-editor-container {
  width: 100%;
  height: 100%;
}

.remote-cursor {
  width: 2px;
  height: 1.2em;
  background-color: var(--cursor-color, #4285f4);
  display: inline-block;
  vertical-align: text-top;
  margin-left: -1px;
  animation: blink 1s infinite;
}

@keyframes blink {
  0%, 50% { opacity: 1; }
  51%, 100% { opacity: 0.3; }
}

.remote-selection {
  background-color: rgba(66, 133, 244, 0.2);
}

.remote-selection-bg {
  background-color: rgba(66, 133, 244, 0.2);
}
</style>
