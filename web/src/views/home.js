import {
  icon, siteHeader, siteFooter, statusBadge, esc, mm, dateTimeText,
} from '../ui.js';
import { getStatus, createSampleProject } from '../model.js';
import { materialPreview } from '../material-model.js';
import { renderConcept3D } from '../concept-3d.js';
import { bind3dFullscreen } from '../fullscreen.js';
import { IDEAS, MATERIAL_NAMES } from '../ideas-data.js';


// 示例饮料瓶拆成的两件成品，用与方案台相同的 3D 渲染器绘制。
// 部件之间不互相穿插，避免 painter 排序在切口处露出内腔。
// 两件成品沿 x/y 斜向摆放：自动旋转转到正面重合的角度时仍有前后错位，不会叠成一坨。
const HERO_RESULT = {
  parts: [
    // 自吸水花盆：瓶口朝下插进储水底座，露出的一小段瓶肩之后就是花盆瓶身
    { id: 'pot-base', name: '储水底座', shape: 'cylinder', radius: 34, height: 34, at: [-58, -24, 0], color: 'clear' },
    { id: 'pot-neck', name: '倒置瓶口', shape: 'cylinder', radius: 21, height: 8, at: [-58, -24, 34], color: 'clear' },
    { id: 'pot-body', name: '花盆瓶身', shape: 'cylinder', radius: 33, height: 58, at: [-58, -24, 42], color: 'clear' },
    { id: 'pot-rim', name: '花盆切口', shape: 'cylinder', radius: 33.5, height: 4, at: [-58, -24, 100], color: 'white' },
    { id: 'pot-soil', name: '基质', shape: 'cylinder', radius: 28, height: 8, at: [-58, -24, 104], color: 'soil' },
    { id: 'pot-plant', name: '绿植', shape: 'cylinder', radius: 19, height: 22, at: [-58, -24, 112], color: 'green' },
    { id: 'pot-sprout', name: '新叶', shape: 'cylinder', radius: 11, height: 14, at: [-58, -24, 134], color: 'inner' },
    // 桌面笔筒：瓶身下半，切口朝上，笔只露在开口之上
    { id: 'pen-body', name: '笔筒', shape: 'cylinder', radius: 33, height: 70, at: [58, 24, 0], color: 'clear' },
    { id: 'pen-rim', name: '笔筒切口', shape: 'cylinder', radius: 33.5, height: 4, at: [58, 24, 70], color: 'white' },
    { id: 'pen-one', name: '铅笔', shape: 'cylinder', radius: 4, height: 34, at: [50, 16, 74], color: 'accent' },
    { id: 'pen-two', name: '钢笔', shape: 'cylinder', radius: 4, height: 28, at: [66, 28, 74], color: 'blue' },
    { id: 'pen-three', name: '剪刀', shape: 'box', size: [7, 3, 30], at: [58, 40, 74], color: 'yellow' },
    { id: 'pen-four', name: '直尺', shape: 'box', size: [3, 9, 26], at: [52, 34, 74], color: 'kraft' },
  ],
};

// 尺寸直接取上方成品部件，避免文案和 3D 说法不一致。
const DATA_ROWS = ['pot-base', 'pot-body', 'pen-body']
  .map((id) => HERO_RESULT.parts.find((part) => part.id === id))
  .map((part) => ({ name: part.name, dim: `Ø${part.radius * 2} × ${part.height}` }));

const STAGE_SUB = {
  result: '自吸水花盆与桌面笔筒。一只旧饮料瓶的两种新用途。',
  material: '先核对材料、尺寸与结构，再决定它的下一种用途。',
  structure: '展开部件，读懂结构。实际方案也可以点选部件、继续修改。',
  make: '从可编辑的结构，走向有尺寸和步骤可查的制作方案。',
};

function heroStage() {
  return `<div class="hero-stage panel" data-home-stage data-scene="result">
    <header class="stage-head">
      <span class="stage-eyebrow" data-scene-step>成品预览</span>
      <div class="stage-switch" role="group" aria-label="切换展示内容">
        <button class="is-on" type="button" data-stage="result" aria-pressed="true">花盆 + 笔筒</button>
        <button type="button" data-stage="material" aria-pressed="false">旧饮料瓶</button>
        <button type="button" data-stage="structure" aria-pressed="false">拆看结构</button>
      </div>
    </header>
    <div class="stage-canvas">
      <div class="stage-aura" aria-hidden="true"></div>
      <span class="stage-watermark" aria-hidden="true">重塑</span>
      <div class="stage-callout"><span data-scene-name>一份材料，两种用途</span><strong data-scene-detail>${HERO_RESULT.parts.length} 个可视部件</strong></div>
      <canvas data-hero-canvas tabindex="0" role="img" aria-label="旧饮料瓶改造出的花盆与笔筒 3D 成品模型，可用鼠标拖拽旋转或方向键调整"></canvas>
      <button class="view3d-fs" type="button" data-fs-toggle aria-pressed="false" aria-label="全屏查看 3D" title="全屏查看 3D">${icon('expand', 15)}</button>
      <span class="stage-hint">${icon('refresh', 12)} 拖动接管视角 · 双击复位</span>
    </div>
    <p class="stage-sub" data-stage-sub>${esc(STAGE_SUB.result)}</p>
    <p class="stage-disclaimer">改造示例 · 实际方案根据你的材料生成</p>
  </div>`;
}

function storyRail() {
  return `<div class="hero-story-rail" aria-label="从材料到制作的真实流程">
    <article class="story-chapter" data-story-scene="material">
      <p class="story-kicker">看见材料</p>
      <h2>先看懂它，<br>再想下一步。</h2>
      <p>拍照或描述旧物，AI 整理材料与近似尺寸。旋转模型，核对不准确的地方。</p>
      <div class="story-facts"><span>照片 / 文字</span><span>近似 3D · 可核对</span></div>
    </article>
    <article class="story-chapter" data-story-scene="structure">
      <p class="story-kicker">打开结构</p>
      <h2>生成的创意，<br>可以接着改。</h2>
      <p>用途展开成部件与尺寸。用一句话提出修改，或直接调整参数，在 3D 里看见变化。</p>
      <div class="story-facts"><span>部件可选</span><span>参数可调 · 修改可撤销</span></div>
    </article>
    <article class="story-chapter" data-story-scene="make">
      <p class="story-kicker">走向制作</p>
      <h2>想法有形，<br>动手有据。</h2>
      <p>查看材料、部件尺寸与制作步骤。改过结构，还可以让 AI 按新方案重写步骤。</p>
      <div class="story-facts"><span>材料清单</span><span>尺寸 · 步骤 · 实物复核</span></div>
    </article>
  </div>`;
}

function ideaRow(idea) {
  const supported = idea.status === 'supported';
  return `<button class="idea-line" type="button" data-idea="${esc(idea.id)}">
    <span class="idea-line-main">
      <span class="idea-line-title">${esc(idea.title)}</span>
      <span class="idea-line-desc">${esc(idea.desc)}</span>
    </span>
    <span class="idea-line-meta">
      ${supported ? '<span class="tag tag-green">精确模板</span>' : '<span class="tag">AI 生成 3D</span>'}
      ${icon('arrow', 18)}
    </span>
  </button>`;
}

export function renderHome(ctx) {
  const project = ctx.store.project;
  let resume = '';
  if (project) {
    let detail = '已保存在这台设备';
    const hasCarton = project.material?.carton?.present;
    const ideaType = ['bottle', 'tube'].find((key) => project.material?.[key]?.present);
    const concept = ctx.conceptStore?.concept;
    const conceptAt = ctx.conceptStore?.savedAt || concept?.updatedAt || 0;
    const projectAt = ctx.store.savedAt || project.updatedAt || 0;
    const conceptActive = concept && conceptAt >= projectAt;
    if (hasCarton && !conceptActive) {
      const { geometry, status } = getStatus(project);
      detail = `${geometry.cells} 格 · ${mm(geometry.L)} × ${mm(geometry.W)} × ${mm(geometry.H)}`;
      resume = `<div class="resume">
        <div class="resume-copy">
          <span class="resume-label">上次的设计还在本机 · ${timeAgo(project.updatedAt)}</span>
          <strong>${esc(project.title)}</strong>
          <span>${esc(detail)}</span>
          ${statusBadge(status.key, { compact: true })}
        </div>
        <button class="btn btn-small btn-outline" type="button" data-action="continue">继续调整 ${icon('arrow', 16)}</button>
      </div>`;
    } else if (concept) {
      resume = `<div class="resume">
        <div class="resume-copy">
          <span class="resume-label">上次的 AI 方案还在本机 · ${timeAgo(conceptAt)}</span>
          <strong>${esc(concept.title)}</strong>
          <span>${concept.parts.length} 个部件 · ${concept.steps.length} 步制作</span>
        </div>
        <button class="btn btn-small btn-outline" type="button" data-action="continue">回到 AI 方案台 ${icon('arrow', 16)}</button>
      </div>`;
    } else {
      resume = `<div class="resume">
        <div class="resume-copy">
          <span class="resume-label">${ideaType ? '上次的材料还在本机' : '有一张照片还没确认材料'} · ${timeAgo(project.updatedAt)}</span>
          <strong>${esc(project.title)}</strong>
          <span>${ideaType ? `${MATERIAL_NAMES[ideaType]} · ${project.material[ideaType].confirmed ? '已确认' : '待确认'}` : '照片已保存，还没有选择材料'}</span>
        </div>
        <button class="btn btn-small btn-outline" type="button" data-action="continue">继续 ${icon('arrow', 16)}</button>
      </div>`;
    }
  }

  const previewIdeas = ['bottle-planter', 'bottle-pen', 'tube-cable']
    .map((id) => IDEAS.find((idea) => idea.id === id))
    .filter(Boolean);

  return `
  ${siteHeader({ current: '', hasConcept: Boolean(ctx.conceptStore.concept) })}
  <main class="home">
    <section class="hero">
      <div class="hero-copy">
        <p class="hero-brand">旧物重塑</p>
        <p class="eyebrow hero-eyebrow"><span class="eyebrow-line"></span>拍照识别 · 实时 3D 建模</p>
        <h1>拍下身边的旧物，<br>建出 <em>3D</em> 和下一种用途。</h1>
        <p class="hero-lede">上传一张旧物照片，或说一句话。AI 先识别材料并建出可旋转的近似 3D，再按创意生成成品 3D、下料尺寸和制作步骤。</p>
        <div class="hero-story" aria-label="改造示例：一只旧饮料瓶变成自吸水花盆和桌面笔筒">
          <span class="hero-story-label">一只旧饮料瓶</span>
          ${icon('arrow', 17)}
          <strong>自吸水花盆 <i>+</i> 桌面笔筒</strong>
        </div>
        <div class="hero-actions">
          <button class="btn btn-primary btn-large photo-action" type="button" data-action="photo">
            ${icon('camera', 18)} 上传我的旧物照片
          </button>
          <button class="btn btn-outline demo-action" type="button" data-action="sample" aria-label="查看示例演示：饮料瓶">
            <span class="demo-flag">示例演示 · 饮料瓶</span>
            ${icon('arrow', 18)}
          </button>
          <button class="btn-link" type="button" data-action="text">
            ${icon('chat', 16)} 一句话描述
          </button>
        </div>
        <p class="hero-upload-note">${icon('check', 14)} 识别结果可手动修正，自己的旧物也能从这里开始</p>
        <button class="story-bridge" type="button" data-story-start aria-label="点击或向下滑动查看从材料到制作的过程">
          <span class="story-bridge-copy">
            <small>点击或向下滑动</small>
            <strong>看旧物如何一步步重塑</strong>
          </span>
          <span class="story-bridge-arrow">${icon('down', 20)}</span>
        </button>
        ${resume}
      </div>
      <div class="hero-visual">
        ${heroStage()}
      </div>
      ${storyRail()}
    </section>

    <section class="home-outcomes" aria-labelledby="outcomes-title">
      <div class="section-heading split">
        <div><p class="eyebrow">完成后，你会得到</p><h2 id="outcomes-title">改得动，也做得出来。</h2></div>
        <a class="btn btn-outline" href="#/materials">开始我的项目</a>
      </div>
      <div class="outcome-grid">
        <article><span class="outcome-icon">${icon('layers', 22)}</span><h3>可编辑的 3D 结构</h3><p>旋转查看，点选部件，调整尺寸，或用一句话提出改版。</p></article>
        <article><span class="outcome-icon">${icon('ruler', 22)}</span><h3>部件尺寸与材料清单</h3><p>查看每个部件的尺寸和需要准备的材料，制作前再按实物核对。</p></article>
        <article><span class="outcome-icon">${icon('check', 22)}</span><h3>可以逐项勾选的步骤</h3><p>按步骤动手；修改结构后，可让 AI 按新方案重写指导。</p></article>
      </div>
      <div class="outcome-foot">
        <button class="text-link" type="button" data-action="sample-carton">已有纸盒？打开分隔收纳模板</button>
        <span>工具与制作时间随方案而定</span>
      </div>
      <details class="home-method">
        <summary>了解 AI 分工与示例数据</summary>
        <p>智谱识别照片中的材料；DeepSeek 生成用途、结构和步骤。程序检查结构数据与尺寸，浏览器负责 3D 绘制、参数修改、撤销和本地存档。近似模型仍需你核对。</p>
        <p>首页展示的是固定改造示例，实际方案根据你提供的材料在线生成。示例部件尺寸：</p>
        <ul>${DATA_ROWS.map((row) => `<li><span>${esc(row.name)}</span><span>${esc(row.dim)} mm</span></li>`).join('')}</ul>
      </details>
    </section>

    <section class="home-ideas" aria-labelledby="ideas-title">
      <div class="section-heading split">
        <div>
          <p class="eyebrow">用途候选</p>
          <h2 id="ideas-title">一只旧物，不止一种去处。</h2>
        </div>
        <a class="text-link" href="#/ideas">看全部用途 ${icon('arrow', 16)}</a>
      </div>
      <div class="idea-lines">
        ${previewIdeas.map(ideaRow).join('')}
      </div>
      <p class="scope-note">${icon('info', 16)} 纸盒项目可打开精确模板，内尺寸、分隔片、材料和步骤互相联动；其他材料直接进入 AI 方案台，生成可旋转的 3D 结构、尺寸和步骤。</p>
    </section>
  </main>
  ${siteFooter()}`;
}

function timeAgo(ts) {
  if (!ts) return '刚刚';
  const diff = Date.now() - ts;
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return dateTimeText(ts);
}

export function bindHome(root, ctx) {
  root.querySelector('[data-action="sample"]')?.addEventListener('click', () => ctx.startSample());
  root.querySelector('[data-action="sample-carton"]')?.addEventListener('click', () => ctx.startSample('carton'));
  root.querySelector('[data-action="photo"]')?.addEventListener('click', () => ctx.startPhoto());
  root.querySelector('[data-action="text"]')?.addEventListener('click', () => ctx.startText());
  root.querySelector('[data-action="continue"]')?.addEventListener('click', () => ctx.continueProject());
  root.querySelectorAll('[data-idea]').forEach((button) => {
    button.addEventListener('click', () => ctx.openIdea(button.dataset.idea));
  });
  return bindHeroStage(root);
}

function bindHeroStage(root) {
  const canvas = root.querySelector('[data-hero-canvas]');
  if (!canvas) return null;
  const models = { result: HERO_RESULT, material: materialPreview(createSampleProject(Date.now(), 'bottle')) };
  const view = { yaw: -0.62, pitch: 0.34, zoom: 1.05 };
  const options = { interactive: true, wheel: false, view, studio: true };
  const controller = renderConcept3D(canvas, models.result, options);
  const cleanups = [() => controller.destroy()];
  const subtitle = root.querySelector('[data-stage-sub]');
  bind3dFullscreen(root.querySelector('.stage-canvas'), cleanups);
  const buttons = [...root.querySelectorAll('[data-stage]')];
  const stage = root.querySelector('[data-home-stage]');
  const chapters = [...root.querySelectorAll('[data-story-scene]')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  root.querySelector('[data-story-start]')?.addEventListener('click', () => {
    const chapter = chapters[0];
    const offset = innerWidth <= 960
      ? Math.min(innerHeight * .72, stage.getBoundingClientRect().height + 116)
      : innerHeight * .45;
    window.scrollTo({ top: window.scrollY + chapter.getBoundingClientRect().top - offset,
      behavior: reduced.matches ? 'instant' : 'smooth' });
  });
  let current = 'result';
  let model = 'result';
  let lastScrollScene = 'result';
  let pendingFrame = 0;
  const poses = {
    result: { spread: 0, wire: 0, yaw: -.62, pitch: .4, zoom: 1.08 },
    material: { spread: 0, wire: .08, yaw: -.3, pitch: .24, zoom: 1.06 },
    structure: { spread: 1, wire: .38, yaw: -.72, pitch: .52, zoom: .98 },
    make: { spread: 0, wire: 0, yaw: -.48, pitch: .44, zoom: 1.1 },
  };
  const names = {
    result: ['一份材料，两种用途', `${HERO_RESULT.parts.length} 个可视部件`],
    material: ['从这只旧饮料瓶开始', '66 × 66 × 225 mm'],
    structure: ['把想法，拆成结构', `${HERO_RESULT.parts.length} 个部件 · 展开查看`],
    make: ['让设计，走向动手', '材料 / 尺寸 / 步骤'],
  };
  const poseFor = (name, changes = {}) => {
    const pose = { ...poses[name], ...changes };
    return { ...pose, zoom: pose.zoom * (innerWidth <= 960 ? (root.querySelector('.hero').classList.contains('has-explored') ? .8 : .88) : 1) };
  };
  const setScene = (name) => {
    if (name === current) return;
    current = name;
    const nextModel = name === 'material' ? 'material' : 'result';
    if (model !== nextModel) {
      controller.update(models[nextModel]);
      model = nextModel;
    }
    controller.present(poseFor(name));
    buttons.forEach((item) => item.setAttribute('aria-pressed', String(item.dataset.stage === (name === 'make' ? 'result' : name))));
    subtitle.textContent = STAGE_SUB[name];
    root.querySelector('[data-scene-name]').textContent = names[name][0];
    root.querySelector('[data-scene-detail]').textContent = names[name][1];
    canvas.setAttribute('aria-label', `${names[name][0]}的交互式 3D 示例，可拖动旋转`);
    stage.dataset.scene = name;
    root.querySelector('[data-scene-step]').textContent = ({result:'成品预览',material:'材料识别',structure:'结构编辑',make:'制作准备'})[name];
    if (!reduced.matches) subtitle.animate([{ opacity: .2, translate: '0 5px' }, { opacity: 1, translate: '0 0' }], { duration: 360, easing: 'ease-out' });
  };
  controller.present(poseFor('result'));
  buttons.forEach((button) => {
    button.addEventListener('click', () => {
      setScene(button.dataset.stage);
    });
  });
  const onScroll = () => {
    if (pendingFrame) return;
    pendingFrame = requestAnimationFrame(() => {
      pendingFrame = 0;
      if (document.fullscreenElement || root.querySelector('.stage-canvas.is-maxi')) return;
      let name = 'result';
      const focus = innerHeight * (innerWidth <= 960 ? .78 : .58);
      chapters.forEach((chapter) => {
        if (chapter.getBoundingClientRect().top < focus) name = chapter.dataset.storyScene;
      });
      chapters.forEach((chapter) => {
        const active = chapter.dataset.storyScene === name;
        chapter.classList.toggle('is-current', active);
        if (active) chapter.setAttribute('aria-current', 'step');
        else chapter.removeAttribute('aria-current');
      });
      root.querySelector('.hero').classList.toggle('has-explored', name !== 'result');
      if (name !== lastScrollScene) {
        lastScrollScene = name;
        if (!reduced.matches) setScene(name);
      }
      if (!reduced.matches && name === 'structure' && current === name) {
        const chapter = chapters.find((item) => item.dataset.storyScene === name);
        const progress = Math.max(0, Math.min(1, (focus - chapter.getBoundingClientRect().top + 60) / (chapter.offsetHeight * .8)));
        controller.present(poseFor('structure', { spread: progress, wire: .12 + progress * .26, yaw: -.65 - progress * .15 }));
      }
    });
  };
  const onResize = () => { controller.present(poseFor(current)); onScroll(); };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });
  cleanups.push(() => {
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onResize);
    if (pendingFrame) cancelAnimationFrame(pendingFrame);
  });
  onScroll();
  return () => cleanups.forEach((fn) => fn());
}
