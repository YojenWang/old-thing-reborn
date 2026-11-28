import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMaterialText, checkService } from '../web/src/api.js';

test('网络无响应时结束等待，并返回可重试的超时错误', async (t) => {
  const timer = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (callback, ms, ...args) => timer(callback, Math.min(ms, 15), ...args));
  t.mock.method(globalThis, 'fetch', (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
  }));
  await assert.rejects(parseMaterialText('一个高二十二厘米的空塑料瓶'), (error) => error.code === 'timeout');
});

test('响应正文读取停滞也会超时', async (t) => {
  const timer = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (callback, ms, ...args) => timer(callback, Math.min(ms, 15), ...args));
  t.mock.method(globalThis, 'fetch', async (_url, { signal }) => ({
    text: () => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })),
  }));
  await assert.rejects(parseMaterialText('一个高二十二厘米的空塑料瓶'), (error) => error.code === 'timeout');
});

test('断网后可重新连接，不保留失败的请求状态', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  assert.equal((await checkService({ force: true })).online, false);
  fetchMock.mock.mockImplementation(async () => new Response(JSON.stringify({ ok: true, capabilities: { vision: true } }), { status: 200 }));
  const service = await checkService({ force: true });
  assert.equal(service.online, true);
  assert.equal(service.vision, true);
});
