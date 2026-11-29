import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4174';
const PORT = Number(process.env.CDP_PORT) || (9400 + (process.pid % 400));
const OUT = process.env.SHOT_DIR || resolve(import.meta.dirname, 'shots', 'ui-round1-after');
const PROFILE = join(tmpdir(), `bzjt-edge-${process.pid}`);
mkdirSync(OUT, { recursive: true });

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

const delay = (ms) => new Promise((item) => setTimeout(item, ms));
let ws;
let seq = 0;
const pending = new Map();
const events = new Map();
const errors = [];

function send(method, params = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    const id = ++seq;
    pending.set(id, { resolvePromise, rejectPromise });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

function once(name, timeout = 8000) {
  return new Promise((resolvePromise) => {
    const timer = setTimeout(() => resolvePromise(null), timeout);
    const handler = () => {
      clearTimeout(timer);
      events.set(name, (events.get(name) || []).filter((item) => item !== handler));
      resolvePromise(true);
    };
    events.set(name, [...(events.get(name) || []), handler]);
  });
}

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  }
  return result.result?.value;
}

async function connect() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const pages = await response.json();
      const page = pages.find((item) => item.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      // Edge is still starting.
    }
    await delay(150);
  }
  throw new Error('Edge CDP did not start');
}

async function navigate(url) {
  const current = await evaluate('location.href');
  const loaded = current.split('#')[0] === url.split('#')[0] ? null : once('Page.loadEventFired');
  await send('Page.navigate', { url });
  if (loaded) await loaded;
  await delay(700);
}

async function reload() {
  const loaded = once('Page.loadEventFired');
  await send('Page.reload', {});
  await loaded;
  await delay(700);
}

async function viewport(width, height) {
  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width <= 760,
    screenWidth: width,
    screenHeight: height,
  });
  await delay(350);
}

async function screenshot(name) {
  const { data } = await send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: false,
    fromSurface: true,
  });
  writeFileSync(resolve(OUT, `${name}.png`), Buffer.from(data, 'base64'));
}

const checks = {};

try {
  ws = new WebSocket(await connect());
  await new Promise((resolvePromise, rejectPromise) => {
    ws.onopen = resolvePromise;
    ws.onerror = rejectPromise;
  });
  ws.onmessage = (message) => {
    const event = JSON.parse(message.data);
    if (event.id && pending.has(event.id)) {
      const item = pending.get(event.id);
      pending.delete(event.id);
      if (event.error) item.rejectPromise(new Error(event.error.message));
      else item.resolvePromise(event.result);
      return;
    }
    if (event.method === 'Runtime.exceptionThrown') {
      errors.push(event.params.exceptionDetails.exception?.description || event.params.exceptionDetails.text);
    }
    if (event.method === 'Log.entryAdded' && event.params.entry.level === 'error') {
      errors.push(event.params.entry.text);
    }
    const handlers = events.get(event.method);
    if (handlers) handlers.slice().forEach((handler) => handler(event.params));
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');

  if (!process.env.MOTION_ONLY && !process.env.LIVE_EDIT_ONLY && !process.env.HOME_STUDIO_ONLY) {
  await viewport(1440, 1100);
  await navigate(`${BASE}/#/`);
  await evaluate('localStorage.clear()');
  await navigate(`${BASE}/#/`);
  checks['home-1440'] = await evaluate(`(() => {
    const rect = (selector) => document.querySelector(selector)?.getBoundingClientRect();
    const canvas = document.querySelector('[data-hero-canvas]');
    const painted = () => {
      if (!canvas || !canvas.width) return false;
      const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      for (let index = 3; index < data.length; index += 40) {
        if (data[index] > 0) return true;
      }
      return false;
    };
    let minFont = 999;
    document.querySelectorAll('body *').forEach((el) => {
      if (![...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim())) return;
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height) return;
      minFont = Math.min(minFont, parseFloat(getComputedStyle(el).fontSize));
    });
    const story = rect('.hero-story');
    const primary = rect('.hero-actions .btn-primary');
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      title: document.querySelector('.hero-copy h1')?.innerText.replace(/\\s+/g, ''),
      primaryAction: document.querySelector('.hero-actions .btn-primary')?.dataset.action,
      actionOrder: [...document.querySelectorAll('.hero-actions [data-action]')].slice(0, 2).map(el => el.dataset.action),
      demoVisible: (() => {
        const demo = document.querySelector('.hero-actions [data-action="sample"]');
        if (!demo) return false;
        const box = demo.getBoundingClientRect();
        return box.top < innerHeight && box.bottom > 0;
      })(),
      equalEmphasis: (() => {
        const photo = document.querySelector('.hero-actions [data-action="photo"]');
        const demo = document.querySelector('.hero-actions [data-action="sample"]');
        if (!photo || !demo) return false;
        const photoStyle = getComputedStyle(photo);
        const demoStyle = getComputedStyle(demo);
        const visualKeys = ['backgroundColor', 'color', 'borderColor', 'boxShadow', 'fontSize', 'fontWeight'];
        return visualKeys.every(key => photoStyle[key] === demoStyle[key])
          && Math.abs(photo.getBoundingClientRect().height - demo.getBoundingClientRect().height) < 1;
      })(),
      storyVisible: !!story && story.top < innerHeight && story.bottom > 0,
      primaryVisible: !!primary && primary.top < innerHeight && primary.bottom > 0,
      canvasVisible: !!canvas && canvas.getBoundingClientRect().top < innerHeight,
      canvasPainted: painted(),
      defaultStage: document.querySelector('.stage-switch button[aria-pressed="true"]')?.dataset.stage,
      fsBottomRight: (() => {
        const host = rect('.stage-canvas');
        const fs = rect('.stage-canvas .view3d-fs');
        if (!host || !fs) return false;
        return fs.right > host.right - 32 && fs.bottom > host.bottom - 32 && fs.right <= host.right && fs.bottom <= host.bottom;
      })(),
      fsClickable: (() => {
        const btn = document.querySelector('.stage-canvas .view3d-fs');
        if (!btn) return false;
        const box = btn.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return hit === btn || btn.contains(hit);
      })(),
      steps: [...document.querySelectorAll('.outcome-grid article')].length,
      legacyArt: document.querySelectorAll('.pipe-card, .hero-caps, .stage-steps, .ai-map-card').length,
      minFont: Math.round(minFont * 10) / 10,
      radii: [...new Set([...document.querySelectorAll('.panel, .btn, .tag, .stage-canvas')]
        .map((el) => getComputedStyle(el).borderRadius))].sort(),
    };
  })()`);
  await screenshot('home-1440');

  await evaluate(`document.querySelector('[data-stage="material"]').click()`);
  await delay(500);
  checks['home-1440-switch'] = await evaluate(`(() => {
    const canvas = document.querySelector('[data-hero-canvas]');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let ink = 0;
    for (let index = 3; index < data.length; index += 40) {
      if (data[index] > 0) ink += 1;
    }
    return {
      pressed: document.querySelector('[data-stage="result"]')?.getAttribute('aria-pressed'),
      materialPressed: document.querySelector('[data-stage="material"]')?.getAttribute('aria-pressed'),
      paintedAfter: ink > 100,
      overflow: document.documentElement.scrollWidth - innerWidth,
    };
  })()`);
  await screenshot('home-1440-material');

  await evaluate(`document.querySelector('.stage-canvas [data-fs-toggle]').click()`);
  await delay(500);
  checks['home-1440-fullscreen'] = await evaluate(`(() => {
    const host = document.querySelector('.stage-canvas');
    const box = host.getBoundingClientRect();
    return {
      pressed: host.querySelector('[data-fs-toggle]').getAttribute('aria-pressed'),
      native: !!document.fullscreenElement,
      fillsViewport: Math.round(box.width) >= innerWidth - 2 && Math.round(box.height) >= innerHeight - 2,
    };
  })()`);
  await screenshot('home-1440-fullscreen');
  await evaluate(`document.querySelector('.stage-canvas [data-fs-toggle]').click()`);
  await delay(400);

  await navigate(`${BASE}/#/materials`);
  checks['materials-1440'] = await evaluate(`(() => {
    const dropzone = document.querySelector('[data-dropzone]')?.getBoundingClientRect();
    const guide = document.querySelector('.upload-guide')?.getBoundingClientRect();
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      title: document.querySelector('.materials-page h1')?.innerText,
      activeMode: document.querySelector('.segmented.is-active')?.textContent.trim(),
      uploadVisible: !!dropzone && dropzone.top < innerHeight && dropzone.bottom > 0,
      guideVisible: !!guide && guide.top < innerHeight && guide.bottom > 0,
      journey: [...document.querySelectorAll('.materials-journey span')].map((item) => item.textContent.trim()),
      nextLabel: document.querySelector('[data-action="to-ideas"]')?.textContent.trim(),
      nextDisabled: document.querySelector('[data-action="to-ideas"]')?.disabled,
      modelNames: [...document.querySelectorAll('.ai-badge')].map((item) => item.textContent.trim()),
    };
  })()`);
  await screenshot('materials-1440');

  await viewport(390, 844);
  await navigate(`${BASE}/#/`);
  checks['home-390'] = await evaluate(`(() => {
    const buttons = [...document.querySelectorAll('.hero-actions .btn')];
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      titleWidth: document.querySelector('.hero-copy h1')?.getBoundingClientRect().width,
      primaryHeight: Math.round(buttons[0]?.getBoundingClientRect().height || 0),
      secondaryHeight: Math.round(buttons[1]?.getBoundingClientRect().height || 0),
      tertiaryHeight: Math.round(buttons[2]?.getBoundingClientRect().height || 0),
      storyVisible: document.querySelector('.hero-story')?.getBoundingClientRect().top < innerHeight,
      canvasVisible: document.querySelector('[data-hero-canvas]')?.getBoundingClientRect().top < innerHeight,
      switchHeight: Math.round(document.querySelector('.stage-switch button')?.getBoundingClientRect().height || 0),
    };
  })()`);
  await screenshot('home-390');

  await navigate(`${BASE}/#/materials`);
  checks['materials-390'] = await evaluate(`(() => {
    const controls = [...document.querySelectorAll('.segmented, .dropzone-action, .upload-foot .text-link, .sample-intro .btn')];
    const smallest = Math.min(...controls.map((item) => Math.round(item.getBoundingClientRect().height)));
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      activeMode: document.querySelector('.segmented.is-active')?.textContent.trim(),
      uploadVisible: document.querySelector('[data-dropzone]')?.getBoundingClientRect().top < innerHeight,
      guideVisible: document.querySelector('.upload-guide')?.getBoundingClientRect().top < innerHeight,
      smallestControlHeight: smallest,
      journeyVisible: document.querySelector('.materials-journey')?.getBoundingClientRect().top < innerHeight,
    };
  })()`);
  await screenshot('materials-390');
  // 其余页面用本机种子数据截图，确认 token 收敛没有改坏布局
  const seed = (type, withConcept) => `(async () => {
    const { createSampleProject } = await import('/src/model.js');
    const at = Date.now();
    localStorage.setItem('bzjt:v1:project', JSON.stringify(createSampleProject(at, '${type}')));
    localStorage.setItem('bzjt:v1:meta', JSON.stringify({ savedAt: at }));
    if (${withConcept}) {
      const { normalizeConcept } = await import('/src/concept-model.js');
      const concept = normalizeConcept({
        title: '自吸水花盆 + 桌面笔筒',
        summary: '把一只 225 mm 的旧饮料瓶拆成花盆和笔筒两件桌面器物。',
        parts: [
          { id: 'base', name: '储水底座', shape: 'cylinder', radius: 34, height: 12, at: [0, 0, 0], color: 'clear' },
          { id: 'neck', name: '倒置瓶口', shape: 'cylinder', radius: 21, height: 30, at: [0, 0, 12], color: 'clear' },
          { id: 'pot', name: '花盆瓶身', shape: 'cylinder', radius: 33, height: 58, at: [0, 0, 42], color: 'clear' },
          { id: 'soil', name: '基质', shape: 'cylinder', radius: 28, height: 8, at: [0, 0, 100], color: 'soil' },
          { id: 'plant', name: '绿植', shape: 'cylinder', radius: 18, height: 24, at: [0, 0, 108], color: 'green' },
          { id: 'pen', name: '笔筒', shape: 'cylinder', radius: 33, height: 70, at: [80, 0, 0], color: 'clear' },
          { id: 'pen-pencil', name: '铅笔', shape: 'cylinder', radius: 4, height: 30, at: [76, -6, 70], color: 'accent' },
        ],
        steps: [
          { title: '量出切割线', body: '在瓶身 112 mm 处画一圈切割线，留出 3 mm 余量。', check: '线是否绕瓶身一圈' },
          { title: '切开瓶身', body: '用美工刀沿线切开，切口交给砂纸打磨。', check: '切口不割手' },
          { title: '打磨切口', body: '240 目砂纸沿切口打磨 1 分钟，摸起来圆滑为止。', check: '指腹划过没有毛刺' },
          { title: '组装自吸水', body: '瓶口朝下插进储水底座，加水到瓶口刚好接触。', check: '倒置后不漏水' },
        ],
        materials: [{ name: '旧饮料瓶', qty: '1 只', spec: '约 66 × 66 × 225 mm' }],
        safety: ['切割时戴防割手套', '切口打磨后再使用'],
        checks: ['两件器物的切口都要平整'],
      }, { ideaTitle: '自吸水花盆', materialType: 'bottle' });
      localStorage.setItem('bzjt:v1:concept', JSON.stringify({ concept, revision: 1, versions: [], progress: {}, savedAt: at }));
    }
    return true;
  })()`;

  const measure = (marker) => `(() => {
    let minFont = 999;
    document.querySelectorAll('body *').forEach((el) => {
      if (![...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim())) return;
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height) return;
      minFont = Math.min(minFont, parseFloat(getComputedStyle(el).fontSize));
    });
    const fsHost = document.querySelector('.preview-host-3d, .model-canvas-wrap');
    const fsBtn = fsHost?.querySelector('[data-fs-toggle]');
    const fsBottomRight = fsHost && fsBtn ? (() => {
      const host = fsHost.getBoundingClientRect();
      const box = fsBtn.getBoundingClientRect();
      return box.right > host.right - 34 && box.bottom > host.bottom - 34
        && box.right <= host.right + 1 && box.bottom <= host.bottom + 1;
    })() : null;
    let fsClickable = null;
    let fsCoveredBy = null;
    if (fsBtn) {
      fsBtn.scrollIntoView({ block: 'center', behavior: 'instant' });
      const box = fsBtn.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      fsClickable = hit === fsBtn || fsBtn.contains(hit);
      if (!fsClickable && hit) {
        const classes = (hit.getAttribute && hit.getAttribute('class')) || '';
        fsCoveredBy = hit.tagName.toLowerCase() + '.' + classes.trim().split(/\\s+/).join('.');
      }
      window.scrollTo(0, 0);
    }
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      minFont: Math.round(minFont * 10) / 10,
      marker: !!document.querySelector('${marker}'),
      fsBottomRight,
      fsClickable,
      fsCoveredBy,
    };
  })()`;

  await viewport(1440, 1100);
  await navigate(`${BASE}/#/`);
  await evaluate(seed('bottle', true));
  await reload();
  for (const [route, name, marker] of [
    ['#/ideas', 'ideas-1440', '.ai-idea-card'],
    ['#/workshop?engine=concept', 'concept-1440', 'canvas'],
    ['#/make', 'make-1440', '.make-steps, .make-page, main'],
  ]) {
    await navigate(`${BASE}${route}`);
    const started = Date.now();
    let ready = false;
    while (!ready && Date.now() - started < 45000) {
      ready = await evaluate(`(() => !!document.querySelector(${JSON.stringify(marker)}))()`);
      if (!ready) await delay(500);
    }
    checks[name] = await evaluate(measure(marker));
    await screenshot(name);
  }

  await navigate(`${BASE}/#/materials`);
  await evaluate(`document.querySelector('[data-mode="sample"]')?.click()`);
  await delay(400);
  checks['materials-seed-1440'] = await evaluate(measure('.model-canvas-wrap'));
  await screenshot('materials-seed-1440');

  await navigate(`${BASE}/#/`);
  await evaluate(seed('carton', false));
  await reload();
  await navigate(`${BASE}/#/workshop?engine=carton`);
  checks['workshop-carton-1440'] = await evaluate(measure('canvas, svg'));
  await screenshot('workshop-carton-1440');

  // 旋转后增加一格，确认相机连续、真实参数更新，并能撤销。
  await evaluate(`(() => {
    const canvas = document.querySelector('[data-canvas-3d]');
    canvas.focus();
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    window.beforeCells = Number(document.querySelector('[data-param="cells"]').value);
  })()`);
  await delay(450);
  await evaluate(`document.querySelector('[data-cells-step="1"]').click()`);
  await delay(400);
  checks['structure-edit'] = await evaluate(`({
    cellsUpdated: Number(document.querySelector('[data-param="cells"]').value) === window.beforeCells + 1,
    painted: document.querySelector('[data-canvas-3d]').width > 0,
    dimension: document.querySelector('.view3d-dim').textContent,
  })`);
  await screenshot('workshop-carton-edited');
  await evaluate(`document.querySelector('[data-action="undo"]').click()`);
  await delay(350);
  checks['structure-edit'].undoRestored = await evaluate(`Number(document.querySelector('[data-param="cells"]').value) === window.beforeCells`);

  await viewport(390, 844);
  await navigate(`${BASE}/#/`);
  await evaluate(seed('bottle', true));
  await reload();
  await navigate(`${BASE}/#/workshop?engine=concept`);
  checks['concept-390'] = await evaluate(measure('canvas'));
  await screenshot('concept-390');
  }

  if (process.env.HOME_STUDIO_ONLY) {
    await viewport(1440, 900);
    await navigate(`${BASE}/#/`);
    await evaluate(`window.scrollTo({top:0,behavior:'instant'}); window.heroCanvas = document.querySelector('[data-hero-canvas]');`);
    await delay(900);
    checks['studio-intro'] = await evaluate(`(() => {
      const title=document.querySelector('.hero-copy h1');
      return {twoLines:title.getBoundingClientRect().height < 140, overflow:document.documentElement.scrollWidth-innerWidth, chapters:document.querySelectorAll('[data-story-scene]').length};
    })()`);
    await screenshot('studio-intro');
    for (const scene of ['material', 'structure', 'make']) {
      await evaluate(`(() => {
        const chapter=document.querySelector('[data-story-scene="${scene}"]');
        window.scrollTo({top:window.scrollY+chapter.getBoundingClientRect().top-innerHeight*.58+45,behavior:'instant'});
      })()`);
      await delay(1200);
      checks['studio-'+scene] = await evaluate(`(() => {
        const canvas=document.querySelector('[data-hero-canvas]');
        const box=canvas.getBoundingClientRect();
        return {scene:document.querySelector('[data-home-stage]').dataset.scene, sameCanvas:canvas===window.heroCanvas, inView:box.top>0 && box.bottom<innerHeight, overflow:document.documentElement.scrollWidth-innerWidth};
      })()`);
      await screenshot('studio-'+scene);
    }
    await evaluate(`window.scrollTo({top:0,behavior:'instant'})`);
    await delay(900);
    checks['studio-reverse'] = await evaluate(`({scene:document.querySelector('[data-home-stage]').dataset.scene,sameCanvas:window.heroCanvas===document.querySelector('[data-hero-canvas]')})`);
    await evaluate(`document.querySelector('[data-stage="structure"]').click()`);
    await delay(900);
    checks['studio-manual'] = await evaluate(`({selected:document.querySelector('[data-stage="structure"]').getAttribute('aria-pressed')==='true',sameCanvas:window.heroCanvas===document.querySelector('[data-hero-canvas]')})`);
    await screenshot('studio-manual');
    await evaluate(`document.querySelector('[data-stage="result"]').click()`);
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await delay(100);
    await evaluate(`document.querySelector('[data-story-scene="structure"]').scrollIntoView({behavior:'instant'})`);
    await delay(250);
    checks['studio-reduced'] = await evaluate(`({noAutoScene:document.querySelector('[data-home-stage]').dataset.scene==='result'})`);
    await send('Emulation.setEmulatedMedia',{features:[]});
    await viewport(390,844);
    await evaluate(`window.scrollTo({top:0,behavior:'instant'})`);
    await delay(800);
    checks['studio-mobile'] = await evaluate(`({overflow:document.documentElement.scrollWidth-innerWidth,primaryVisible:document.querySelector('[data-action="photo"]').getBoundingClientRect().bottom<innerHeight,minTouch:Math.min(...[...document.querySelectorAll('[data-stage]')].map(el=>el.getBoundingClientRect().height))})`);
    await screenshot('studio-mobile');
    await evaluate(`(() => {const chapter=document.querySelector('[data-story-scene="structure"]');window.scrollTo({top:window.scrollY+chapter.getBoundingClientRect().top-innerHeight*.78+30,behavior:'instant'});})()`);
    await delay(1000);
    await screenshot('studio-mobile-scroll');
    checks['polish-home'] = await evaluate(`({
      compact:document.querySelector('.stage-canvas').getBoundingClientRect().height<250,
      readingSpace:innerHeight-document.querySelector('.hero-visual').getBoundingClientRect().bottom>250,
      outcomes:document.querySelectorAll('.outcome-grid article').length===3,
      technicalCollapsed:!document.querySelector('.home-method').open,
      heroSimplified:!document.querySelector('.hero-meta'),
      noRepeatedIntro:!document.querySelector('.home-ai,.home-flow'),
      chapterLinked:document.querySelector('[data-story-scene][aria-current="step"]')?.dataset.storyScene===document.querySelector('[data-home-stage]').dataset.scene,
    })`);
    await evaluate(`document.querySelector('.home-outcomes').scrollIntoView({behavior:'instant'})`);
    await delay(500);
    await screenshot('outcomes-mobile');
    await viewport(1440,900);
    await evaluate(`document.querySelector('.home-outcomes').scrollIntoView({behavior:'instant'})`);
    await delay(500);
    await screenshot('outcomes-desktop');
  }

  if (process.env.POLISH_ONLY) {
    await viewport(1440,900);
    await navigate(`${BASE}/#/materials`);
    await evaluate(`(() => {
      window.originalFetch=window.fetch;
      window.materialAttempts=[];
      window.fetch=(url,options)=> {
        if(String(url).endsWith('/material-text')) {
          window.materialAttempts.push(JSON.parse(options.body).text);
          return new Promise((_resolve,reject)=>{window.rejectMaterial=()=>reject(new Error('offline'));});
        }
        return window.originalFetch(url,options);
      };
      document.querySelector('[data-mode="text"]').click();
      const input=document.querySelector('[data-text-brief]');
      input.value='一个空饮料瓶，直径66毫米，高225毫米，还有瓶盖';
      input.dispatchEvent(new Event('input',{bubbles:true}));
      document.querySelector('[data-action="parse-text"]').click();
    })()`);
    await delay(100);
    checks['request-wait'] = await evaluate(`({
      contextPreserved:document.querySelector('.request-context').textContent.includes(window.materialAttempts[0]),
      clockVisible:!!document.querySelector('[data-request-started]'),
      noFakePercent:!document.querySelector('[role="progressbar"]'),
    })`);
    await evaluate(`document.querySelector('[data-request-started]').dataset.requestStarted=String(Date.now()-25000)`);
    await delay(1100);
    checks['request-wait'].slowHint = await evaluate(`!document.querySelector('[data-request-patience]').hidden`);
    await screenshot('request-wait');
    await evaluate(`window.rejectMaterial()`);
    await delay(200);
    checks['request-retry'] = await evaluate(`({
      retained:document.querySelector('[data-text-brief]').value===window.materialAttempts[0],
      errorVisible:!!document.querySelector('.request-error'),
    })`);
    await screenshot('request-error');
    await evaluate(`(() => {
      window.materialResponse={ok:true,model:'test',result:{category:'bottle',label:'空饮料瓶',condition:'good',size:{L:66,W:66,H:225},note:'按描述建立近似尺寸',sizeSource:'stated',attrs:[]}};
      window.fetch=(url,options)=>{
        if(String(url).endsWith('/material-text')) {
          window.materialAttempts.push(JSON.parse(options.body).text);
          return Promise.resolve(new Response(JSON.stringify(window.materialResponse),{status:200}));
        }
        return window.originalFetch(url,options);
      };
      document.querySelector('[data-action="parse-text"]').click();
    })()`);
    await delay(800);
    checks['request-retry'].sameInput = await evaluate(`window.materialAttempts[0]===window.materialAttempts[1]`);
    checks['request-retry'].modelReady = await evaluate(`!!document.querySelector('[data-material-canvas]')`);
    await evaluate(`(() => {
      window.priorProject=localStorage.getItem('bzjt:v1:project');
      window.fetch=(url,options)=>String(url).endsWith('/material-text')?new Promise(resolve=>{window.resolveLateMaterial=()=>resolve(new Response(JSON.stringify(window.materialResponse),{status:200}));}):window.originalFetch(url,options);
      document.querySelector('[data-action="retext"]').click();
      const input=document.querySelector('[data-text-brief]');
      input.value='另一个新的空塑料瓶，高300毫米';input.dispatchEvent(new Event('input',{bubbles:true}));
      document.querySelector('[data-action="parse-text"]').click();
      document.querySelector('[data-mode="photo"]').click();
      window.resolveLateMaterial();
    })()`);
    await delay(300);
    checks['request-stale'] = await evaluate(`({projectKept:localStorage.getItem('bzjt:v1:project')===window.priorProject,modeKept:!!document.querySelector('[data-dropzone]')})`);
    await evaluate(`window.fetch=window.originalFetch`);
  }

  if (process.env.LIVE_EDIT_ONLY) {
    await viewport(1440, 1100);
    await navigate(`${BASE}/#/`);
    await evaluate(`(async () => {
      const { createSampleProject } = await import('/src/model.js');
      localStorage.clear();
      localStorage.setItem('bzjt:v1:project', JSON.stringify(createSampleProject(Date.now(), 'carton')));
    })()`);
    await reload();
    await navigate(`${BASE}/#/workshop?engine=carton`);
    checks['live-carton'] = await evaluate(`(async () => {
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      const canvas = document.querySelector('[data-canvas-3d]');
      const main = document.querySelector('main');
      const header = document.querySelector('.site-header');
      const input = document.querySelector('[data-param="length"]');
      const hash = () => { const data = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data; let n=0; for(let i=0;i<data.length;i+=64) n=(n+data[i]+data[i+3])>>>0; return n; };
      input.focus();
      input.value = '260';
      const frames = [hash()];
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await wait(180);
      const preserved = canvas === document.querySelector('[data-canvas-3d]') && main === document.querySelector('main') && header === document.querySelector('.site-header') && input === document.querySelector('[data-param="length"]');
      const focusKept = document.activeElement === input;
      const feedbackVisible = !!document.querySelector('.scene-change');
      await wait(80); frames.push(hash());
      await wait(500); frames.push(hash());
      const saved = JSON.parse(localStorage.getItem('bzjt:v1:project')).params.length === 260;
      for(let i=0;i<3;i++) { document.querySelector('[data-cells-step="1"]').click(); await wait(70); }
      const singleHandlers = document.querySelector('[data-param="cells"]').value === '6';
      document.querySelector('[data-action="undo"]').click();
      const undoOnce = document.querySelector('[data-param="cells"]').value === '5';
      await wait(500);
      return { preserved, focusKept, feedbackVisible, saved, animated: new Set(frames).size === 3, singleHandlers, undoOnce, overflow: document.documentElement.scrollWidth - innerWidth };
    })()`);
    await screenshot('live-carton');

    await navigate(`${BASE}/#/`);
    await evaluate(`(async () => {
      const { normalizeConcept } = await import('/src/concept-model.js');
      const concept = normalizeConcept({title:'桌面收纳',summary:'测试结构编辑',parts:[
        {id:'base',name:'底板',shape:'box',size:[160,100,4],at:[0,0,0],color:'board'},
        {id:'pot',name:'笔筒',shape:'cylinder',radius:25,height:75,at:[-30,0,4],color:'green'},
        {id:'tray',name:'浅格',shape:'box',size:[40,80,12],at:[40,0,4],color:'kraft'}
      ],steps:[
        {title:'确认部件',body:'核对材料和尺寸，按下料尺寸准备各个部件。',check:'尺寸一致'},
        {title:'组合部件',body:'将笔筒和浅格放在底板上，检查相邻部件的位置。',check:'位置正确'},
        {title:'检查稳定',body:'轻轻晃动整个结构，确认部件连接稳定。',check:'结构稳定'}
      ],materials:[{name:'纸板',qty:'1 片',spec:'160 × 100 mm'}],safety:[]});
      localStorage.setItem('bzjt:v1:concept', JSON.stringify({concept, revision:1, versions:[], progress:{}, savedAt:Date.now()}));
    })()`);
    await reload();
    await navigate(`${BASE}/#/workshop?engine=concept`);
    checks['live-concept'] = await evaluate(`(async () => {
      const canvas = document.querySelector('[data-concept-canvas]');
      const main = document.querySelector('main');
      const input = document.querySelector('[data-concept-size="length"]');
      input.focus(); input.value = '200'; input.dispatchEvent(new Event('input', {bubbles:true}));
      await new Promise(resolve => setTimeout(resolve, 180));
      const preserved = canvas === document.querySelector('[data-concept-canvas]') && main === document.querySelector('main') && input === document.querySelector('[data-concept-size="length"]');
      const focusKept = document.activeElement === input;
      await new Promise(resolve => setTimeout(resolve, 500));
      const {conceptBounds} = await import('/src/concept-model.js');
      const saved = conceptBounds(JSON.parse(localStorage.getItem('bzjt:v1:concept')).concept).L === 200;
      document.querySelector('[data-action="concept-undo"]').click();
      const undoRestored = conceptBounds(JSON.parse(localStorage.getItem('bzjt:v1:concept')).concept).L === 160;
      return {preserved, focusKept, saved, undoRestored, overflow:document.documentElement.scrollWidth-innerWidth};
    })()`);
    await screenshot('live-concept');
    await viewport(390, 844);
    await delay(300);
    checks['live-mobile'] = await evaluate(`({overflow:document.documentElement.scrollWidth-innerWidth, canvas:!!document.querySelector('[data-concept-canvas]')})`);
    await screenshot('live-mobile');
    await navigate(`${BASE}/#/`);
    await evaluate(`(async () => {
      const {createSampleProject} = await import('/src/model.js');
      localStorage.setItem('bzjt:v1:project', JSON.stringify(createSampleProject(Date.now(), 'bottle')));
    })()`);
    await reload();
    await navigate(`${BASE}/#/materials`);
    await evaluate(`document.querySelector('[data-mode="sample"]').click()`);
    await delay(700);
    checks['live-material'] = await evaluate(`(async () => {
      const canvas = document.querySelector('[data-material-canvas]');
      const input = document.querySelector('[data-model-size="H"]');
      input.focus(); input.value = '280'; input.dispatchEvent(new Event('input', {bubbles:true}));
      await new Promise(resolve => setTimeout(resolve, 600));
      const saved = JSON.parse(localStorage.getItem('bzjt:v1:project')).material.bottle.size.H === 280;
      return {preserved:canvas === document.querySelector('[data-material-canvas]'), focusKept:document.activeElement === input, saved, overflow:document.documentElement.scrollWidth-innerWidth};
    })()`);
    await screenshot('live-material');

    await navigate(`${BASE}/#/`);
    await evaluate(`(async () => {
      const {createSampleProject} = await import('/src/model.js');
      localStorage.setItem('bzjt:v1:project', JSON.stringify(createSampleProject(Date.now(), 'carton')));
    })()`);
    await reload();
    await navigate(`${BASE}/#/make?engine=carton`);
    checks['step-motion'] = await evaluate(`(async () => {
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      const main = document.querySelector('main');
      const input = document.querySelector('[data-step-toggle]:not(:disabled)');
      input.closest('.step-item').scrollIntoView({block:'center',behavior:'instant'});
      await wait(100);
      const scroll = window.scrollY;
      input.click();
      await wait(40);
      const preserved = input === document.querySelector('[data-step-toggle]:not(:disabled)') && main === document.querySelector('main');
      const scrollKept = Math.abs(window.scrollY-scroll) < 3;
      const progressMoved = Number(document.querySelector('[role="progressbar"]').getAttribute('aria-valuenow')) > 0;
      const barAnimated = document.querySelector('.progress-bar span').getAnimations().length > 0;
      document.querySelectorAll('[data-step-toggle]:not(:checked):not(:disabled)').forEach(item=>item.click());
      await wait(500);
      const complete = !!document.querySelector('.completion-note:not([hidden])') && document.querySelector('[role="progressbar"]').getAttribute('aria-valuenow') === '100';
      input.click();
      const reversible = !!document.querySelector('.completion-note[hidden]');
      const button = document.querySelector('[data-action="make-ai-steps"]');
      button.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0}));
      const pressAnimated = button.getAnimations().length > 0;
      return {preserved, scrollKept, progressMoved, barAnimated, complete, reversible, pressAnimated};
    })()`);
    await screenshot('make-progress-motion');
    await navigate(`${BASE}/#/workshop?engine=carton`);
    checks['accordion-motion'] = await evaluate(`(async () => {
      const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
      document.querySelector('[data-ws-tab="checks"]').click();
      const details = [...document.querySelectorAll('.check-details')].at(-1);
      const summary = details.querySelector('summary');
      summary.click();
      const animated = details.getAnimations().length > 0;
      await wait(300);
      const expanded = details.open;
      summary.click(); await wait(300);
      const collapsed = !details.open;
      summary.click(); await wait(35); summary.click(); await wait(35); summary.click(); await wait(300);
      return {animated, expanded, collapsed, interruptible:details.open && details.style.overflow !== 'hidden'};
    })()`);
    await send('Emulation.setEmulatedMedia', {features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await delay(100);
    checks['reduced-motion'] = await evaluate(`(() => {
      const button=document.querySelector('[data-action="snapshot"]');
      button.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0}));
      const noPress = button.getAnimations().length === 0;
      const details = [...document.querySelectorAll('.check-details')].at(-1);
      details.querySelector('summary').click();
      return {noPress, noDisclosure:details.getAnimations().length === 0};
    })()`);
    await send('Emulation.setEmulatedMedia', {features:[]});
  }

  await navigate(`${BASE}/#/`);
  checks['camera-continuity'] = await evaluate(`(async () => {
    const { render3DPreview } = await import('/src/design-3d.js');
    const { createSampleProject } = await import('/src/model.js');
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:320px;height:240px;position:fixed;top:0;left:0';
    document.body.append(canvas);
    const view = { yaw: .8, pitch: .7, zoom: 1.2 };
    const project = createSampleProject(Date.now(), 'carton');
    let controller = render3DPreview(canvas, project, { view });
    await new Promise(resolve => setTimeout(resolve, 650));
    controller.destroy();
    project.params.cells += 1;
    controller = render3DPreview(canvas, project, { view });
    await new Promise(resolve => setTimeout(resolve, 350));
    const result = { preserved: view.yaw === .8 && view.pitch === .7 && view.zoom === 1.2, meshStored: view.mesh.faces.length > 0 };
    controller.destroy();
    canvas.remove();
    return result;
  })()`);

  await viewport(390, 844);
  await navigate(`${BASE}/#/`);
  await screenshot('home-390-final');
  await viewport(1440, 1100);
  await screenshot('home-1440-final');

  checks.consoleErrors = errors;
} finally {
  ws?.close?.();
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(edge.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    edge.kill();
  }
  await delay(400);
  rmSync(PROFILE, { recursive: true, force: true });
}

console.log(JSON.stringify(checks, null, 2));
const failures = [];
for (const [name, value] of Object.entries(checks)) {
  if (name === 'consoleErrors') continue;
  if (value.overflow > 0) failures.push(`${name} horizontal overflow ${value.overflow}px`);
  if (value.minFont !== undefined && value.minFont < 12) failures.push(`${name} text renders at ${value.minFont}px`);
}
if (!process.env.MOTION_ONLY && !process.env.LIVE_EDIT_ONLY && !process.env.HOME_STUDIO_ONLY) {
if (checks['home-1440']?.primaryAction !== 'photo') failures.push('home primary action changed');
if (checks['home-1440']?.actionOrder?.join(',') !== 'photo,sample') failures.push('home upload and demo action order changed');
if (!checks['home-1440']?.demoVisible) failures.push('home demo action is not visible');
if (!checks['home-1440']?.equalEmphasis) failures.push('home upload and demo actions do not have equal emphasis');
if (!checks['home-1440']?.storyVisible) failures.push('home transformation story is not visible');
if (!checks['home-1440']?.canvasVisible || !checks['home-1440']?.canvasPainted) {
  failures.push('hero 3D canvas is not visible or not painted');
}
if (checks['home-1440']?.steps !== 3) failures.push('three project deliverables are missing');
if (!/3D/.test(checks['home-1440']?.title || '')) failures.push('hero headline does not mention 3D');
if (checks['home-1440']?.legacyArt) failures.push('legacy hero illustration cards still rendered');
if (checks['home-1440']?.minFont < 12) failures.push(`text renders at ${checks['home-1440']?.minFont}px`);
if (checks['home-1440']?.defaultStage !== 'result') failures.push('hero stage does not open on the finished product');
if (checks['home-1440']?.fsBottomRight !== true || checks['home-1440']?.fsClickable !== true) {
  failures.push('hero 3D fullscreen button is not at the clickable bottom-right corner');
}
if (checks['home-1440-switch']?.pressed !== 'false' || checks['home-1440-switch']?.materialPressed !== 'true') {
  failures.push('hero stage switch does not update its pressed state');
}
if (!checks['home-1440-switch']?.paintedAfter) failures.push('hero 3D canvas blank after switching to the source bottle');
if (checks['home-1440-fullscreen']?.pressed !== 'true' || !checks['home-1440-fullscreen']?.fillsViewport) {
  failures.push('hero 3D fullscreen does not fill the viewport');
}
if (checks['concept-1440']?.fsBottomRight !== true) failures.push('workshop 3D fullscreen button is not at the bottom-right of the canvas');
if (checks['concept-1440']?.fsClickable !== true) failures.push('workshop 3D fullscreen button is covered by another element');
if (checks['workshop-carton-1440']?.fsClickable !== true) failures.push('carton workshop 3D fullscreen button is covered by another element');
if (checks['materials-seed-1440']?.fsBottomRight !== true || checks['materials-seed-1440']?.fsClickable !== true) {
  failures.push('materials 3D fullscreen button is not at the clickable bottom-right corner');
}
if (checks['materials-1440']?.activeMode !== '照片') failures.push('materials default is not photo');
if (!checks['materials-1440']?.uploadVisible) failures.push('materials upload entry is not visible');
if (!checks['materials-1440']?.guideVisible) failures.push('materials model guide is not visible');
if (checks['materials-390']?.smallestControlHeight < 40) failures.push('mobile control is shorter than 40px');
if (checks['home-390']?.switchHeight < 40) failures.push('hero stage switch is shorter than 40px on mobile');
if (checks['home-390']?.primaryHeight !== checks['home-390']?.secondaryHeight) failures.push('home upload and demo actions have unequal mobile heights');
if (!checks['structure-edit']?.cellsUpdated || !checks['structure-edit']?.undoRestored) failures.push('structure edit or undo did not update real parameters');
}
if (checks.consoleErrors?.length) failures.push(`browser console errors: ${checks.consoleErrors.join(' | ')}`);
if (!checks['camera-continuity']?.preserved) failures.push('camera changed after a structural edit');
if (process.env.HOME_STUDIO_ONLY) {
  if (!checks['studio-intro']?.twoLines || checks['studio-intro']?.chapters !== 3) failures.push('studio headline or story composition failed');
  for (const scene of ['material','structure','make']) {
    const check=checks['studio-'+scene];
    if (check?.scene !== scene || !check?.sameCanvas || !check?.inView) failures.push('studio '+scene+' did not keep the correct scene in view');
  }
  if (checks['studio-reverse']?.scene !== 'result' || !checks['studio-manual']?.selected || !checks['studio-reduced']?.noAutoScene) failures.push('studio reverse, manual or reduced-motion behavior failed');
  if (!checks['studio-mobile']?.primaryVisible) failures.push('mobile entry is not visible');
  if (checks['studio-mobile']?.minTouch < 44) failures.push('mobile studio controls are smaller than 44px');
  for (const [name,value] of Object.entries(checks['polish-home'] || {})) if(!value) failures.push('home polish: '+name+' failed');
}
if (process.env.POLISH_ONLY) {
  for(const group of ['request-wait','request-retry','request-stale']) {
    for(const [name,value] of Object.entries(checks[group] || {})) if(!value) failures.push(group+': '+name+' failed');
  }
}
if (process.env.LIVE_EDIT_ONLY) {
  for (const name of ['live-carton', 'live-concept', 'live-material']) {
    if (!checks[name]?.preserved || !checks[name]?.focusKept) failures.push(name + ' replaced live elements or lost focus');
  }
  if (!checks['live-material']?.saved) failures.push('live-material did not save the new size');
  for (const name of ['saved', 'animated', 'singleHandlers', 'undoOnce', 'feedbackVisible']) {
    if (!checks['live-carton']?.[name]) failures.push('live-carton: ' + name + ' failed');
  }
  if (!checks['live-concept']?.saved || !checks['live-concept']?.undoRestored) failures.push('live-concept did not save or undo the resize');
  for (const group of ['step-motion', 'accordion-motion', 'reduced-motion']) {
    for (const [name, value] of Object.entries(checks[group] || {})) {
      if (!value) failures.push(group + ': ' + name + ' failed');
    }
  }
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
}
