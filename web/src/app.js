import { ProjectStore } from './store.js';
import { ConceptStore } from './concept-store.js';
import { createSampleProject } from './model.js';
import { confirmDialog, toast } from './ui.js';
import { IDEAS } from './ideas-data.js';
import { renderHome, bindHome } from './views/home.js';
import { renderMaterials, bindMaterials, startBottleDemo } from './views/materials.js';
import { renderIdeas, bindIdeas } from './views/ideas.js';
import { renderWorkshop, bindWorkshop } from './views/workshop.js';
import { renderConcept, bindConcept } from './views/concept.js';
import { renderMake, bindMake } from './views/make.js';
import { patchDOM } from './live-dom.js';
import { createMotion } from './motion.js';
import { createRequestClock } from './request-status.js';

function safeStorage() {
  try {
    const storage = window.localStorage;
    const key = '__bzjt_probe__';
    storage.setItem(key, '1');
    storage.removeItem(key);
    return storage;
  } catch {
    return null;
  }
}

const storage = safeStorage();
const store = new ProjectStore(storage);
const conceptStore = new ConceptStore(storage);
const state = {
  flow: null,
  goal: 'all',
  focusIdea: null,
  ideaMaterial: null,
  analysis: null,
  aiService: null,
  ideaCache: {},
  ideaStatus: null,
  ideaStyle: 'mix',
  conceptBuilds: {},
  aiSteps: null,
  aiAdvice: null,
  busy: null,
  draft: '',
  conceptProposal: null,
  conceptAssistant: null,
  conceptSelection: null,
  conceptTab: 'params',
  conceptMobileView: 'design',
  conceptDraft: '',
  conceptBusy: false,
  conceptView3d: null,
  dismissedConceptChangeAt: null,
  selection: { type: 'divider', index: 1 },
  wsTab: 'params',
  wsView: '3d',
  mobileView: 'design',
  proposal: null,
  assistant: null,
  dismissedChangeAt: null,
  textBrief: '',
  textEditing: false,
  focusTextBrief: false,
  materialRefine: null,
  materialView3d: null,
  freeBrief: '',
  freeBuild: null,
  makeBusy: false,
  makeError: '',
};

const root = document.getElementById('app');
const motion = createMotion(root);
const requestClock = createRequestClock(root);
let activeDestroy = null;
let lastRoute = null;
let lastViewRoute = null;

function route() {
  const hash = window.location.hash || '#/';
  const path = hash.split('?')[0];
  if (path === '#/materials' || path === '#/ideas' || path === '#/workshop' || path === '#/concept' || path === '#/make') return path;
  return '#/';
}

function engineOf() {
  const hash = window.location.hash || '#/';
  const [path, query = ''] = hash.split('?');
  if (path === '#/concept') return 'concept';
  if (path !== '#/workshop') return null;
  const explicit = new URLSearchParams(query).get('engine');
  if (explicit === 'concept') return 'concept';
  if (explicit === 'carton') return 'carton';
  const concept = conceptStore.concept;
  const hasCarton = Boolean(store.project?.material?.carton?.present);
  if (!concept) return hasCarton ? 'carton' : 'concept';
  if (!hasCarton) return 'concept';
  const conceptAt = conceptStore.savedAt || concept.updatedAt || 0;
  const projectAt = store.savedAt || store.project.updatedAt || 0;
  return conceptAt >= projectAt ? 'concept' : 'carton';
}

function navigate(hash) {
  if (window.location.hash === hash) {
    render();
    return;
  }
  window.location.hash = hash;
}

async function startSample(type = 'bottle') {
  if (type === 'bottle') {
    await startBottleDemo(ctx);
    return;
  }
  const sameSample = store.project?.mode === 'sample'
    && (type === 'carton') === Boolean(store.project.material?.carton?.present);
  if (store.project && !sameSample) {
    const ok = await confirmDialog({
      title: '改用示例材料？',
      body: '当前照片或文字项目会被示例替换。保存过的版本快照仍会保留。',
      confirmLabel: '改用示例',
      tone: 'danger',
    });
    if (!ok) return;
  }
  store.start(createSampleProject(undefined, type));
  state.flow = 'sample';
  state.analysis = null;
  state.ideaMaterial = null;
  state.textEditing = false;
  state.materialRefine = null;
  navigate('#/materials');
}

function startPhoto() {
  state.flow = 'photo';
  state.analysis = null;
  state.ideaMaterial = null;
  state.textEditing = false;
  state.materialRefine = null;
  navigate('#/materials');
}

function startText() {
  state.flow = 'text';
  state.analysis = null;
  state.ideaMaterial = null;
  state.textEditing = true;
  state.focusTextBrief = true;
  state.materialRefine = null;
  if (!state.textBrief && store.project?.mode === 'text') {
    state.textBrief = store.project.source?.brief || '';
  }
  navigate('#/materials');
}

function continueProject() {
  if (!store.project) {
    navigate('#/materials');
    return;
  }
  if (store.project.modelConfirmed === false) {
    state.flow = store.project.mode === 'text' ? 'text' : 'photo';
    navigate('#/materials');
    return;
  }
  const concept = conceptStore.concept;
  const conceptAt = conceptStore.savedAt || concept?.updatedAt || 0;
  const projectAt = store.savedAt || store.project.updatedAt || 0;
  const conceptActive = concept && conceptAt >= projectAt;
  if (store.project.material?.carton?.present && !conceptActive) {
    navigate('#/workshop?engine=carton');
    return;
  }
  if (concept) {
    navigate('#/workshop?engine=concept');
    return;
  }
  if (store.project.material?.carton?.present) {
    navigate('#/workshop?engine=carton');
    return;
  }
  const hasIdeaMaterial = ['bottle', 'can', 'jar', 'tube', 'bag', 'wood', 'other'].some((key) => store.project.material?.[key]?.present);
  navigate(hasIdeaMaterial ? '#/ideas' : '#/materials');
}

function browseIdeas() {
  if (!store.project) {
    store.start(createSampleProject());
    state.flow = 'sample';
  }
  state.goal = 'all';
  state.focusIdea = null;
  state.ideaMaterial = null;
  navigate('#/ideas');
}

function openIdea(id) {
  if (!store.project) {
    store.start(createSampleProject());
    state.flow = 'sample';
  }
  const idea = IDEAS.find((item) => item.id === id);
  state.goal = idea?.goal || 'all';
  state.focusIdea = id;
  state.ideaMaterial = idea && store.project?.material?.[idea.material]?.present
    ? idea.material
    : null;
  navigate('#/ideas');
}

const ctx = {
  store,
  conceptStore,
  state,
  navigate,
  refresh({ scroll = true } = {}) {
    render({ scroll });
  },
  startSample,
  startPhoto,
  startText,
  continueProject,
  browseIdeas,
  openIdea,
};

const TITLES = {
  '#/': '旧物重塑 · 拍下旧物，找到下一种用途',
  '#/materials': '材料 · 旧物重塑',
  '#/ideas': '用途 · 旧物重塑',
  '#/workshop': '工作台 · 旧物重塑',
  '#/concept': 'AI 工作台 · 旧物重塑',
  '#/make': '制作单 · 旧物重塑',
};

const VIEWS = {
  '#/': [renderHome, bindHome],
  '#/materials': [renderMaterials, bindMaterials],
  '#/ideas': [renderIdeas, bindIdeas],
  '#/workshop': [renderWorkshop, bindWorkshop],
  '#/concept': [renderConcept, bindConcept],
  '#/make': [renderMake, bindMake],
};

function render({ scroll = true } = {}) {
  const rawPath = (window.location.hash || '#/').split('?')[0];
  if (rawPath === '#/concept') {
    window.history.replaceState(null, '', '#/workshop?engine=concept');
  }
  const nextRoute = route();
  const engine = engineOf();
  const viewRoute = nextRoute === '#/workshop' && engine === 'concept' ? '#/concept' : nextRoute;
  const routeChanged = lastRoute !== null && nextRoute !== lastRoute;
  const scrollY = window.scrollY;
  const preserved = [...document.querySelectorAll('[data-scroll-preserve]')].map((el) => ({
    key: el.dataset.scrollPreserve,
    top: el.scrollTop,
  }));

  const incremental = viewRoute === lastViewRoute && ['#/materials', '#/concept', '#/workshop', '#/make', '#/ideas'].includes(viewRoute);
  const [renderView, bindView] = VIEWS[viewRoute];
  if (nextRoute === '#/materials' && !state.flow) {
    const mode = store.project?.mode;
    state.flow = mode === 'photo' || mode === 'text' ? mode : 'photo';
  }

  try {
    const markup = renderView(ctx);
    if (incremental) patchDOM(root, markup);
    if (activeDestroy) {
      try { activeDestroy({ updating: incremental }); } catch (error) { console.error(error); }
      activeDestroy = null;
    }
    if (!incremental) root.innerHTML = markup;
    activeDestroy = bindView(root, ctx) || null;
    motion.sync();
    requestClock.sync();
    document.title = TITLES[viewRoute] || TITLES['#/'];
    document.body.dataset.route = viewRoute.replace('#/', '') || 'home';
    if (routeChanged || lastRoute === null) {
      root.classList.remove('view-enter');
      void root.offsetWidth;
      root.classList.add('view-enter');
    }
  } catch (error) {
    console.error(error);
    root.innerHTML = `<main class="page">
      <div class="empty-panel panel">
        <div class="empty-state">
          <span class="empty-icon">!</span>
          <h3>页面没有完成渲染</h3>
          <p>设计数据仍保存在本机。刷新后再试，或回到首页继续。</p>
          <a class="btn btn-primary" href="#/">回到首页</a>
        </div>
      </div>
    </main>`;
    document.title = '旧物重塑';
    return;
  }

  lastRoute = nextRoute;
  lastViewRoute = viewRoute;

  if (!scroll) {
    window.scrollTo(0, 0);
    return;
  }
  if (routeChanged) {
    window.scrollTo(0, 0);
  } else {
    window.scrollTo(0, scrollY);
    preserved.forEach((entry) => {
      const el = document.querySelector(`[data-scroll-preserve="${entry.key}"]`);
      if (el) el.scrollTop = entry.top;
    });
  }

  if (nextRoute === '#/materials' && state.focusTextBrief) {
    state.focusTextBrief = false;
    document.querySelector('[data-text-brief]')?.focus();
  }
  if (nextRoute === '#/ideas' && state.focusIdea) {
    requestAnimationFrame(() => {
      const card = document.querySelector(`[data-idea-card="${state.focusIdea}"]`);
      card?.scrollIntoView({ block: 'center' });
    });
  }
  if (nextRoute === '#/workshop' && activeDestroy) {
    document.querySelector('.ws-shell')?.classList.add('is-ready');
  }
}

window.addEventListener('hashchange', () => render());
let scrollTicking = false;
window.addEventListener('scroll', () => {
  if (scrollTicking) return;
  scrollTicking = true;
  requestAnimationFrame(() => {
    document.body.classList.toggle('is-scrolled', window.scrollY > 8);
    scrollTicking = false;
  });
}, { passive: true });
window.addEventListener('storage', (event) => {
  if (event.key && event.key.startsWith('bzjt:v1:')) {
    toast('检测到同一浏览器另一个标签页修改了设计。', 'info');
  }
});

if (!window.location.hash) {
  window.history.replaceState(null, '', '#/');
}
render({ scroll: false });
