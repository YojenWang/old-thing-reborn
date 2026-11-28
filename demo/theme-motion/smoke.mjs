import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const edgePath = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const port = 9500 + Math.floor(Math.random() * 1000);
const profile = mkdtempSync(join(tmpdir(), 'theme-motion-edge-'));
const edge = spawn(edgePath, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore' });
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pending = new Map();
let ws;
let sequence = 0;

async function connect() {
  for (let i = 0; i < 80; i += 1) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = pages.find((item) => item.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await pause(150);
  }
  throw new Error('Browser did not start');
}

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, userGesture: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}

function assert(value, message) {
  if (!value) throw new Error(message);
}

try {
  ws = new WebSocket(await connect());
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) return;
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    if (message.error) entry.reject(new Error(message.error.message));
    else entry.resolve(message.result);
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: 'http://127.0.0.1:4181/demo/theme-motion/' });
  await pause(1100);
  const before = await evaluate('({ width: innerWidth, overflow: document.documentElement.scrollWidth - innerWidth, pieces: document.querySelector("#pieces").textContent })');
  assert(before.width === 390, `Expected 390px viewport, got ${before.width}`);
  assert(before.overflow <= 0, `Horizontal overflow: ${before.overflow}px`);
  assert(before.pieces === '2 片', 'Initial material count is wrong');
  await send('Page.captureScreenshot', { format: 'png', fromSurface: true }).then(({ data }) => writeFileSync(join(profile, 'mobile.png'), Buffer.from(data, 'base64')));
  await evaluate("document.querySelector('[data-cells=\"4\"]').click()");
  const after = await evaluate('({ pieces: document.querySelector("#pieces").textContent, step: document.querySelector("#step-pieces").textContent, dividers: [...document.querySelectorAll(".divider")].filter((x) => !x.classList.contains("is-off")).length })');
  assert(after.pieces === '3 片' && after.step === '3 片' && after.dividers === 3, 'Cell change did not update dependent content');
  await evaluate('document.querySelector("#undo").click()');
  assert(await evaluate('document.querySelector("#pieces").textContent') === '2 片', 'Undo failed');
  await evaluate('const slider = document.querySelector("#length"); slider.value = 320; slider.dispatchEvent(new Event("input", { bubbles: true }));');
  assert(await evaluate('document.querySelector("#dimension").textContent') === '内长 320 mm', 'Live slider update failed');
  await evaluate('document.querySelector("#undo").click()');
  assert(await evaluate('document.querySelector("#dimension").textContent') === '内长 280 mm', 'Slider undo failed');
  console.log(JSON.stringify({ ok: true, viewport: before.width, overflow: before.overflow, screenshot: join(profile, 'mobile.png') }));
} finally {
  ws?.close();
  edge.kill();
}
