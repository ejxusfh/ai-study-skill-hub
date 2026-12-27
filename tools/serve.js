'use strict';

/* 本地预览用静态服务器：node tools/serve.js [端口]
 * 只绑定 127.0.0.1，默认 8765。线上直接部署静态文件即可，不需要它。
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

function createServer(root) {
  const base = path.resolve(root || ROOT);

  return http.createServer((request, response) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    } catch (error) {
      response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('bad request');
      return;
    }

    if (pathname === '/') pathname = '/index.html';
    const file = path.resolve(base, '.' + pathname);
    const inside = file === base || file.startsWith(base + path.sep);
    if (!inside) {
      response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('forbidden');
      return;
    }

    fs.stat(file, (statError, stats) => {
      if (statError || !stats.isFile()) {
        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('not found');
        return;
      }
      fs.readFile(file, (readError, content) => {
        if (readError) {
          response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
          response.end('read error');
          return;
        }
        const ext = path.extname(file).toLowerCase();
        const headers = {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Content-Length': content.length,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': ext === '.json' || ext === '.html' ? 'no-cache' : 'public, max-age=300'
        };
        response.writeHead(200, headers);
        if (request.method === 'HEAD') response.end();
        else response.end(content);
      });
    });
  });
}

if (require.main === module) {
  const port = Number(process.argv[2] || process.env.PORT || 8765);
  const server = createServer(ROOT);
  server.listen(port, '127.0.0.1', () => {
    console.log(`技能目录本地预览：http://127.0.0.1:${port}/`);
    console.log('按 Ctrl+C 停止。');
  });
  server.on('error', (error) => {
    console.error('启动失败：' + error.message);
    process.exitCode = 1;
  });
}

module.exports = { createServer, ROOT };
