import { createBindings } from '../live-dom.js';
import { requestStatus } from '../request-status.js';
import {
  icon, siteHeader, siteFooter, flowRail, esc, toast, confirmDialog,
} from '../ui.js';
import { getStatus, exportAiGeometry, MATERIAL_LABELS } from '../model.js';
import { GOALS, IDEAS, MATERIAL_NAMES } from '../ideas-data.js';
import { generateIdeas, generateConcept } from '../api.js';

const GOAL_LABELS = Object.fromEntries(GOALS.map((goal) => [goal.id, goal.label]));
const IDEA_STYLES = [
  { id: 'mix', label: '混合' },
  { id: 'practical', label: '更实用' },
  { id: 'bold', label: '更大胆' },
];
let activeIdeaRequest = null;
const activeConceptRequests = new Set();

function conceptKey(cacheKey, index) {
  return `${cacheKey}::${index}`;
}

function conceptBuildView(ctx, cacheKey, index) {
  return ctx.state.conceptBuilds?.[conceptKey(cacheKey, index)] || null;
}

function staticConceptKey(idea) {
  return `static::${idea.id}`;
}

function activeIdeaType(project, ctx) {
  const explicit = ctx.state.ideaMaterial;
  if (explicit && project.material?.[explicit]?.present) return explicit;
  const conceptSource = ctx.conceptStore?.concept?.source;
  const storedType = conceptSource?.materialType;
  if (storedType && project.material?.[storedType]?.present) return storedType;
  const sourceKey = conceptSource?.ideaKey || '';
  const staticIdea = sourceKey.startsWith('static::')
    ? IDEAS.find((idea) => idea.id === sourceKey.slice(8))
    : null;
  if (staticIdea && project.material?.[staticIdea.material]?.present) return staticIdea.material;
  return primaryMaterial(project);
}

function materialForIdea(project, idea) {
  const base = materialPayload(project, idea.material);
  if (base.type === idea.material) return base;
  const entry = project.material?.[idea.material];
  const geometry = idea.material === 'carton' && entry?.present ? getStatus(project).geometry : null;
  return {
    ...base,
    type: ['carton', 'bottle', 'tube', 'other'].includes(idea.material) ? idea.material : base.type,
    label: entry?.label || '',
    condition: entry?.condition || 'unknown',
    note: entry?.note || (idea.desc || '').slice(0, 160),
    size: entry?.size || null,
    attrs: entry?.attrs || [],
    dimensions: geometry
      ? `${geometry.L} × ${geometry.W} × ${geometry.H} mm`
      : entry?.size ? `${entry.size.L} × ${entry.size.W} × ${entry.size.H} mm` : '',
    geometry: geometry ? exportAiGeometry(project) : null,
    vision: null,
  };
}

function primaryMaterial(project) {
  return ['carton', 'bottle', 'tube', 'other'].find((key) => project.material?.[key]?.present) || 'other';
}

function materialPayload(project, typeOverride = '') {
  const type = typeOverride || primaryMaterial(project);
  const entry = project.material?.[type];
  const geometry = type === 'carton' && entry?.present ? getStatus(project).geometry : null;
  const vision = project.source?.ai;
  return {
    type,
    label: entry?.label || '',
    condition: entry?.condition || 'unknown',
    note: entry?.note || '',
    size: entry?.size || null,
    attrs: entry?.attrs || [],
    tape: project.material?.tape?.present === true,
    extraBoard: project.material?.extraBoard?.present === true,
    dimensions: geometry
      ? `${geometry.L} × ${geometry.W} × ${geometry.H} mm`
      : entry?.size ? `${entry.size.L} × ${entry.size.W} × ${entry.size.H} mm` : '',
    geometry: geometry ? exportAiGeometry(project) : null,
    vision: vision
      ? {
        confidence: vision.confidence,
        openTop: vision.openTop,
        note: vision.note,
        evidence: vision.evidence,
        questions: vision.questions,
        model: vision.model,
      }
      : null,
  };
}

function ideaCacheKey(project, goal, style, type = '') {
  const material = materialPayload(project, type);
  const geo = material.geometry;
  return [
    material.type, material.label, material.condition, material.note,
    material.size ? `${material.size.L}x${material.size.W}x${material.size.H}` : '',
    (material.attrs || []).map((item) => `${item.k}:${item.v}`).join(','),
    Number(material.tape), Number(material.extraBoard),
    geo ? `${geo.L}x${geo.W}x${geo.H}x${geo.t}x${geo.cells}` : 'nogeo',
    material.vision?.confidence, material.vision?.openTop, material.vision?.note,
    (material.vision?.evidence || []).join('/'),
    goal, style,
  ].join('|');
}

function canGenerateIdeas(project, type = '') {
  const material = materialPayload(project, type);
  return material.type !== 'other'
    || material.note.trim().length >= 2
    || Boolean(material.label)
    || Boolean(material.size);
}

function materialChips(project) {
  const present = ['carton', 'bottle', 'tube', 'other'].filter((key) => project.material[key].present);
  if (!present.length) return '<span class="chip chip-warn">还没有确认材料</span>';
  return present.map((key) => `<span class="chip chip-material">
    ${esc(project.material[key].label || MATERIAL_LABELS[key])}
    ${project.material[key].confirmed ? '<span class="chip-ok">已确认</span>' : '<span class="chip-pending">待确认</span>'}
  </span>`).join('');
}

function conceptActionBlock({
  key, actionName, actionValue, existing, view, idleTitle,
}) {
  if (view?.status === 'loading') {
    return `<div class="ai-concept is-loading" data-concept-state="loading" aria-live="polite">
      <div class="ai-concept-head">
        <span class="step-ai-badge">${icon('chat', 13)} DeepSeek 结构设计师</span>
      </div>
      ${requestStatus({title:'正在生成 3D 方案', detail:'等待部件、尺寸与制作步骤返回。当前材料和已选方向会保留。', startedAt:view.startedAt})}
      <div class="ai-concept-progress" aria-hidden="true"><span></span></div>
    </div>`;
  }
  if (view?.status === 'error') {
    return `<div class="ai-concept is-error" data-concept-state="error" aria-live="polite">
      <div class="ai-concept-head">
        <span class="step-ai-badge">${icon('chat', 13)} DeepSeek 结构设计师</span>
        <button class="btn btn-mini btn-outline" type="button" ${actionName}="${actionValue}">${icon('refresh', 13)} 再试一次</button>
      </div>
      <p class="ai-concept-copy">这次没有拿到 3D 结构：${esc(view.message || '在线服务暂时不可用。')} 可以重试，或先保留这条方向。</p>
    </div>`;
  }
  return `<div class="ai-concept is-idle" data-concept-state="idle" data-concept-key="${esc(key)}">
    <div class="ai-concept-body">
      <span class="ai-concept-label">${existing ? 'AI 方案已经生成' : idleTitle}</span>
      <p>${existing
        ? '3D 结构、尺寸和步骤已保存在方案台。'
        : '生成可旋转的 3D 部件、尺寸和制作步骤。'}</p>
    </div>
    <button class="btn ${existing ? 'btn-primary' : 'btn-outline'} btn-small" type="button" ${actionName}="${actionValue}">
      ${icon(existing ? 'arrow' : 'layers', 15)} ${existing ? '打开 AI 方案台' : 'AI 生成 3D 方案'}
    </button>
  </div>`;
}

function aiConceptBlock(ctx, cacheKey, index) {
  const key = conceptKey(cacheKey, index);
  return conceptActionBlock({
    key,
    actionName: 'data-build-concept',
    actionValue: String(index),
    existing: ctx.conceptStore?.concept?.source?.ideaKey === key,
    view: conceptBuildView(ctx, cacheKey, index),
    idleTitle: '把它做成真正能改的方案',
  });
}

function staticConceptBlock(ctx, idea) {
  const key = staticConceptKey(idea);
  return conceptActionBlock({
    key,
    actionName: 'data-build-static',
    actionValue: esc(idea.id),
    existing: ctx.conceptStore?.concept?.source?.ideaKey === key,
    view: ctx.state.conceptBuilds?.[key] || null,
    idleTitle: `按${MATERIAL_NAMES[idea.material] || '这份材料'}扩展`,
  });
}

function aiIdeaCard(idea, ctx, cacheKey, index) {
  return `<article class="idea-card ai-idea-card">
    <div class="idea-card-top">
      <div class="idea-tags">
        <span class="tag tag-green">DeepSeek 生成</span>
        <span class="tag">AI 概念方案</span>
        <span class="tag tag-outline">${esc(GOAL_LABELS[idea.goal] || '改造')}</span>
      </div>
      <span class="idea-watermark">${icon('chat', 26)}</span>
    </div>
    <h3>${esc(idea.title)}</h3>
    <p class="idea-desc">${esc(idea.desc)}</p>
    <div class="idea-lists">
      <div>
        <span class="mini-label">还要准备</span>
        <div class="chip-row">${idea.needs.length
          ? idea.needs.map((need) => `<span class="chip">${esc(need)}</span>`).join('')
          : '<span class="chip chip-ok-soft">手边材料就够</span>'}</div>
      </div>
      <div>
        <span class="mini-label">动手前确认</span>
        <div class="chip-row">${idea.confirmations.map((item) => `<span class="chip chip-quiet">${esc(item)}</span>`).join('')}</div>
      </div>
    </div>
    ${aiConceptBlock(ctx, cacheKey, index)}
    <details class="why">
      <summary>AI 对这个方向的取舍</summary>
      <p>${esc(idea.why)}</p>
    </details>
  </article>`;
}

function ideaSkeleton() {
  return `<div class="idea-card ai-skeleton" aria-hidden="true">
    <span class="sk-line sk-tag"></span>
    <span class="sk-line sk-title"></span>
    <span class="sk-line"></span>
    <span class="sk-line sk-short"></span>
    <span class="sk-line sk-chip"></span>
    <span class="sk-line sk-chip"></span>
  </div>`;
}

function aiIdeasSection(project, goal, style, cached, status, ctx, cacheKey, type) {
  const canGenerate = canGenerateIdeas(project, type);
  const loading = status?.status === 'loading' || (!cached && !status && canGenerate);
  const materialName = MATERIAL_NAMES[type] || '这份材料';
  const goalLabel = goal === 'all' ? '不限方向' : GOAL_LABELS[goal] || '方向';
  const model = cached?.model || 'DeepSeek';

  let body;
  if (!canGenerate) {
    body = `<div class="ai-ideas-state">
      <p>这份材料还没有一点文字说明。先回到材料页写一句“它是什么、哪里坏了”，DeepSeek 才能围绕它想具体方向。</p>
      <a class="btn btn-outline btn-small" href="#/materials">${icon('arrow', 15)} 回材料页补充</a>
    </div>`;
  } else if (loading) {
    body = `<div class="ai-idea-grid" aria-busy="true">${ideaSkeleton()}${ideaSkeleton()}${ideaSkeleton()}${ideaSkeleton()}</div>
      ${requestStatus({title:'正在生成用途方向', detail:'根据已确认的材料生成候选，返回后由你选择。', startedAt:status?.startedAt})}`;
  } else if (status?.status === 'error') {
    const fallback = IDEAS
      .filter((idea) => idea.status === 'draft' && (goal === 'all' || idea.goal === goal))
      .slice(0, 4);
    body = `<div class="ai-ideas-error">
      <div>
        <strong>这次没有拿到在线创意</strong>
        <p>${esc(status.message || 'DeepSeek 暂时不可用。')}</p>
      </div>
      <button class="btn btn-outline btn-small" type="button" data-action="retry-ideas">${icon('refresh', 15)} 再试一次</button>
    </div>
    ${fallback.length ? `<div class="ai-fallback">
      <div class="ai-fallback-head">
        <span class="tag">内置方向</span>
        <p>在线创意暂时没有返回，下面是站点自带的方向；每条都能继续生成 3D 方案。</p>
      </div>
      <div class="ideas-grid">${fallback.map((idea) => ideaCard(idea, project, ctx)).join('')}</div>
    </div>` : ''}`;
  } else {
    body = `<div class="ai-idea-grid">${cached.items.map((idea, index) => aiIdeaCard(idea, ctx, cacheKey, index)).join('')}</div>
      <p class="ai-gen-foot">${icon('chat', 14)} ${esc(model)} 根据当前材料生成；照片不会发送给文字模型。</p>`;
  }

  return `<section class="ai-ideas" aria-labelledby="ai-ideas-title">
    <div class="ai-ideas-head">
      <div>
        <p class="eyebrow">DeepSeek 现场生成 · ${esc(goalLabel)}</p>
        <h2 id="ai-ideas-title">围绕这只${esc(materialName)}，先想 4 个方向</h2>
        <p class="ai-ideas-lede">根据当前材料生成；选一条，就能继续做可旋转、可修改的 3D 方案。</p>
      </div>
      <div class="ai-ideas-tools">
        <span class="ai-model-tag">${icon('chat', 14)} ${esc(model)}</span>
        ${canGenerate ? `<div class="idea-style" role="group" aria-label="创意风格">
          ${IDEA_STYLES.map((item) => `<button type="button" class="segmented${style === item.id ? ' is-active' : ''}" data-idea-style="${item.id}" aria-pressed="${style === item.id}">${item.label}</button>`).join('')}
        </div>
        <button class="btn btn-outline btn-small" type="button" data-action="regen-ideas"${loading ? ' disabled' : ''}>${icon('refresh', 15)} 换一批</button>` : ''}
      </div>
    </div>
    ${body}
  </section>`;
}

function ideaCard(idea, project, ctx) {
  const materialPresent = Boolean(project.material[idea.material]?.present);
  return `<article class="idea-card" data-idea-card="${esc(idea.id)}">
    <div class="idea-card-top">
      <div class="idea-tags">
        <span class="tag">灵感方向</span>
        <span class="tag tag-outline">AI 可扩展</span>
      </div>
      <span class="idea-watermark">${icon('book', 30)}</span>
    </div>
    <h3>${esc(idea.title)}</h3>
    <p class="idea-desc">${esc(idea.desc)}</p>
    <div class="idea-lists">
      <div>
        <span class="mini-label">需要</span>
        <div class="chip-row">
          <span class="chip ${materialPresent ? 'chip-ok-soft' : 'chip-miss'}">${esc(MATERIAL_NAMES[idea.material])}${materialPresent ? ' · 在' : ' · 缺'}</span>
          ${idea.needs.map((need) => `<span class="chip">${esc(need)}</span>`).join('')}
        </div>
      </div>
      <div>
        <span class="mini-label">要先确认</span>
        <div class="chip-row">${idea.confirmations.map((item) => `<span class="chip chip-quiet">${esc(item)}</span>`).join('')}</div>
      </div>
    </div>
    ${ctx ? `<div class="idea-actions">${staticConceptBlock(ctx, idea)}</div>` : ''}
    <details class="why">
      <summary>先看这个方向的边界</summary>
      <p>${esc(idea.why)}</p>
    </details>
  </article>`;
}

export function renderIdeas(ctx) {
  const project = ctx.store.project;
  if (!project) {
    return `${siteHeader({ current: 'ideas', hasConcept: Boolean(ctx.conceptStore.concept) })}
    <main class="page ideas-page">
      ${flowRail(2)}
      <div class="page-heading">
        <p class="eyebrow">第 2 步 · 用途</p>
        <h1>先放一份材料进来。</h1>
        <p class="page-lede">用途会结合你确认的材料，标出缺少的东西。没有材料时，只能看到灵感草稿。</p>
      </div>
      <div class="panel empty-panel">
        <div class="empty-state">
          <span class="empty-icon">${icon('camera', 28)}</span>
          <h3>还没有材料</h3>
          <p>先用一张照片或一句话描述，再来看能做成什么。</p>
          <div class="inline-actions">
            <a class="btn btn-primary" href="#/materials">去选材料 ${icon('arrow', 16)}</a>
            <a class="btn btn-quiet" href="#/">回首页</a>
          </div>
        </div>
      </div>
    </main>
    ${siteFooter()}`;
  }
  if (project.modelConfirmed === false) {
    const facts = ['carton', 'bottle', 'tube', 'other'].find((key) => project.material?.[key]?.present);
    const label = facts ? project.material[facts].label : '这只材料';
    return `${siteHeader({ current: 'ideas' })}
    <main class="page ideas-page">
      ${flowRail(2)}
      <div class="page-heading">
        <p class="eyebrow">第 2 步 · 用途</p>
        <h1>先把材料模型调准。</h1>
        <p class="page-lede">创意会以你确认的 3D 近似模型为基础。名称或尺寸不准时，先回材料页微调，再进入创意。</p>
      </div>
      <div class="panel empty-panel">
        <div class="empty-state">
          <span class="empty-icon">${icon('layers', 28)}</span>
          <h3>${esc(label)} 还没确认</h3>
          <p>在 3D 预览里旋转核对，改好长宽高和类别，点“确认模型，去看创意”。</p>
          <div class="inline-actions">
            <a class="btn btn-primary" href="#/materials">回去调整模型 ${icon('arrow', 16)}</a>
            <a class="btn btn-quiet" href="#/">回首页</a>
          </div>
        </div>
      </div>
    </main>
    ${siteFooter()}`;
  }

  const carton = project.material.carton;
  const { geometry, status: projectStatus } = getStatus(project);
  const activeGoal = ctx.state.goal || 'all';
  const ideaStyle = ctx.state.ideaStyle || 'mix';
  const activeType = activeIdeaType(project, ctx);
  const cacheKey = ideaCacheKey(project, activeGoal, ideaStyle, activeType);
  const cached = ctx.state.ideaCache?.[cacheKey] || null;
  const ideaStatus = ctx.state.ideaStatus?.key === cacheKey ? ctx.state.ideaStatus : null;
  const focusedDraft = IDEAS.find((idea) => idea.id === ctx.state.focusIdea && idea.status !== 'supported') || null;
  const canGenerate = canGenerateIdeas(project, activeType);
  const aiCountLabel = cached
    ? `${cached.items.length} 个在线创意`
    : canGenerate
      ? (ideaStatus?.status === 'error' ? '在线创意未接通' : '在线创意生成中')
      : '在线创意待补充材料';

  return `${siteHeader({ current: 'ideas', hasConcept: Boolean(ctx.conceptStore.concept) })}
  <main class="page ideas-page">
    ${flowRail(2)}
    <div class="page-heading split-heading">
      <div>
        <p class="eyebrow">第 2 步 · 用途</p>
        <h1>接下来，把它变成什么？</h1>
        <p class="page-lede">DeepSeek 会结合你确认的材料现场想 4 个方向；选一条，就能继续生成可旋转、可修改的 3D 方案。</p>
      </div>
      <div class="material-summary">
        <span class="summary-label">当前材料</span>
        <div class="chip-row">${materialChips(project)}</div>
        ${carton.present ? `<span class="summary-meta">${geometry.cells} 格 · ${geometry.L} × ${geometry.W} × ${geometry.H} mm</span>` : (() => {
          const entry = project.material[activeType];
          const label = entry?.label || MATERIAL_LABELS[activeType];
          return entry?.size
            ? `<span class="summary-meta">${esc(label)} · ${entry.size.L} × ${entry.size.W} × ${entry.size.H} mm</span>`
            : `<span class="summary-meta">${esc(label)} · 近似尺寸待估</span>`;
        })()}
      </div>
    </div>

    <div class="filter-bar">
      <div class="goal-chips" role="group" aria-label="按用途方向筛选">
        ${GOALS.map((goal) => `<button type="button" class="goal-chip${activeGoal === goal.id ? ' is-active' : ''}" data-filter="${goal.id}">${goal.label}</button>`).join('')}
      </div>
      <div class="filter-tools">
        <span class="filter-count">${aiCountLabel}</span>
        ${carton.present ? `<a class="btn btn-mini btn-outline" href="#/workshop?engine=carton">打开纸盒精确模板 ${icon('arrow', 14)}</a>` : ''}
      </div>
    </div>

    ${focusedDraft ? `<section class="focused-idea" aria-labelledby="focused-idea-title">
      <div class="focused-intro">
        <div class="section-heading template-heading">
          <div>
            <p class="eyebrow">你点开的方向</p>
            <h2 id="focused-idea-title">先从「${esc(focusedDraft.title)}」开始</h2>
            <p>这条方向按${esc(MATERIAL_NAMES[focusedDraft.material] || '这份材料')}生成，不受下方在线创意列表影响；可以直接让 DeepSeek 搭出可旋转的 3D 结构。</p>
          </div>
        </div>
        <div class="focused-steps" aria-label="AI 会怎样处理这条方向">
          <div><span>01</span><p><strong>读方向</strong>结合当前材料，拆成 6–22 个真正参与结构的部件。</p></div>
          <div><span>02</span><p><strong>给尺寸</strong>每个部件都有名称、毫米尺寸和位置，3D 里可以直接点选。</p></div>
          <div><span>03</span><p><strong>同步做法</strong>裁切步骤跟着结构走，之后还能用一句话继续改。</p></div>
        </div>
      </div>
      <div class="ideas-grid focused-grid">${ideaCard(focusedDraft, project, ctx)}</div>
    </section>` : ''}

    <section class="free-model" aria-labelledby="free-model-title">
      <div class="free-model-copy">
        <p class="eyebrow">不选模板，直接说需求</p>
        <h2 id="free-model-title">让 AI 按这只材料自由建模。</h2>
        <p>描述想让它变成什么，AI 会给出完整部件、尺寸和步骤。</p>
      </div>
      <div class="free-model-form">
        <textarea rows="2" maxlength="360" data-free-brief${ctx.state.freeBuild?.status === 'working' ? ' readonly' : ''} placeholder="例如：把这只木抽屉改成能放三把剪刀和两卷胶带的桌面工具站，前面留一个低挡板。">${esc(ctx.state.freeBrief || '')}</textarea>
        <button class="btn btn-primary" type="button" data-action="free-build"${ctx.state.freeBuild?.status === 'working' ? ' disabled' : ''}>
          ${ctx.state.freeBuild?.status === 'working' ? '正在生成 3D…' : `让 AI 生成结构 ${icon('arrow', 16)}`}
        </button>
        ${ctx.state.freeBuild?.status === 'working' ? requestStatus({title:'正在搭建你的结构',detail:'材料与上面的需求都已保留，返回后可以旋转和修改。',startedAt:ctx.state.freeBuild.startedAt}) : ''}
        ${ctx.state.freeBuild?.status === 'error' ? `<p class="inline-error" role="alert">${icon('alert', 15)} ${esc(ctx.state.freeBuild.message)}</p>` : ''}
      </div>
    </section>

    ${aiIdeasSection(project, activeGoal, ideaStyle, cached, ideaStatus, ctx, cacheKey, activeType)}

    <p class="ideas-footnote">${icon('info', 14)} AI 方案用于结构探索；下料前请按实物复核尺寸。</p>

    <div class="page-foot">
      <a class="text-link" href="#/materials">${icon('arrow', 15)} 回上一步：材料</a>
      <span class="save-state">${icon('save', 14)} ${projectStatus.label} · 已自动保存在这台设备</span>
    </div>
  </main>
  ${siteFooter()}`;
}

async function loadIdeas(ctx, project, goal, key, style, exclude = [], type = '') {
  if (activeIdeaRequest) return;
  activeIdeaRequest = key;
  ctx.state.ideaStatus = { key, status: 'loading', startedAt: Date.now() };
  ctx.refresh();
  try {
    const { ideas, model } = await generateIdeas({
      material: materialPayload(project, type),
      goal,
      style,
      exclude,
    });
    if (!ideas.length) throw new Error('在线创意没有返回可用内容，请再试一次。');
    ctx.state.ideaCache = {
      ...(ctx.state.ideaCache || {}),
      [key]: { items: ideas, model, at: Date.now() },
    };
    ctx.state.ideaStatus = { key, status: 'done' };
  } catch (error) {
    ctx.state.ideaStatus = {
      key,
      status: 'error',
      code: error?.code || '',
      message: error?.message || 'DeepSeek 暂时不可用，请稍后再试。',
    };
  } finally {
    activeIdeaRequest = null;
    if (window.location.hash.startsWith('#/ideas')) ctx.refresh();
  }
}

async function freeBuild(ctx) {
  const project = ctx.store.project;
  const brief = String(ctx.state.freeBrief || '').trim();
  if (!project) return;
  if (brief.length < 6) {
    toast('再具体一点：想用这只材料做成什么。', 'error');
    return;
  }
  if (ctx.state.freeBuild?.status === 'working') return;
  if (ctx.conceptStore?.concept) {
    const ok = await confirmDialog({
      title: '替换当前 AI 方案？',
      body: '自由建模会替换工作台里现有的 3D 方案，已存的版本也会一起清空。',
      confirmLabel: '生成新方案',
      tone: 'danger',
    });
    if (!ok) return;
  }
  ctx.state.freeBuild = { status: 'working', startedAt: Date.now() };
  ctx.refresh();
  try {
    const { concept } = await generateConcept({
      brief,
      material: materialPayload(project),
      ideaKey: `free::${Date.now()}`,
    });
    ctx.conceptStore.start(concept);
    ctx.state.conceptProposal = null;
    ctx.state.conceptAssistant = null;
    ctx.state.conceptSelection = null;
    ctx.state.conceptTab = 'params';
    ctx.state.conceptMobileView = 'design';
    ctx.state.conceptView3d = null;
    ctx.state.freeBuild = null;
    toast('AI 已按这份材料生成 3D 结构。', 'success');
    ctx.navigate('#/workshop?engine=concept');
  } catch (error) {
    ctx.state.freeBuild = {
      status: 'error',
      message: error?.message || 'AI 结构生成暂时不可用。',
    };
    if (window.location.hash.startsWith('#/ideas')) ctx.refresh();
  }
}

async function loadConcept(ctx, { idea, key, material }) {
  if (activeConceptRequests.has(key)) return;
  if (ctx.conceptStore?.concept?.source?.ideaKey === key) {
    ctx.navigate('#/workshop?engine=concept');
    return;
  }
  if (!idea?.title || !material?.type) return;
  if (ctx.conceptStore?.concept && ctx.conceptStore.concept.source?.ideaKey !== key) {
    const ok = await confirmDialog({
      title: '替换当前 AI 方案？',
      body: '生成新方向会替换方案台里现有的 3D 方案，已存的版本也会一起清空。',
      confirmLabel: '生成新方案',
      tone: 'danger',
    });
    if (!ok) return;
  }
  activeConceptRequests.add(key);
  ctx.state.conceptBuilds = {
    ...(ctx.state.conceptBuilds || {}),
    [key]: { status: 'loading', startedAt: Date.now() },
  };
  if (window.location.hash.startsWith('#/ideas')) ctx.refresh();
  try {
    const { concept } = await generateConcept({
      idea,
      material,
      ideaKey: key,
    });
    ctx.conceptStore.start(concept);
    delete ctx.state.conceptBuilds[key];
    ctx.state.conceptProposal = null;
    ctx.state.conceptAssistant = null;
    ctx.state.conceptSelection = null;
    ctx.state.conceptTab = 'params';
    ctx.state.conceptMobileView = 'design';
    ctx.state.conceptView3d = null;
    toast('AI 已生成 3D 方案，可以旋转和继续修改。', 'success');
    ctx.navigate('#/workshop?engine=concept');
  } catch (error) {
    ctx.state.conceptBuilds = {
      ...(ctx.state.conceptBuilds || {}),
      [key]: {
        status: 'error',
        message: error?.message || 'AI 结构生成暂时不可用。',
      },
    };
    if (window.location.hash.startsWith('#/ideas')) ctx.refresh();
  } finally {
    activeConceptRequests.delete(key);
  }
}

export function bindIdeas(root, ctx) {
  const listen = createBindings();
  const freeField = root.querySelector('[data-free-brief]');
  listen(freeField, 'input', () => {
    ctx.state.freeBrief = freeField.value;
  });
  listen(root.querySelector('[data-action="free-build"]'), 'click', () => freeBuild(ctx));
  root.querySelectorAll('[data-build-concept]').forEach((button) => {
    listen(button, 'click', () => {
      const project = ctx.store.project;
      if (!project) return;
      const goal = ctx.state.goal || 'all';
      const style = ctx.state.ideaStyle || 'mix';
      const type = activeIdeaType(project, ctx);
      const cacheKey = ideaCacheKey(project, goal, style, type);
      const cached = ctx.state.ideaCache?.[cacheKey];
      const index = Number(button.dataset.buildConcept);
      const idea = cached?.items?.[index];
      if (!idea) return;
      loadConcept(ctx, {
        idea,
        key: conceptKey(cacheKey, index),
        material: materialPayload(project, type),
      });
    });
  });

  root.querySelectorAll('[data-build-static]').forEach((button) => {
    listen(button, 'click', () => {
      const project = ctx.store.project;
      if (!project) return;
      const idea = IDEAS.find((item) => item.id === button.dataset.buildStatic);
      if (!idea) return;
      loadConcept(ctx, {
        idea,
        key: staticConceptKey(idea),
        material: materialForIdea(project, idea),
      });
    });
  });

  root.querySelectorAll('[data-filter]').forEach((button) => {
    listen(button, 'click', () => {
      ctx.state.goal = button.dataset.filter;
      ctx.state.focusIdea = null;
      ctx.refresh();
    });
  });
  root.querySelectorAll('[data-idea-style]').forEach((button) => {
    listen(button, 'click', () => {
      if (ctx.state.ideaStyle === button.dataset.ideaStyle) return;
      ctx.state.ideaStyle = button.dataset.ideaStyle;
      ctx.state.focusIdea = null;
      ctx.refresh();
    });
  });

  root.querySelectorAll('[data-action="regen-ideas"], [data-action="retry-ideas"]').forEach((button) => {
    listen(button, 'click', () => {
      const project = ctx.store.project;
      if (!project) return;
      const type = activeIdeaType(project, ctx);
      if (!canGenerateIdeas(project, type) || activeIdeaRequest) return;
      const goal = ctx.state.goal || 'all';
      const style = ctx.state.ideaStyle || 'mix';
      const key = ideaCacheKey(project, goal, style, type);
      const exclude = Object.values(ctx.state.ideaCache || {})
        .flatMap((batch) => batch.items.map((item) => item.title))
        .slice(-8);
      if (ctx.state.ideaCache) delete ctx.state.ideaCache[key];
      ctx.state.ideaStatus = null;
      loadIdeas(ctx, project, goal, key, style, exclude, type);
    });
  });

  const project = ctx.store.project;
  const type = project ? activeIdeaType(project, ctx) : '';
  if (project && canGenerateIdeas(project, type)) {
    const goal = ctx.state.goal || 'all';
    const style = ctx.state.ideaStyle || 'mix';
    const key = ideaCacheKey(project, goal, style, type);
    const cached = ctx.state.ideaCache?.[key];
    const status = ctx.state.ideaStatus?.key === key ? ctx.state.ideaStatus : null;
    if (!cached && status?.status !== 'loading' && status?.status !== 'error') {
      queueMicrotask(() => {
        if (window.location.hash.startsWith('#/ideas')) loadIdeas(ctx, project, goal, key, style, [], type);
      });
    }
  }
  return () => listen.destroy();
}
