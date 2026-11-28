import http from 'node:http';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const statePath = join(here, 'state.json');
const pagePath = join(here, 'index.html');
const host = process.env.COLLAB_HOST || '127.0.0.1';
const port = Number(process.env.COLLAB_PORT || 4188);
const MAX_BODY = 80_000;
const AUTHORS = new Set(['用户', 'Codex', 'Qoder']);
const KINDS = new Set(['direction', 'task', 'report', 'review', 'question']);
const STATUSES = new Set(['todo', 'doing', 'review', 'done', 'blocked']);

let writeQueue = Promise.resolve();

function cleanText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function id(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function now() {
  return new Date().toISOString();
}

async function readState() {
  const raw = await readFile(statePath, 'utf8');
  const state = JSON.parse(raw);
  if (state?.schema !== 1 || !Array.isArray(state.tasks) || !Array.isArray(state.messages)) {
    throw new Error('协作状态文件格式不正确。');
  }
  return state;
}

async function saveState(state) {
  state.updatedAt = now();
  const temporary = `${statePath}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  await rename(temporary, statePath);
}

function mutate(update) {
  const job = async () => {
    const state = await readState();
    const value = await update(state);
    await saveState(state);
    return value;
  };
  writeQueue = writeQueue.then(job, job);
  return writeQueue;
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) {
      const error = new Error('请求过大。');
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    const error = new Error('请求不是有效 JSON。');
    error.status = 400;
    throw error;
  }
}

function reply(res, status, payload) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(JSON.stringify(payload));
}

function validateMessage(input) {
  const author = cleanText(input?.author, 16);
  const kind = cleanText(input?.kind, 16);
  const text = cleanText(input?.text, 2_000);
  if (!AUTHORS.has(author)) throw new Error('请选择消息作者。');
  if (!KINDS.has(kind)) throw new Error('消息类型无效。');
  if (!text) throw new Error('消息内容不能为空。');
  return { id: id('msg'), author, kind, text, createdAt: now() };
}

function validateTask(input) {
  const title = cleanText(input?.title, 100);
  const owner = cleanText(input?.owner, 16);
  const acceptance = cleanText(input?.acceptance, 500);
  if (!title) throw new Error('任务标题不能为空。');
  if (!AUTHORS.has(owner) || owner === '用户') throw new Error('任务负责人只能是 Codex 或 Qoder。');
  if (!acceptance) throw new Error('请写明验收条件。');
  const timestamp = now();
  return { id: id('task'), title, owner, acceptance, status: 'todo', createdAt: timestamp, updatedAt: timestamp };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || `${host}:${port}`}`);
  try {
    if (req.method === 'GET' && url.pathname === '/api/state') {
      reply(res, 200, { ok: true, state: await readState() });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/messages') {
      const message = validateMessage(await readBody(req));
      await mutate((state) => { state.messages.push(message); });
      reply(res, 201, { ok: true, message });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/tasks') {
      const task = validateTask(await readBody(req));
      await mutate((state) => { state.tasks.push(task); });
      reply(res, 201, { ok: true, task });
      return;
    }
    const editMatch = url.pathname.match(/^\/api\/tasks\/([^/]+)$/);
    if (editMatch && ['PATCH', 'DELETE'].includes(req.method)) {
      const input = await readBody(req);
      const changes = req.method === 'PATCH' ? validateTask(input) : null;
      const task = await mutate((state) => {
        const index = state.tasks.findIndex((item) => item.id === decodeURIComponent(editMatch[1]));
        if (index < 0) { const error = new Error('找不到任务，可能已被删除。'); error.status = 404; throw error; }
        const found = state.tasks[index];
        if (input.updatedAt !== found.updatedAt) { const error = new Error('任务已被其他人更新，请刷新后重新操作。'); error.status = 409; throw error; }
        if (req.method === 'DELETE') {
          state.deletedTasks ||= [];
          state.deletedTasks.push({ ...found, deletedAt: now() });
          state.tasks.splice(index, 1);
        } else {
          Object.assign(found, {title: changes.title, owner: changes.owner, acceptance: changes.acceptance, updatedAt: now()});
        }
        return found;
      });
      reply(res, 200, {ok: true, task});
      return;
    }
    const taskMatch = url.pathname.match(/^\/api\/tasks\/([^/]+)\/status$/);
    if (req.method === 'POST' && taskMatch) {
      const input = await readBody(req);
      const status = cleanText(input?.status, 16);
      if (!STATUSES.has(status)) throw new Error('任务状态无效。');
      const task = await mutate((state) => {
        const found = state.tasks.find((item) => item.id === decodeURIComponent(taskMatch[1]));
        if (!found) {
          const error = new Error('找不到任务。');
          error.status = 404;
          throw error;
        }
        found.status = status;
        found.updatedAt = now();
        return found;
      });
      reply(res, 200, { ok: true, task });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/') {
      const page = await readFile(pagePath);
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      res.end(page);
      return;
    }
    reply(res, 404, { ok: false, message: 'Not found' });
  } catch (error) {
    reply(res, error?.status || 400, { ok: false, message: error?.message || '服务器发生错误。' });
  }
});

server.listen(port, host, () => {
  console.log(`协作工作台运行于 http://${host}:${port}`);
  console.log('状态写入通过单服务队列和临时文件替换完成。');
});
