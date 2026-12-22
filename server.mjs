// 零依赖静态文件服务器：node server.mjs [端口]
// （特效代码使用 ES Module，需要通过 http 访问，不能直接双击 index.html）
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || process.argv[2] || 5173);
const host = process.env.HOST || '127.0.0.1';
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
  let p;
  try {
    const rawPath = typeof req.url === 'string' ? req.url.split(/[?#]/, 1)[0] : '';
    if (!rawPath.startsWith('/')) throw new Error('Invalid request path');
    p = decodeURIComponent(rawPath);
  } catch { res.writeHead(400); return res.end('Bad request'); }
  if (p.includes('\0')) { res.writeHead(400); return res.end('Bad request'); }
  const segments = p.split('/');
  if (p.includes('\\') || segments.some((segment) => segment.startsWith('.'))) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  if (segments.some((segment) => ['docs', 'node_modules', 'tools'].includes(segment))) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  if (p.endsWith('/')) p += 'index.html';
  const isPage = p === '/index.html' || p === '/effect-lab.html';
  const isDistAsset = p.startsWith('/dist/');
  const isSourceModule = p.startsWith('/src/') && path.extname(p) === '.js';
  if (!isPage && !isDistAsset && !isSourceModule) { res.writeHead(403); return res.end('Forbidden'); }
  const file = path.resolve(root, `.${p}`);
  if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, {
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
      });
      return res.end('Not found');
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(data);
  });
});

server.listen(port, host, () => {
  console.log(`像素特效实验室已启动： http://localhost:${port}`);
});
