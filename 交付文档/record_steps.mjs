// Drive the real UI and record a sequence of browser frames and pointer positions.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';

const work = mkdtempSync(join(tmpdir(), 'jiuwu-forum-'));
const profile = join(work, 'edge');
const output = resolve(process.argv[2] || join(tmpdir(), 'jiuwu-forum-frames'));
const port = 9700 + process.pid % 200;
const url = process.env.BASE_URL || 'http://127.0.0.1:4174/';
const width = 1360;
const height = 880;
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--disable-extensions',
  '--remote-debugging-port=' + port, '--user-data-dir=' + profile, 'about:blank',
], { stdio: 'ignore', windowsHide: true });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pending = new Map();
let ws;
let seq = 0;
let point = { x: 70, y: 110 };
let caption;
let clip;
const clips = {};
mkdirSync(output, { recursive: true });

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result?.value;
}

async function until(expression, label, timeout = 85000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await evaluate(expression)) return;
    await wait(350);
  }
  throw new Error('Timed out: ' + label);
}

function begin(name, label) {
  clip = clips[name] = [];
  caption = label;
  point = { x: 72, y: 115 };
}

async function frame(duration = 80, ring = 0, pressed = false) {
  const name = 'frame-' + seq + '.jpg';
  const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
  writeFileSync(join(output, name), Buffer.from(data, 'base64'));
  clip.push({ name, ...point, caption, duration, ring, pressed });
}

async function mouse(type, extra = {}) {
  await send('Input.dispatchMouseEvent', { type, ...point, ...extra });
}

async function move(to, steps = 9, dragging = false) {
  const from = point;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const eased = t * t * (3 - 2 * t);
    point = { x: Math.round(from.x + (to.x - from.x) * eased), y: Math.round(from.y + (to.y - from.y) * eased) };
    await mouse('mouseMoved', dragging ? { button: 'left', buttons: 1 } : {});
    if (dragging) await wait(40);
    await frame(dragging ? 75 : 52, 0, dragging);
  }
}

const find = (selector) => 'document.querySelector(' + JSON.stringify(selector) + ')';

async function position(selector, fx = 0.5, fy = 0.5) {
  const result = await evaluate('(() => {const el=' + find(selector) + '; if(!el) return null; const r=el.getBoundingClientRect();return {x:r.left+r.width*' + fx + ',y:r.top+r.height*' + fy + '}})()');
  if (!result || result.x < 0 || result.x >= width || result.y < 0 || result.y >= height) {
    throw new Error('Control outside recording area: ' + selector + ' ' + JSON.stringify(result));
  }
  return result;
}

async function click(selector, duration = 480, resultCaption) {
  await move(await position(selector));
  await mouse('mousePressed', { button: 'left', buttons: 1, clickCount: 1 });
  await frame(70, 1, true);
  await mouse('mouseReleased', { button: 'left', buttons: 0, clickCount: 1 });
  if (resultCaption) caption = resultCaption;
  await wait(45);
  await frame(85, 2);
  await wait(70);
  await frame(90, 3);
  await wait(140);
  await frame(duration);
}

async function scrollTo(selector, top = 115) {
  const from = await evaluate('scrollY');
  const to = await evaluate('Math.max(0, ' + find(selector) + '.getBoundingClientRect().top + scrollY - ' + top + ')');
  if (Math.abs(from - to) < 10) return;
  for (let i = 1; i <= 9; i++) {
    const t = i / 9;
    await evaluate('window.scrollTo({top:' + Math.round(from + (to - from) * (1 - (1 - t) ** 2)) + ',behavior:"instant"})');
    await frame(55);
  }
}

try {
  let socket;
  for (let i = 0; i < 70 && !socket; i++) {
    try {
      const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
      socket = pages.find((p) => p.type === 'page')?.webSocketDebuggerUrl;
    } catch {}
    if (!socket) await wait(150);
  }
  if (!socket) throw new Error('Edge did not open its recording session');
  ws = new WebSocket(socket);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
  };
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width, height, screenWidth: width, screenHeight: height, deviceScaleFactor: 1, mobile: false,
  });
  await send('Page.navigate', { url: new URL('#/materials', url).href });
  await until(find('[data-mode="sample"]'), 'materials page', 8000);

  begin('material', '打开饮料瓶示例');
  await frame(580);
  await click('[data-mode="sample"]', 350);
  caption = '让 AI 识别瓶身';
  await click('[data-action="use-sample"]', 340);
  await until(find('[data-model-size="H"]'), 'live material recognition');
  caption = '得到近似 3D 和尺寸';
  await scrollTo('[data-material-canvas]', 155);
  await frame(1000);
  caption = '按实物核对，再确认';
  await scrollTo('[data-action="confirm-model"]', 650);
  await click('[data-action="confirm-model"]', 360, '用确认过的材料继续');
  await until('location.hash.startsWith("#/ideas")', 'ideas page', 5000);
  console.log('Material segment recorded');

  await until(find('.ai-idea-card'), 'live ideas generation');
  await evaluate(find('.ai-ideas') + '.scrollIntoView({block:"start",behavior:"instant"})');
  await wait(180);
  begin('ideas', '比较 AI 给出的改造方向');
  await frame(800);
  caption = '看清需要补什么材料';
  await scrollTo('.ai-idea-card', 190);
  await frame(750);
  caption = '选一个方向生成 3D';
  await scrollTo('[data-build-concept]', 640);
  await click('[data-build-concept]', 400);
  await until(find('[data-concept-canvas]'), 'live concept generation', 120000);
  await frame(950);
  console.log('Ideas and live concept recorded');

  begin('design', '拖动 3D，换个角度看');
  await scrollTo('[data-concept-canvas]', 145);
  await frame(590);
  const from = await position('[data-concept-canvas]', 0.46, 0.38);
  const to = await position('[data-concept-canvas]', 0.73, 0.49);
  await move(from);
  await mouse('mousePressed', { button: 'left', buttons: 1, clickCount: 1 });
  await frame(80, 1, true);
  await move(to, 15, true);
  await mouse('mouseReleased', { button: 'left', buttons: 0, clickCount: 1 });
  await frame(650);
  caption = '调总长，结构实时更新';
  const plus = '[data-concept-size-step="length:10"]:not(:disabled)';
  const before = await evaluate(find('[data-concept-size="length"]') + '.value');
  await click(plus, 900);
  if (await evaluate(find('[data-concept-size="length"]') + '.value') === before) throw new Error('Design size did not change');
  caption = '撤销，恢复原尺寸';
  await click('.site-header [data-action="concept-undo"]:not(:disabled)', 750);
  if (await evaluate(find('[data-concept-size="length"]') + '.value') !== before) throw new Error('Undo did not restore the design');
  console.log('Design segment recorded');

  await send('Page.navigate', { url: new URL('#/make?engine=concept', url).href });
  await until(find('[data-concept-step]:not(:disabled)'), 'make page', 6500);
  begin('make', '查看部件尺寸和制作步骤');
  const next = '[data-concept-step]:not(:checked):not(:disabled)';
  await evaluate(find(next) + '.scrollIntoView({block:"center",behavior:"instant"})');
  await wait(150);
  await frame(850);
  caption = '做完一步，勾选一步';
  await click(next, 540);
  caption = '进度随勾选更新';
  await click(next, 940);
  if (await evaluate('document.querySelectorAll("[data-concept-step]:checked").length') < 2) throw new Error('Progress did not update');

  writeFileSync(join(output, 'timeline.json'), JSON.stringify({ width, height, clips }));
  console.log('Four segments recorded in ' + output);
} finally {
  ws?.close();
  edge.kill();
  if (dirname(profile) === work && dirname(work) === tmpdir()) {
    await wait(400);
    try { rmSync(work, { recursive: true, force: true }); } catch {}
  }
}
