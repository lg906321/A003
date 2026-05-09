const Document = require('../models/Document');

class ExportService {
  exportToMarkdown(doc) {
    const title = doc.title || 'Untitled Document';
    const content = doc.content || '';
    
    const markdown = `# ${title}\n\n${content}`;
    
    return {
      filename: `${title.replace(/[^\w\s-]/g, '_').trim() || 'document'}.md`,
      content: markdown,
      mimeType: 'text/markdown',
    };
  }

  contentToHtml(doc) {
    const title = doc.title || 'Untitled Document';
    const content = doc.content || '';
    
    const htmlContent = this.plainTextToHtml(content);
    
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${this.escapeHtml(title)}</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif;
      max-width: 800px;
      margin: 40px auto;
      padding: 0 20px;
      line-height: 1.6;
      color: #1a1a1a;
    }
    h1 {
      border-bottom: 2px solid #eee;
      padding-bottom: 10px;
      color: #111;
    }
    pre {
      background: #f5f5f5;
      padding: 16px;
      border-radius: 4px;
      overflow-x: auto;
      font-family: 'Consolas', 'Monaco', 'Courier New', monospace;
    }
    code {
      background: #f5f5f5;
      padding: 2px 6px;
      border-radius: 3px;
      font-family: 'Consolas', 'Monaco', 'Courier New', monospace;
    }
    .page-footer {
      margin-top: 40px;
      padding-top: 20px;
      border-top: 1px solid #eee;
      font-size: 12px;
      color: #666;
      text-align: center;
    }
  </style>
</head>
<body>
  <h1>${this.escapeHtml(title)}</h1>
  <div class="content">
    ${htmlContent}
  </div>
  <div class="page-footer">
    导出时间: ${new Date().toLocaleString('zh-CN')}
  </div>
</body>
</html>`;
  }

  plainTextToHtml(text) {
    if (!text) return '';
    
    return text
      .split('\n')
      .map(line => {
        if (line.trim() === '') {
          return '<p>&nbsp;</p>';
        }
        return `<p>${this.escapeHtml(line)}</p>`;
      })
      .join('\n');
  }

  escapeHtml(text) {
    if (!text) return '';
    const div = { innerHTML: '' };
    div.innerHTML = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
    return div.innerHTML;
  }

  async exportToHtml(doc) {
    const title = doc.title || 'Untitled Document';
    const html = this.contentToHtml(doc);
    
    return {
      filename: `${title.replace(/[^\w\s-]/g, '_').trim() || 'document'}.html`,
      content: html,
      mimeType: 'text/html',
    };
  }
}

module.exports = new ExportService();
