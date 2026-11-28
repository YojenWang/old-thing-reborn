import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = Number(process.env.CDP_PORT) || (9300 + (process.pid % 600));
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4174';
const OUT = resolve(import.meta.dirname, 'shots');
const PROFILE = join(tmpdir(), `bzjt-edge-${process.pid}`);
mkdirSync(OUT, { recursive: true });

async function removeProfile() {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    rmSync(PROFILE, { recursive: true, force: true });
    if (!existsSync(PROFILE)) return;
    // Edge can still hold a lock right after the process is killed.
    await new Promise((item) => setTimeout(item, 500));
  }
}

// A killed run leaves its profile behind; sweep stale ones from the temp dir.
for (const name of readdirSync(tmpdir())) {
  if (!name.startsWith('bzjt-edge-')) continue;
  const path = join(tmpdir(), name);
  try {
    if (Date.now() - statSync(path).mtimeMs > 6 * 3600_000) {
      rmSync(path, { recursive: true, force: true });
    }
  } catch {}
}

const edge = spawn(EDGE, [
  '--headless=new',
  '--disable-gpu',
  '--hide-scrollbars',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-extensions',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${PROFILE}`,
  '--window-size=1440,1100',
  'about:blank',
], { stdio: ['ignore', 'pipe', 'pipe'] });

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
let seq = 0;
const pending = new Map();
const events = new Map();
const consoleErrors = [];

function send(method, params = {}) {
  return new Promise((resolvePromise, reject) => {
    const id = ++seq;
    pending.set(id, { resolve: resolvePromise, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

function once(name, timeout = 5000) {
  return new Promise((resolvePromise) => {
    const timer = setTimeout(() => {
      const list = events.get(name) || [];
      events.set(name, list.filter((fn) => fn !== handler));
      resolvePromise(null);
    }, timeout);
    const handler = (payload) => {
      clearTimeout(timer);
      const list = events.get(name) || [];
      events.set(name, list.filter((fn) => fn !== handler));
      resolvePromise(payload);
    };
    events.set(name, [...(events.get(name) || []), handler]);
  });
}

async function connect() {
  for (let i = 0; i < 80; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      // Edge is still starting.
    }
    await delay(150);
  }
  throw new Error('Edge CDP did not start');
}

async function evaluate(expression, awaitPromise = true) {
  const result = await send('Runtime.evaluate', {
    expression,
    awaitPromise,
    returnByValue: true,
    userGesture: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  }
  return result.result?.value;
}

async function nav(url) {
  const loaded = once('Page.loadEventFired', 8000);
  await send('Page.navigate', { url });
  await loaded;
  await delay(450);
}

let base = { width: 1440, height: 1100 };

async function viewport(width, height) {
  base = { width, height };
  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width <= 760,
    screenWidth: width,
    screenHeight: height,
  });
  await delay(200);
}

async function reload() {
  const loaded = once('Page.loadEventFired', 8000);
  await send('Page.reload', { ignoreCache: true });
  await loaded;
  await delay(450);
}

async function waitFor(expression, timeout = 45000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try {
      if (await evaluate(expression)) return true;
    } catch {
      // Page may be mid-render.
    }
    await delay(300);
  }
  return false;
}

async function shot(name, fullPage = false) {
  await viewport(base.width, base.height);
  let width = base.width;
  let height = base.height;
  if (fullPage) {
    const metrics = await send('Page.getLayoutMetrics');
    const size = metrics.cssContentSize || metrics.contentSize;
    width = Math.max(base.width, Math.ceil(size.width));
    height = Math.min(4200, Math.ceil(size.height));
    await send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: width <= 760,
      screenWidth: width,
      screenHeight: height,
    });
    await delay(300);
  }
  const { data } = await send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: fullPage,
    fromSurface: true,
  });
  writeFileSync(resolve(OUT, `${name}.png`), Buffer.from(data, 'base64'));
  console.log(`shot ${name} ${width}x${height}`);
  if (fullPage) await viewport(base.width, base.height);
}

function logErrors() {
  console.log('console-errors:', JSON.stringify(consoleErrors.filter((x) => x.type === 'error'), null, 2));
}

try {
  const wsUrl = await connect();
  ws = new WebSocket(wsUrl);
  await new Promise((resolvePromise, reject) => {
    ws.onopen = resolvePromise;
    ws.onerror = reject;
  });
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve: resolvePromise, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolvePromise(msg.result);
      return;
    }
    if (msg.method === 'Runtime.consoleAPICalled') {
      const type = msg.params.type;
      if (type === 'error' || type === 'warn') {
        consoleErrors.push({
          type,
          text: msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '),
        });
      }
    }
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      consoleErrors.push({ type: 'error', text: msg.params.entry.text });
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      consoleErrors.push({
        type: 'error',
        text: msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text,
      });
    }
    const list = events.get(msg.method);
    if (list) list.slice().forEach((fn) => fn(msg.params));
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Emulation.setEmitTouchEventsForMouse', { enabled: false });

  const scenario = process.argv[2] || 'all';

  if (scenario === 'all' || scenario === 'home') {
    await viewport(1440, 1000);
    await nav(`${BASE}/#/`);
    await evaluate('localStorage.clear()');
    await reload();
    await shot('01-home', true);
    console.log('home-demo-first:', await evaluate(`document.querySelector('.hero-actions button')?.dataset.action === 'sample'`));
    console.log('home-3d-motion:', await evaluate(`(() => {
      const art = document.querySelector('.pipe-recognition-art');
      const bottle = art?.querySelector('.pipe-bottle-float');
      const orbit = art?.querySelector('.pipe-orbit-ring');
      const rect = art?.getBoundingClientRect();
      return {
        aboveFold: !!rect && rect.top < innerHeight && rect.bottom > 0,
        bottleAnimation: bottle ? getComputedStyle(bottle).animationName : '',
        orbitAnimation: orbit ? getComputedStyle(orbit).animationName : '',
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    })()`));
    await evaluate(`document.querySelector('[data-action="text"]').click()`);
    await waitFor("!!document.querySelector('[data-text-brief]')", 10000);
    console.log('home-text-entry:', await evaluate(`({
      textVisible: !!document.querySelector('[data-text-brief]'),
      photoVisible: !!document.querySelector('[data-photo-input]'),
      textActive: document.querySelector('[data-mode="text"]')?.classList.contains('is-active'),
      focused: document.activeElement?.matches('[data-text-brief]'),
    })`));
    await shot('01b-text-entry', true);
    await nav(`${BASE}/#/`);
    await evaluate(`document.querySelector('[data-action="sample"]').click()`);
    await waitFor("!!document.querySelector('.dropzone.is-working')", 10000);
    await delay(200);
    await shot('02-sample-recognizing', true);
    await waitFor("!!document.querySelector('[data-material-canvas]')", 60000);
    await delay(400);
    console.log('sample-bottle:', await evaluate(`({
      hash: location.hash,
      photo: (() => { const img = document.querySelector('.photo-frame img'); return img ? img.naturalWidth > 0 : false; })(),
      canvas: !!document.querySelector('[data-material-canvas]'),
      badge: document.querySelector('.ai-badge')?.textContent.trim() || '',
      confirm: document.querySelector('[data-action="confirm-model"]')?.textContent.trim() || '',
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    })`));
    await shot('02-sample-bottle', true);

    const rebuildUi = await evaluate(`({
      buttonCount: document.querySelectorAll('[data-action="refine-model"]').length,
      oldInstruction: !!document.querySelector('[data-model-instruction]'),
      oldSuggest: !!document.querySelector('[data-action="suggest-attrs"]'),
    })`);
    console.log('material-rebuild-ui:', rebuildUi);
    await evaluate(`(() => {
      const input = document.querySelector('[data-attr-key="瓶盖"]') || document.querySelector('[data-model-attr]');
      if (!input) return false;
      input.value = '黑色双层瓶盖';
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    await delay(300);
    console.log('material-spec-stale:', await evaluate(`({
      previewCleared: !JSON.parse(localStorage.getItem('bzjt:v1:project')).material.bottle.preview,
      hint: document.querySelector('.model-rebuild')?.innerText || '',
    })`));
    await evaluate(`document.querySelector('[data-action="refine-model"]').click()`);
    const rebuildDone = await waitFor("!!document.querySelector('.model-rebuild-note') || !!document.querySelector('.model-controls .inline-error')", 120000);
    console.log('material-ai-rebuild:', await evaluate(`(() => {
      const project = JSON.parse(localStorage.getItem('bzjt:v1:project'));
      const preview = project.material.bottle.preview;
      return {
        done: !!document.querySelector('.model-rebuild-note'),
        error: document.querySelector('.model-controls .inline-error')?.textContent.trim() || '',
        parts: preview?.parts?.length || 0,
        model: preview?.model || '',
        capParts: (preview?.parts || []).filter((part) => /盖/.test(part.name)).map((part) => part.name),
        note: document.querySelector('.model-rebuild-note')?.textContent.trim() || '',
      };
    })()`));
    if (rebuildDone) {
      await shot('02c-model-rebuild', true);
      await evaluate(`(() => {
        const input = document.querySelector('[data-model-size="H"]');
        input.value = String(Number(input.value) + 10);
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      })()`);
      await delay(350);
      console.log('material-size-live:', await evaluate(`(() => {
        const project = JSON.parse(localStorage.getItem('bzjt:v1:project'));
        return {
          height: project.material.bottle.size.H,
          previewKept: !!project.material.bottle.preview?.parts?.length,
          button: document.querySelector('[data-action="refine-model"]')?.textContent.trim(),
        };
      })()`));
    }
    await viewport(390, 844);
    await reload();
    await waitFor("!!document.querySelector('[data-material-canvas]')", 20000);
    console.log('material-mobile:', await evaluate(`({
      overflow: document.documentElement.scrollWidth - innerWidth,
      rebuild: document.querySelector('[data-action="refine-model"]')?.textContent.trim(),
      buttonCount: document.querySelectorAll('[data-action="refine-model"]').length,
    })`));
    await shot('02d-model-rebuild-mobile', true);
  }

  if (scenario === 'all' || scenario === 'flow') {
    await viewport(1440, 1100);
    await nav(`${BASE}/#/`);
    await evaluate('localStorage.clear()');
    await reload();
    await evaluate(`document.querySelector('[data-action="sample-carton"]').click()`);
    await delay(500);
    await shot('02-materials', true);
    console.log('url-after-sample:', await evaluate('location.hash'));

    await evaluate(`document.querySelector('[data-action="sample-ideas"]').click()`);
    await delay(400);
    await waitFor("document.querySelectorAll('.ai-idea-card').length >= 2 || !!document.querySelector('.ai-ideas-error')", 50000);
    console.log('ai-ideas:', await evaluate(`({
      count: document.querySelectorAll('.ai-idea-card').length,
      error: document.querySelector('.ai-ideas-error')?.textContent.slice(0, 120) || '',
      titles: [...document.querySelectorAll('.ai-idea-card h3')].map((el) => el.textContent).slice(0, 4),
      cartonTemplateLink: !!document.querySelector('a[href="#/workshop?engine=carton"]'),
      addCartonPrompt: document.body.innerText.includes('把纸盒加回方案'),
    })`));
    await shot('03-ideas', true);

    await evaluate(`document.querySelector('[data-build-concept]').click()`);
    await waitFor("location.hash.startsWith('#/workshop?engine=concept') && !!document.querySelector('[data-concept-canvas]')", 70000);
    console.log('ai-concept:', await evaluate(`({
      hash: location.hash,
      title: document.querySelector('.ws-title h1')?.textContent,
      parts: document.querySelectorAll('.concept-part').length,
      canvas: document.querySelector('[data-concept-canvas]')?.width,
      mats: document.querySelectorAll('.concept-mats .mat-item').length,
      steps: document.querySelectorAll('.step-list .step-item').length,
      status: document.querySelector('.ws-status .status')?.textContent.trim(),
      makeDock: (() => { const el = document.querySelector('[data-make-dock]'); return !!el && getComputedStyle(el).display !== 'none'; })(),
      makeLabel: document.querySelector('.make-dock-action')?.textContent.replace(/\s+/g, ' ').trim() || '',
    })`));
    await shot('03b-concept', true);

    await nav(`${BASE}/#/workshop?engine=carton`);
    await delay(500);
    await waitFor("!!document.querySelector('[data-canvas-3d]')", 10000);
    console.log('3d-canvas:', await evaluate(`({
      canvas: !!document.querySelector('[data-canvas-3d]'),
      width: document.querySelector('[data-canvas-3d]')?.width,
      mode: document.querySelector('[data-view-mode="3d"]')?.getAttribute('aria-pressed'),
    })`));
    await waitFor("!!document.querySelector('.advice-card.is-ai') || !!document.querySelector('.advice-card.is-error')", 50000);
    console.log('ai-advice:', await evaluate(`({
      state: document.querySelector('.advice-card')?.dataset.aiAdvice,
      dims: [...document.querySelectorAll('.advice-dims')].map((el) => el.textContent),
      items: [...document.querySelectorAll('.advice-items span')].map((el) => el.textContent).slice(0, 6),
      note: document.querySelector('.advice-note')?.textContent || '',
    })`));
    await shot('04-workshop', true);
    console.log('workshop-url:', await evaluate('location.hash'));

    await nav(`${BASE}/#/make?engine=carton`);
    await waitFor("!!document.querySelector('.make-steps-panel [data-step-toggle]')", 10000);
    console.log('make-carton:', await evaluate(`({
      hash: location.hash,
      title: document.querySelector('.make-heading h1')?.textContent,
      steps: document.querySelectorAll('.make-steps-panel [data-step-toggle]').length,
      specs: [...document.querySelectorAll('.make-spec')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim()).slice(0, 4),
      mats: [...document.querySelectorAll('.mat-list .mat-main strong')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim()),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    })`));
    await evaluate(`document.querySelector('[data-action="make-ai-steps"]').click()`);
    await waitFor("!!document.querySelector('.make-steps-panel .step-ai-mark') || !!document.querySelector('.make-steps-panel .steps-ai.is-error')", 60000);
    console.log('make-ai-steps:', await evaluate(`({
      ai: !!document.querySelector('.make-steps-panel .step-ai-mark'),
      bar: document.querySelector('.make-steps-panel .steps-ai')?.textContent.slice(0, 180),
      first: document.querySelector('.make-steps-panel .step-title h4')?.textContent,
      facts: document.querySelector('.make-steps-panel .step-facts')?.textContent.slice(0, 120),
      checked: (() => {
        const box = document.querySelector('[data-step-toggle]');
        box?.click();
        return document.querySelectorAll('[data-step-toggle]:checked').length;
      })(),
    })`));
    await shot('04c-make-carton', true);
    await nav(`${BASE}/#/workshop?engine=carton`);
    await waitFor("!!document.querySelector('[data-canvas-3d]')", 10000);
    await delay(300);

    await evaluate(`document.querySelector('[data-view-mode="2d"]').click()`);
    await delay(350);
    console.log('2d-view:', await evaluate(`({
      canvas: !!document.querySelector('[data-canvas-3d]'),
      svg: !!document.querySelector('.preview-host .design-svg'),
    })`));
    await shot('04b-workshop-2d', true);
    await evaluate(`document.querySelector('[data-view-mode="3d"]').click()`);
    await delay(350);

    const before = await evaluate(`({
      cells: document.querySelector('[data-param="cells"]')?.value,
      revision: document.querySelector('.ws-meta')?.textContent,
      errors: document.querySelectorAll('.check-item.check-error').length,
      makeLink: document.querySelector('.make-dock-action')?.getAttribute('href') || '',
      makeDock: (() => { const el = document.querySelector('[data-make-dock]'); return !!el && getComputedStyle(el).display !== 'none'; })(),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    })`);
    console.log('before:', JSON.stringify(before));

    await evaluate(`(() => {
      const input = document.querySelector('[data-param="length"]');
      input.value = '240';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await delay(400);
    const after = await evaluate(`({
      revision: document.querySelector('.ws-meta')?.textContent,
      svgText: document.querySelector('.preview-host')?.textContent.slice(0, 200),
      change: document.querySelector('.change-strip')?.textContent,
      makeLink: document.querySelector('.make-dock-action')?.getAttribute('href') || '',
      adviceState: document.querySelector('.advice-card')?.dataset.aiAdvice,
      saved: localStorage.getItem('bzjt:v1:project') ? 'yes' : 'no',
    })`);
    console.log('after length:', JSON.stringify(after));
    await shot('05-workshop-changed', true);

    await evaluate(`document.querySelector('[data-action="regen-advice"]').click()`);
    await waitFor("!!document.querySelector('.advice-card.is-ai')", 50000);
    console.log('advice regen:', await evaluate(`({
      state: document.querySelector('.advice-card')?.dataset.aiAdvice,
      dims: [...document.querySelectorAll('.advice-dims')].map((el) => el.textContent),
    })`));

    await evaluate(`document.querySelector('[data-action="undo"]').click()`);
    await delay(350);
    console.log('after undo length:', await evaluate(`document.querySelector('[data-param="length"]')?.value`));

    await evaluate(`document.querySelector('[data-cells-step="1"]').click()`);
    await delay(350);
    console.log('after cells+:', await evaluate(`({
      cells: document.querySelector('[data-param="cells"]')?.value,
      svgTitle: document.querySelector('.preview-host title')?.textContent,
      steps: document.querySelectorAll('.ws-make .step-item, .right-content .step-item').length,
    })`));

    await evaluate(`(() => {
      const ta = document.querySelector('[data-composer] textarea');
      ta.value = '分成 4 格，第 2 格加宽 10mm，不要胶带';
      document.querySelector('[data-composer]').requestSubmit();
    })()`);
    await delay(500);
    await shot('06-workshop-proposal', true);
    console.log('proposal:', await evaluate(`({
      card: document.querySelector('.proposal-card')?.textContent.slice(0, 300),
      hasApply: !!document.querySelector('[data-action="apply-proposal"]'),
    })`));

    await evaluate(`document.querySelector('[data-action="apply-proposal"]')?.click()`);
    await delay(450);
    console.log('after apply:', await evaluate(`({
      cells: document.querySelector('[data-param="cells"]')?.value,
      revision: document.querySelector('.ws-meta')?.textContent,
      makeLink: document.querySelector('.make-dock-action')?.getAttribute('href') || '',
    })`));

    await evaluate(`document.querySelector('[data-creative]').click()`);
    await waitFor("!!document.querySelector('.proposal-card')", 60000);
    console.log('creative-proposal:', await evaluate(`({
      tag: document.querySelector('.proposal-tag')?.textContent,
      title: document.querySelector('.proposal-card h3')?.textContent,
      diff: document.querySelector('.proposal-card .diff-lines, .proposal-card [class*="diff"]')?.textContent.slice(0, 120),
      apply: !!document.querySelector('[data-action="apply-proposal"]'),
    })`));
    await shot('06b-workshop-creative', true);
    await evaluate(`document.querySelector('[data-action="discard-proposal"]').click()`);
    await delay(250);

    const invalid = await evaluate(`(() => {
      const input = document.querySelector('[data-param="length"]');
      const revBefore = document.querySelector('.ws-meta')?.textContent;
      input.value = '50';
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return new Promise((resolve) => setTimeout(() => resolve({
        error: document.querySelector('[data-error-for="length"]')?.textContent,
        hidden: document.querySelector('[data-error-for="length"]')?.hidden,
        revBefore,
        revAfter: document.querySelector('.ws-meta')?.textContent,
      }), 250));
    })()`);
    console.log('invalid length:', JSON.stringify(invalid));

    await evaluate(`document.querySelector('[data-action="snapshot"]').click()`);
    await delay(250);
    await evaluate(`document.querySelector('[data-snap-save]')?.click()`);
    await delay(300);
    console.log('snapshots:', await evaluate(`JSON.parse(localStorage.getItem('bzjt:v1:snapshots') || '[]').length`));

    await reload();
    console.log('after refresh:', await evaluate(`({
      length: document.querySelector('[data-param="length"]')?.value,
      cells: document.querySelector('[data-param="cells"]')?.value,
      revision: document.querySelector('.ws-meta')?.textContent,
    })`));
    await shot('07-workshop-refresh', true);

    // Walk through all right tabs.
    for (const tab of ['checks', 'params']) {
      await evaluate(`document.querySelector('[data-ws-tab="${tab}"]').click()`);
      await delay(250);
      await shot(`08-workshop-tab-${tab}`, true);
    }

    console.log('desktop overflow:', await evaluate(`document.documentElement.scrollWidth - window.innerWidth`));
    logErrors();
  }

  if (scenario === 'all' || scenario === 'view3d') {
    await viewport(1440, 1100);
    await nav(`${BASE}/#/`);
    await evaluate('localStorage.clear()');
    await reload();
    await evaluate(`document.querySelector('[data-action="sample-carton"]').click()`);
    await delay(400);
    await evaluate(`document.querySelector('[data-action="sample-ideas"]').click()`);
    await delay(400);
    await waitFor("!!document.querySelector('[data-open-workshop]')", 50000);
    await evaluate(`document.querySelector('[data-open-workshop]').click()`);
    await delay(500);
    await waitFor("!!document.querySelector('[data-canvas-3d]')", 10000);
    await delay(400);
    await shot('20-3d-default');
    const point = await evaluate(`(() => {
      const rect = document.querySelector('[data-canvas-3d]').getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    })()`);
    await send('Input.dispatchMouseEvent', {
      type: 'mousePressed', x: point.x, y: point.y, button: 'left', buttons: 1, clickCount: 1,
    });
    for (let i = 1; i <= 8; i += 1) {
      await send('Input.dispatchMouseEvent', {
        type: 'mouseMoved', x: point.x, y: point.y + i * 12, button: 'left', buttons: 1,
      });
      await delay(30);
    }
    await send('Input.dispatchMouseEvent', {
      type: 'mouseReleased', x: point.x, y: point.y + 96, button: 'left', buttons: 0, clickCount: 1,
    });
    await delay(400);
    await shot('21-3d-drag-down');

    await send('Input.dispatchMouseEvent', {
      type: 'mousePressed', x: point.x, y: point.y, button: 'left', buttons: 1, clickCount: 1,
    });
    for (let i = 1; i <= 30; i += 1) {
      await send('Input.dispatchMouseEvent', {
        type: 'mouseMoved', x: point.x, y: point.y - i * 15, button: 'left', buttons: 1,
      });
      await delay(16);
    }
    await send('Input.dispatchMouseEvent', {
      type: 'mouseReleased', x: point.x, y: point.y - 450, button: 'left', buttons: 0, clickCount: 1,
    });
    await delay(450);
    await shot('22-3d-look-up');

    const fsPoint = await evaluate(`(() => {
      const r = document.querySelector('[data-fs-toggle]').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    await send('Input.dispatchMouseEvent', {
      type: 'mousePressed', x: fsPoint.x, y: fsPoint.y, button: 'left', buttons: 1, clickCount: 1,
    });
    await send('Input.dispatchMouseEvent', {
      type: 'mouseReleased', x: fsPoint.x, y: fsPoint.y, button: 'left', buttons: 0, clickCount: 1,
    });
    await delay(700);
    console.log('3d fullscreen:', await evaluate(`(() => {
      const host = document.querySelector('.preview-host-3d');
      const button = document.querySelector('[data-fs-toggle]');
      const canvas = document.querySelector('[data-canvas-3d]');
      return {
        native: document.fullscreenElement === host,
        fallback: host.classList.contains('is-maxi'),
        pressed: button?.getAttribute('aria-pressed'),
        canvas: [canvas?.width, canvas?.height],
        viewport: [window.innerWidth, window.innerHeight],
      };
    })()`));
    await shot('23-3d-fullscreen');
    await evaluate(`(() => {
      const host = document.querySelector('.preview-host-3d');
      if (document.fullscreenElement === host) document.exitFullscreen?.();
      else if (host.classList.contains('is-maxi')) document.querySelector('[data-fs-toggle]')?.click();
    })()`);
    await delay(500);
    logErrors();
  }

  if (scenario === 'all' || scenario === 'concept') {
    await viewport(1440, 1100);
    await nav(`${BASE}/#/`);
    await evaluate('localStorage.clear()');
    await reload();

    const seedResponse = await fetch(`${BASE}/functions/v1/app/concept`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        idea: {
          title: '桌面笔筒',
          summary: '沿瓶身中段切开，修平切口，保留瓶底作为笔筒。',
          needs: ['砂纸'],
          confirmations: ['瓶身高度', '切口高度'],
          whyNot: '瓶身曲面需要先测量直径和高度。',
        },
        material: {
          type: 'bottle', condition: 'good', note: '透明饮料瓶，瓶身完好',
          tape: false, extraBoard: false, dimensions: '',
        },
      }),
    }).then((res) => res.json());
    if (!seedResponse.ok) throw new Error(`concept seed failed: ${JSON.stringify(seedResponse).slice(0, 200)}`);
    const seed = seedResponse.concept;
    const stored = JSON.stringify({
      concept: seed,
      origin: seed,
      revision: 1,
      versions: [],
      progress: {},
      savedAt: Date.now(),
    });
    await evaluate(`localStorage.setItem('bzjt:v1:concept', ${JSON.stringify(stored)})`);
    await nav(`${BASE}/#/concept`);
    await reload();
    await waitFor("!!document.querySelector('[data-concept-canvas]')", 12000);
    await delay(500);
    console.log('concept seed:', await evaluate(`({
      title: document.querySelector('.ws-title h1')?.textContent,
      parts: document.querySelectorAll('.concept-part').length,
      selected: document.querySelector('.concept-part.is-active strong')?.textContent,
      canvas: document.querySelector('[data-concept-canvas]')?.width,
      tabs: [...document.querySelectorAll('[data-concept-tab]')].map((el) => el.textContent.trim()),
      steps: document.querySelectorAll('.step-list .step-item').length,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    })`));
    await shot('30-concept-desktop', true);

    const canvasPoint = await evaluate(`(() => {
      const rect = document.querySelector('[data-concept-canvas]').getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    })()`);
    await send('Input.dispatchMouseEvent', {
      type: 'mousePressed', x: canvasPoint.x, y: canvasPoint.y, button: 'left', buttons: 1, clickCount: 1,
    });
    for (let i = 1; i <= 6; i += 1) {
      await send('Input.dispatchMouseEvent', {
        type: 'mouseMoved', x: canvasPoint.x + i * 10, y: canvasPoint.y + i * 6, button: 'left', buttons: 1,
      });
      await delay(25);
    }
    await send('Input.dispatchMouseEvent', {
      type: 'mouseReleased', x: canvasPoint.x + 60, y: canvasPoint.y + 36, button: 'left', buttons: 0, clickCount: 1,
    });
    await delay(350);
    await shot('31-concept-rotated');

    await evaluate(`document.querySelectorAll('.concept-part')[1]?.click()`);
    await delay(350);
    console.log('concept selected:', await evaluate(`({
      active: document.querySelector('.concept-part.is-active strong')?.textContent,
      editor: document.querySelector('[data-concept-name]')?.value,
      selectedInfo: document.querySelector('.part-info h3')?.textContent,
    })`));

    const beforeResize = await evaluate(`({
      length: document.querySelector('[data-concept-size="length"]')?.value,
      revision: document.querySelector('.ws-meta')?.textContent,
      stale: !!document.querySelector('.concept-stale'),
    })`);
    await evaluate(`(() => {
      const input = document.querySelector('[data-concept-size="length"]');
      input.value = String(Number(input.value) + 20);
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await delay(450);
    const afterResize = await evaluate(`({
      length: document.querySelector('[data-concept-size="length"]')?.value,
      revision: document.querySelector('.ws-meta')?.textContent,
      stale: !!document.querySelector('.concept-stale'),
      change: document.querySelector('.change-strip')?.textContent.slice(0, 100),
    })`);
    console.log('concept resize:', JSON.stringify({ beforeResize, afterResize }));
    await shot('32-concept-resized', true);

    await evaluate(`document.querySelector('[data-action="concept-undo"]').click()`);
    await delay(400);
    console.log('concept undo length:', await evaluate(`document.querySelector('[data-concept-size="length"]')?.value`));

    await evaluate(`document.querySelector('[data-concept-tab="parts"]')?.click()`);
    await delay(250);
    const readZRow = `(() => {
      const list = document.querySelectorAll('.concept-parts-panel .concept-axis-list')[0];
      return list?.querySelectorAll('.concept-axis-row')[2]?.textContent.replace(/\\s+/g, ' ').trim();
    })()`;
    const partBefore = await evaluate(readZRow);
    await evaluate(`document.querySelector('[data-concept-part-size="z:5"]')?.click()`);
    await delay(350);
    console.log('concept part nudge:', await evaluate(`({
      before: ${JSON.stringify(partBefore)},
      after: ${readZRow},
      summary: document.querySelector('.concept-editor-summary')?.textContent.trim(),
      stale: !!document.querySelector('.concept-stale'),
      change: document.querySelector('.change-strip')?.textContent.slice(0, 100),
    })`));
    await shot('33-concept-part-edited', true);

    await evaluate(`(() => {
      const ta = document.querySelector('[data-concept-composer] textarea');
      ta.value = '把最高的部件加高 10 mm，其他部件尽量不变';
      document.querySelector('[data-concept-composer]').requestSubmit();
    })()`);
    await waitFor("!!document.querySelector('.proposal-card') || !!document.querySelector('.assistant-card')", 70000);
    console.log('concept proposal:', await evaluate(`({
      proposal: !!document.querySelector('.proposal-card'),
      assistant: document.querySelector('.assistant-card')?.textContent.slice(0, 160) || '',
      tag: document.querySelector('.proposal-tag')?.textContent,
      diff: document.querySelector('.proposal-card .diff-lines')?.textContent.slice(0, 160) || '',
      apply: !!document.querySelector('[data-action="concept-apply-proposal"]'),
      lockedInput: document.querySelector('[data-concept-size="length"]')?.disabled,
    })`));
    await shot('34-concept-proposal', true);

    if (await evaluate("!!document.querySelector('[data-action=\"concept-apply-proposal\"]')")) {
      await evaluate(`document.querySelector('[data-action="concept-apply-proposal"]').click()`);
      await delay(600);
      console.log('concept applied:', await evaluate(`({
        proposal: !!document.querySelector('.proposal-card'),
        revision: document.querySelector('.ws-meta')?.textContent,
        title: document.querySelector('.ws-title h1')?.textContent,
      })`));
    }

    await evaluate(`document.querySelector('[data-action="concept-save-version"]')?.click()`);
    await delay(300);
    console.log('concept versions:', await evaluate(`JSON.parse(localStorage.getItem('bzjt:v1:concept') || '{}').versions?.length || 0`));

    await evaluate(`document.querySelector('[data-action="concept-versions"]')?.click()`);
    await delay(300);
    console.log('concept version dialog:', await evaluate(`({
      open: document.querySelector('#app-dialog')?.open,
      items: document.querySelectorAll('.snapshot-item').length,
    })`));
    await evaluate(`document.querySelector('#app-dialog [data-close]')?.click()`);
    await delay(250);

    await reload();
    await waitFor("!!document.querySelector('[data-concept-canvas]')", 10000);
    console.log('concept refresh:', await evaluate(`({
      title: document.querySelector('.ws-title h1')?.textContent,
      parts: document.querySelectorAll('.concept-part').length,
      revision: document.querySelector('.ws-meta')?.textContent,
      length: document.querySelector('[data-concept-size="length"]')?.value,
    })`));
    await shot('35-concept-refresh', true);

    await viewport(390, 844);
    await nav(`${BASE}/#/concept`);
    await waitFor("!!document.querySelector('[data-concept-canvas]')", 10000);
    await delay(400);
    console.log('concept mobile:', await evaluate(`({
      view: document.querySelector('.ws-shell')?.dataset.mobileView,
      canvas: !!document.querySelector('[data-concept-canvas]'),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      tabs: [...document.querySelectorAll('[data-concept-mobile]')].map((el) => el.textContent.trim()),
    })`));
    await shot('36-concept-mobile');
    await evaluate(`document.querySelector('[data-concept-mobile="make"]').click()`);
    await delay(700);
    console.log('concept mobile make:', await evaluate(`({
      hash: location.hash,
      steps: document.querySelectorAll('[data-concept-step]').length,
      title: document.querySelector('.make-heading h1')?.textContent || document.querySelector('.make-heading h2')?.textContent,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    })`));
    await shot('37-concept-mobile-make');
    await nav(`${BASE}/#/concept`);
    await waitFor("!!document.querySelector('[data-concept-canvas]')", 10000);
    await delay(300);
    console.log('concept mobile overflow:', await evaluate(`document.documentElement.scrollWidth - window.innerWidth`));
    logErrors();
  }

  if (scenario === 'all' || scenario === 'textmodel') {
    await viewport(1440, 1100);
    await nav(`${BASE}/#/materials`);
    await evaluate('localStorage.clear()');
    await reload();
    await evaluate(`document.querySelector('[data-mode="text"]').click()`);
    await delay(300);
    await evaluate(`(() => {
      const ta = document.querySelector('[data-text-brief]');
      ta.value = '喝完的 500 毫升饮料瓶，瓶身完整，瓶盖还在';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await evaluate(`document.querySelector('[data-action="parse-text"]').click()`);
    const modelReady = await waitFor("!!document.querySelector('[data-material-canvas]') || !!document.querySelector('.inline-error')", 90000);
    console.log('text-model-ready:', modelReady, await evaluate(`({
      hash: location.hash,
      canvas: !!document.querySelector('[data-material-canvas]'),
      canvasW: document.querySelector('[data-material-canvas]')?.width,
      label: document.querySelector('[data-model-field="label"]')?.value,
      sizes: [...document.querySelectorAll('[data-model-size]')].map((el) => el.value),
      badge: document.querySelector('.model-badge')?.textContent.trim(),
      caption: document.querySelector('.model-caption span')?.textContent,
      error: document.querySelector('.inline-error')?.textContent.slice(0, 120) || '',
    })`));
    await shot('50-text-model', true);

    await evaluate(`(() => {
      const label = document.querySelector('[data-model-field="label"]');
      label.value = '细口饮料瓶';
      label.dispatchEvent(new Event('change', { bubbles: true }));
      for (const [axis, value] of [['L', '72'], ['W', '72'], ['H', '250']]) {
        const input = document.querySelector('[data-model-size="' + axis + '"]');
        input.value = value;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }
    })()`);
    await delay(600);
    console.log('text-model-edited:', await evaluate(`({
      label: document.querySelector('[data-model-field="label"]')?.value,
      caption: document.querySelector('.model-caption span')?.textContent,
      canvasTitle: document.querySelector('[data-material-canvas]')?.getAttribute('aria-label'),
      confirmed: !!document.querySelector('.model-confirm .btn-soft'),
    })`));

    await evaluate(`(() => {
      const input = document.querySelector('[data-model-instruction]');
      input.value = '瓶身其实是细高的方形瓶，宽和厚约 70，高 300，没有明显压痕';
      document.querySelector('[data-action="refine-model"]').click();
    })()`);
    await waitFor("!document.querySelector('[data-action=\"refine-model\"]')?.disabled && !!document.querySelector('.model-refine-note, .inline-error')", 90000);
    console.log('text-model-refined:', await evaluate(`({
      label: document.querySelector('[data-model-field="label"]')?.value,
      sizes: [...document.querySelectorAll('[data-model-size]')].map((el) => el.value),
      note: document.querySelector('.model-refine-note')?.textContent.slice(0, 140) || '',
      error: document.querySelector('.inline-error')?.textContent.slice(0, 120) || '',
    })`));
    await shot('51-text-model-refined', true);

    await evaluate(`document.querySelector('[data-action="confirm-model"]').click()`);
    await waitFor("location.hash === '#/ideas'", 10000);
    console.log('text-model-confirmed:', await evaluate(`(() => {
      const saved = JSON.parse(localStorage.getItem('bzjt:v1:project') || '{}');
      return {
        hash: location.hash,
        confirmed: saved.modelConfirmed,
        mode: saved.mode,
        label: saved.material?.bottle?.label,
        size: saved.material?.bottle?.size,
        freeForm: !!document.querySelector('[data-free-brief]'),
      };
    })()`));

    await evaluate(`(() => {
      const ta = document.querySelector('[data-free-brief]');
      ta.value = '把这个饮料瓶改成能挂在墙上的牙刷杯，瓶身切开当杯体，瓶口保留当挂点';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await evaluate(`document.querySelector('[data-action="free-build"]').click()`);
    await waitFor("location.hash.startsWith('#/workshop?engine=concept') && !!document.querySelector('[data-concept-canvas]')", 120000);
    console.log('free-model-concept:', await evaluate(`({
      hash: location.hash,
      title: document.querySelector('.ws-title h1')?.textContent,
      parts: document.querySelectorAll('.concept-part').length,
      canvas: document.querySelector('[data-concept-canvas]')?.width,
      engine: document.querySelector('.ws-engine-tab.is-active')?.textContent.trim(),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    })`));
    await shot('52-free-concept', true);
    logErrors();
  }

  if (scenario === 'all' || scenario === 'photo') {
    await viewport(1440, 1100);
    await nav(`${BASE}/#/materials`);
    await evaluate('localStorage.clear()');
    await reload();
    await evaluate(`document.querySelector('[data-mode="photo"]').click()`);
    await delay(400);
    const doc = await send('DOM.getDocument', { depth: -1 });
    const inputNode = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#photo-input' });
    await send('DOM.setFileInputFiles', {
      files: [resolve(import.meta.dirname, 'fixtures/bottle.jpg')],
      nodeId: inputNode.nodeId,
    });
    await delay(500);
    const photoReady = await waitFor("!!document.querySelector('[data-material-canvas]') || !!document.querySelector('.inline-error')", 90000);
    console.log('photo-model-ready:', photoReady, await evaluate(`({
      hash: location.hash,
      canvas: !!document.querySelector('[data-material-canvas]'),
      label: document.querySelector('[data-model-field="label"]')?.value,
      category: document.querySelector('[data-field="category"]')?.value,
      sizes: [...document.querySelectorAll('[data-model-size]')].map((el) => el.value),
      attrs: [...document.querySelectorAll('[data-model-attr]')].map((el) => el.value),
      header: document.querySelector('.photo-fields .ai-badge')?.textContent.trim(),
      confirmed: !!document.querySelector('.model-confirm .btn-soft'),
      error: document.querySelector('.inline-error')?.textContent.slice(0, 120) || '',
      ratio: (() => {
        const values = [...document.querySelectorAll('[data-model-size]')].map((el) => Number(el.value));
        return values.length === 3 && values[0] && values[1] ? +(values[2] / Math.min(values[0], values[1])).toFixed(2) : 0;
      })(),
    })`));
    await shot('53-photo-model', true);
    const blocked = await evaluate(`(() => {
      const btn = document.querySelector('[data-action="to-ideas"]');
      return { disabled: btn?.disabled, help: document.querySelector('.goal-help')?.textContent.trim() };
    })()`);
    console.log('photo-gate:', blocked);
    await evaluate(`document.querySelector('[data-action="confirm-model"]').click()`);
    await waitFor("location.hash === '#/ideas'", 10000);
    console.log('photo-confirmed:', await evaluate(`(() => {
      const saved = JSON.parse(localStorage.getItem('bzjt:v1:project') || '{}');
      return { hash: location.hash, confirmed: saved.modelConfirmed, mode: saved.mode };
    })()`));
    await waitFor("!!document.querySelector('.ai-idea-card:not(.ai-skeleton)') || !!document.querySelector('.ai-ideas-error')", 60000);
    console.log('photo-ideas:', await evaluate(`({
      count: document.querySelectorAll('.ai-idea-card:not(.ai-skeleton)').length,
      chips: [...document.querySelectorAll('.summary .chip-row .chip, .ideas-summary .chip-row .chip')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim()),
      meta: document.querySelector('.summary-meta')?.textContent.trim() || '',
      cartonPrompt: document.body.innerText.includes('把纸盒加回方案') || document.body.innerText.includes('一个能真正改到底'),
      cartonTemplateLink: !!document.querySelector('a[href="#/workshop?engine=carton"]'),
    })`));
    await shot('54-photo-ideas', true);
    logErrors();
  }

  if (scenario === 'all' || scenario === 'gate') {
    await viewport(1440, 1000);
    await nav(`${BASE}/#/`);
    await evaluate('localStorage.clear()');
    await reload();
    await evaluate(`(() => {
      const raw = JSON.parse(localStorage.getItem('bzjt:v1:project') || 'null');
      return raw;
    })()`);
    await evaluate(`document.querySelector('[data-action="sample-carton"]').click()`);
    await delay(400);
    await evaluate(`(() => {
      const raw = JSON.parse(localStorage.getItem('bzjt:v1:project'));
      raw.mode = 'text';
      raw.modelConfirmed = false;
      raw.material.carton = { present: false, condition: 'unknown', confirmed: false, label: '旧纸盒', note: '', size: null };
      raw.material.bottle = { present: false, condition: 'good', confirmed: false, label: '空塑料瓶', note: '', size: null };
      raw.material.tube = { present: false, condition: 'good', confirmed: false, label: '纸筒', note: '', size: null };
      raw.material.other = { present: true, condition: 'good', confirmed: false, label: '旧木抽屉', note: '长 40 厘米，有点松动', size: { L: 400, W: 300, H: 120 } };
      raw.source = { origin: 'text', photo: null, ai: null, brief: '拆下来的旧木抽屉，长 40 厘米，有点松动' };
      localStorage.setItem('bzjt:v1:project', JSON.stringify(raw));
    })()`);
    await nav(`${BASE}/#/ideas`);
    await reload();
    await waitFor("!!document.querySelector('.empty-state h3')", 10000);
    console.log('ideas-gate:', await evaluate(`({
      hash: location.hash,
      title: document.querySelector('.empty-state h3')?.textContent,
      copy: document.querySelector('.empty-state p')?.textContent,
      cta: document.querySelector('.empty-state .btn-primary')?.getAttribute('href'),
      freeForm: !!document.querySelector('[data-free-brief]'),
      ideas: document.querySelectorAll('.ai-idea-card').length,
    })`));
    await shot('55-ideas-gate', true);
    await nav(`${BASE}/#/materials`);
    await reload();
    await waitFor("!!document.querySelector('[data-material-canvas]')", 12000);
    console.log('gate-materials:', await evaluate(`(() => {
      const saved = JSON.parse(localStorage.getItem('bzjt:v1:project') || '{}');
      return {
      canvas: !!document.querySelector('[data-material-canvas]'),
      mode: [...document.querySelectorAll('[data-mode]')].map((el) => el.textContent.trim() + (el.classList.contains('is-active') ? '*' : '')),
      panelTitle: document.querySelector('.material-panel h2')?.textContent,
      savedMode: saved.mode,
      savedConfirmed: saved.modelConfirmed,
      savedPresent: ['carton', 'bottle', 'tube', 'other'].filter((key) => saved.material?.[key]?.present),
      label: document.querySelector('[data-model-field="label"]')?.value,
      sizes: [...document.querySelectorAll('[data-model-size]')].map((el) => el.value),
      toIdeasDisabled: document.querySelector('[data-action="to-ideas"]')?.disabled,
      };
    })()`));
    await shot('56-gate-materials', true);
    logErrors();
  }

  if (scenario === 'all' || scenario === 'mobile') {
    await viewport(390, 844);
    await nav(`${BASE}/#/`);
    await evaluate('localStorage.clear()');
    await reload();
    await evaluate(`document.querySelector('[data-action="sample-carton"]').click()`);
    await delay(400);
    await evaluate(`document.querySelector('[data-action="sample-ideas"]').click()`);
    await delay(400);
    await waitFor("!!document.querySelector('[data-build-concept]')", 50000);
    await evaluate(`document.querySelector('[data-build-concept]').click()`);
    await waitFor("location.hash.startsWith('#/workshop?engine=concept') && !!document.querySelector('[data-concept-canvas]')", 70000);
    console.log('mobile concept:', await evaluate(`(() => {
      const shell = document.querySelector('.ws-shell');
      return {
        hash: location.hash,
        view: shell?.dataset.mobileView,
        canvas: !!document.querySelector('[data-concept-canvas]'),
        parts: document.querySelectorAll('.concept-part').length,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    })()`));
    await delay(300);
    await shot('09b-mobile-concept');
    console.log('mobile next:', await evaluate(`(() => {
      const next = document.querySelector('.ws-mobile-next');
      const host = document.querySelector('.preview-host');
      if (!next || !host) return null;
      next.scrollIntoView({ block: 'center', behavior: 'instant' });
      const nr = next.getBoundingClientRect();
      const hr = host.getBoundingClientRect();
      return {
        display: getComputedStyle(next).display,
        afterCanvas: nr.top >= hr.bottom - 1,
        inViewport: nr.top >= 0 && nr.bottom <= innerHeight,
        label: next.textContent.trim(),
      };
    })()`));
    await delay(200);
    await shot('09b2-mobile-concept-next');
    await evaluate(`document.querySelector('[data-concept-mobile="materials"]').click()`);
    await delay(300);
    await shot('09c-mobile-concept-materials');
    await evaluate(`document.querySelector('[data-concept-mobile="make"]').click()`);
    await delay(700);
    console.log('mobile make:', await evaluate(`({
      hash: location.hash,
      steps: document.querySelectorAll('[data-concept-step]').length,
      mats: document.querySelectorAll('.make-part-list li').length,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    })`));
    await shot('09d-mobile-concept-make');
    await nav(`${BASE}/#/workshop?engine=concept`);
    await waitFor("!!document.querySelector('[data-concept-canvas]')", 10000);
    await delay(300);
    await nav(`${BASE}/#/workshop?engine=carton`);
    await delay(500);
    await waitFor("!!document.querySelector('[data-canvas-3d]')", 10000);
    await delay(300);
    await shot('10-mobile-design');
    console.log('mobile 3d:', await evaluate(`({
      canvas: !!document.querySelector('[data-canvas-3d]'),
      mode: document.querySelector('[data-view-mode="3d"]')?.getAttribute('aria-pressed'),
    })`));
    await waitFor("!!document.querySelector('.advice-card.is-ai') || !!document.querySelector('.advice-card.is-error')", 50000);
    console.log('mobile advice:', await evaluate(`(() => {
      const card = document.querySelector('.advice-card');
      card?.scrollIntoView({ block: 'center' });
      return {
        state: card?.dataset.aiAdvice,
        width: card ? Math.round(card.getBoundingClientRect().width) : 0,
        viewport: window.innerWidth,
        items: document.querySelectorAll('.advice-items span').length,
      };
    })()`));
    await delay(300);
    await shot('10b-mobile-advice');
    await evaluate(`window.scrollTo(0, 0)`);
    console.log('mobile design overflow:', await evaluate(`({
      doc: document.documentElement.scrollWidth - window.innerWidth,
      body: document.body.scrollWidth - window.innerWidth,
    })`));
    await evaluate(`document.querySelector('[data-mobile-tab="materials"]').click()`);
    await delay(350);
    await shot('11-mobile-materials');
    await evaluate(`document.querySelector('[data-mobile-tab="make"]').click()`);
    await delay(700);
    console.log('mobile carton make:', await evaluate(`({
      hash: location.hash,
      steps: document.querySelectorAll('[data-step-toggle]').length,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    })`));
    await shot('12-mobile-make');
    await nav(`${BASE}/#/workshop?engine=carton`);
    await waitFor("!!document.querySelector('[data-canvas-3d]')", 10000);
    await delay(300);
    await nav(`${BASE}/#/`);
    await shot('13-mobile-home', true);
    console.log('mobile home 3d:', await evaluate(`(() => {
      const art = document.querySelector('.pipe-recognition-art');
      const bottle = art?.querySelector('.pipe-bottle-float');
      const rect = art?.getBoundingClientRect();
      return {
        rendered: !!art,
        bottleAnimation: bottle ? getComputedStyle(bottle).animationName : '',
        width: rect ? Math.round(rect.width) : 0,
        viewport: innerWidth,
      };
    })()`));
    await nav(`${BASE}/#/materials`);
    await shot('14-mobile-materials-page', true);
    console.log('mobile overflow after pages:', await evaluate(`document.documentElement.scrollWidth - window.innerWidth`));
    logErrors();
  }

  if (scenario === 'all' || scenario === 'tablet') {
    await viewport(768, 1024);
    await nav(`${BASE}/#/`);
    await evaluate('localStorage.clear()');
    await reload();
    await evaluate(`document.querySelector('[data-action="sample-carton"]').click()`);
    await delay(400);
    await nav(`${BASE}/#/workshop`);
    await waitFor("!!document.querySelector('[data-canvas-3d]')", 10000);
    await delay(300);
    console.log('tablet workshop overflow:', await evaluate(`document.documentElement.scrollWidth - window.innerWidth`));
    console.log('tablet 3d:', await evaluate(`({
      canvas: !!document.querySelector('[data-canvas-3d]'),
      mode: document.querySelector('[data-view-mode="3d"]')?.getAttribute('aria-pressed'),
    })`));
    await shot('15-tablet-workshop');

    const tabletConcept = await fetch(`${BASE}/functions/v1/app/concept`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        idea: {
          title: '桌面笔筒',
          summary: '沿瓶身中段切开，修平切口，保留瓶底作为笔筒。',
          needs: ['砂纸'],
          confirmations: ['瓶身高度', '切口高度'],
        },
        material: { type: 'bottle', condition: 'good', note: '透明饮料瓶，瓶身完好' },
      }),
    }).then((res) => res.json());
    if (tabletConcept.ok) {
      const tabletStored = JSON.stringify({
        concept: tabletConcept.concept,
        origin: tabletConcept.concept,
        revision: 1,
        versions: [],
        progress: {},
        savedAt: Date.now(),
      });
      await evaluate(`localStorage.setItem('bzjt:v1:concept', ${JSON.stringify(tabletStored)})`);
      await nav(`${BASE}/#/concept`);
      await reload();
      await waitFor("!!document.querySelector('[data-concept-canvas]')", 10000);
      await delay(300);
      console.log('tablet concept:', await evaluate(`({
        hash: location.hash,
        tabs: [...document.querySelectorAll('[data-concept-mobile]')].map((el) => el.textContent.trim()),
        canvas: !!document.querySelector('[data-concept-canvas]'),
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      })`));
      await shot('15b-tablet-concept');
    } else {
      console.log('tablet concept skipped:', tabletConcept.error);
    }

    await viewport(1024, 900);
    await nav(`${BASE}/#/concept`);
    await waitFor("!!document.querySelector('[data-concept-canvas]')", 10000);
    await delay(300);
    console.log('1024 concept overflow:', await evaluate(`({
      doc: document.documentElement.scrollWidth - window.innerWidth,
      canvas: !!document.querySelector('[data-concept-canvas]'),
    })`));
    await shot('15c-1024-concept');
    await nav(`${BASE}/#/`);
    console.log('1024 home overflow:', await evaluate(`document.documentElement.scrollWidth - window.innerWidth`));
    await shot('16-tablet-home', true);
    logErrors();
  }
if (scenario === 'all' || scenario === 'nav') {
    await viewport(1440, 1000);
    await nav(`${BASE}/#/`);
    await evaluate('localStorage.clear()');
    await reload();
    await evaluate(`document.querySelector('[data-idea="bottle-planter"]').click()`);
    await waitFor("location.hash === '#/ideas' && !!document.querySelector('.focused-idea')", 10000);
    console.log('focused-idea:', await evaluate(`({
      hash: location.hash,
      title: document.querySelector('.focused-idea h2')?.textContent,
      card: document.querySelector('.focused-idea .idea-card h3')?.textContent,
      button: document.querySelector('[data-build-static]')?.textContent.trim(),
      navCurrent: document.querySelector('.site-nav a[aria-current="page"]')?.textContent,
    })`));
    await shot('40-focused-idea', true);
    await evaluate(`document.querySelector('.focused-idea').scrollIntoView({ block: 'center' })`);
    await delay(300);
    await shot('40b-focused-view');

    await evaluate(`document.querySelector('[data-build-static]').click()`);
    await waitFor("location.hash.startsWith('#/workshop?engine=concept') && !!document.querySelector('[data-concept-canvas]')", 70000);
    console.log('static-concept:', await evaluate(`({
      hash: location.hash,
      title: document.querySelector('.ws-title h1')?.textContent,
      parts: document.querySelectorAll('.concept-part').length,
      canvas: document.querySelector('[data-concept-canvas]')?.width,
      nav: [...document.querySelectorAll('.site-nav a')].map((el) => el.textContent),
      navCurrent: document.querySelector('.site-nav a[aria-current="page"]')?.textContent,
      jump: document.querySelector('.ws-meta .ws-jump')?.textContent.trim() || '',
      jumpHref: document.querySelector('.ws-meta .ws-jump')?.getAttribute('href') || '',
    })`));
    await shot('41-static-concept', true);

    await reload();
    await waitFor("location.hash.startsWith('#/workshop?engine=concept') && !!document.querySelector('[data-concept-canvas]')", 10000);
    await nav(`${BASE}/#/`);
    console.log('home-resume:', await evaluate(`({
      label: document.querySelector('.resume-label')?.textContent,
      title: document.querySelector('.resume-copy strong')?.textContent,
      button: document.querySelector('[data-action="continue"]')?.textContent.trim(),
    })`));
    await shot('42-home-resume');

    await evaluate(`(() => {
      const raw = JSON.parse(localStorage.getItem('bzjt:v1:project'));
      raw.mode = 'photo';
      raw.source = { origin: 'photo', photo: null, ai: null };
      raw.material.carton = { present: false, condition: 'unknown', confirmed: false, label: '旧纸盒', note: '' };
      raw.material.bottle = { present: true, condition: 'good', confirmed: false, label: '空塑料瓶', note: '500 ml，瓶身完整' };
      localStorage.setItem('bzjt:v1:project', JSON.stringify(raw));
    })()`);
    await nav(`${BASE}/#/workshop?engine=carton`);
    await reload();
    await waitFor("!!document.querySelector('.empty-state h3')", 10000);
    console.log('bottle-workshop-guard:', await evaluate(`({
      title: document.querySelector('.empty-state h3')?.textContent,
      copy: document.querySelector('.empty-state p')?.textContent,
      buttons: [...document.querySelectorAll('.empty-state .btn')].map((el) => el.textContent.trim()),
      navCurrent: document.querySelector('.site-nav a[aria-current="page"]')?.textContent,
    })`));
    await shot('43-bottle-workshop');

    await nav(`${BASE}/#/ideas`);
    await waitFor("location.hash === '#/ideas'", 10000);
    console.log('bottle-ideas-head:', await evaluate(`({
      heading: document.querySelector('.ai-ideas-head h2')?.textContent,
      loading: !!document.querySelector('.ai-idea-grid[aria-busy]'),
    })`));
    await waitFor("!!document.querySelector('.ai-idea-card:not(.ai-skeleton)') || !!document.querySelector('.ai-ideas-error')", 70000);
    console.log('bottle-ideas:', await evaluate(`({
      count: document.querySelectorAll('.ai-idea-card:not(.ai-skeleton)').length,
      error: document.querySelector('.ai-ideas-error p')?.textContent || '',
      titles: [...document.querySelectorAll('.ai-idea-card h3')].map((el) => el.textContent).slice(0, 4),
      buildBtns: document.querySelectorAll('[data-build-concept]').length,
    })`));
    await shot('44-bottle-ideas');

    await nav(`${BASE}/#/workshop?engine=carton`);
    await waitFor("!!document.querySelector('.empty-state h3')", 10000);
    await evaluate(`document.querySelector('[data-action="add-carton"]').click()`);
    await delay(600);
    console.log('carton-added:', await evaluate(`({
      hash: location.hash,
      workbench: !!document.querySelector('.ws-shell'),
      blocked: document.querySelector('.ws-banner')?.textContent.slice(0, 80) || '',
      jump: document.querySelector('.ws-meta .ws-jump')?.textContent.trim() || '',
      jumpHref: document.querySelector('.ws-meta .ws-jump')?.getAttribute('href') || '',
    })`));
    logErrors();
  }
} catch (error) {
  console.error(error);
  logErrors();
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch {}
  if (process.platform === 'win32') {
    try { spawnSync('taskkill', ['/PID', String(edge.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
  } else {
    edge.kill();
  }
  await delay(400);
  await removeProfile();
}