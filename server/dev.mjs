import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { handleRequest } from '../functions/ai.mjs';

const root = path.resolve(import.meta.dirname, '..');
const webRoot = path.join(root, 'web');
const PORT = Number(process.env.PORT || 4174);
const HOST = process.env.HOST || '127.0.0.1';

const ENV_NAMES = ['ZHIPU_API_KEY', 'ZHIPU_BASE_URL', 'DEEPSEEK_API_KEY', 'DEEPSEEK_BASE_URL'];
const env = {};

try {
  const text = fs.readFileSync(path.join(root, '.env.local'), 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const i = trimmed.indexOf('=');
    if (i < 0) continue;
    let value = trimmed.slice(i + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    env[trimmed.slice(0, i).trim()] = value;
  }
} catch {
  console.log('[dev] .env.local not found; AI endpoints will report not configured.');
}

for (const name of ENV_NAMES) {
  if (process.env[name]) env[name] = process.env[name];
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function sendText(res, status, message) {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
  res.end(message);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2_000_000) {
      const error = new Error('payload too large');
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function toHeaders(nodeHeaders) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(nodeHeaders)) {
    if (typeof value === 'string') headers.set(name, value);
    else if (Array.isArray(value)) headers.set(name, value.join(', '));
  }
  return headers;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || `${HOST}:${PORT}`}`);

  if (url.pathname.startsWith('/functions/v1/app')) {
    try {
      const body = ['GET', 'HEAD'].includes(req.method || 'GET') ? undefined : await readBody(req);
      const request = new Request(url, {
        method: req.method,
        headers: toHeaders(req.headers),
        body,
      });
      const response = await handleRequest(request, { get: (name) => env[name] });
      const headers = Object.fromEntries(response.headers);
      res.writeHead(response.status, headers);
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      if (error?.status === 413) {
        res.writeHead(413, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, code: 'payload_too_large', message: '请求内容太大。' }));
        return;
      }
      console.error('[dev] api error', error?.name || 'error');
      res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, code: 'internal_error', message: '开发服务器内部出错。' }));
    }
    return;
  }

  let rel;
  try {
    rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
  } catch {
    sendText(res, 400, 'Bad request');
    return;
  }
  if (rel.includes('\0')) {
    sendText(res, 400, 'Bad request');
    return;
  }
  let file = path.resolve(webRoot, rel);
  if (file !== webRoot && !file.startsWith(webRoot + path.sep)) {
    sendText(res, 403, 'Forbidden');
    return;
  }

  try {
    const stat = await fsp.stat(file);
    if (stat.isDirectory()) file = path.join(file, 'index.html');
  } catch {
    if (!path.extname(rel)) {
      file = path.join(webRoot, 'index.html');
    } else {
      sendText(res, 404, 'Not found');
      return;
    }
  }

  try {
    const data = await fsp.readFile(file);
    res.writeHead(200, {
      'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'content-length': data.length,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'same-origin',
    });
    if (req.method === 'HEAD') res.end();
    else res.end(data);
  } catch {
    sendText(res, 404, 'Not found');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[dev] 旧物重塑 running at http://${HOST}:${PORT}/`);
  console.log(`[dev] AI health: http://${HOST}:${PORT}/functions/v1/app/health`);
  console.log(`[dev] keys loaded: vision=${Boolean(env.ZHIPU_API_KEY)} text=${Boolean(env.DEEPSEEK_API_KEY)}`);
});

server.on('error', (error) => {
  console.error('[dev] failed to start:', error.code || error.message);
  process.exitCode = 1;
});