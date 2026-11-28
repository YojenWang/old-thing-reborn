import { icon, siteHeader, flowRail, esc, toast } from '../ui.js';
import { deriveGeometry, getStatus, TOOLS, fmt } from '../model.js';
import { CONCEPT_COLORS, conceptBounds, partSizeLabel, conceptDiff } from '../concept-model.js';
import { generateSteps, editConcept } from '../api.js';
import { createBindings } from '../live-dom.js';

function engineOf(ctx) {
  const [path, query = ''] = (window.location.hash || '').split('?');
  if (path !== '#/make') return 'carton';
  const explicit = new URLSearchParams(query).get('engine');
  if (explicit === 'concept') return 'concept';
  if (explicit === 'carton') return 'carton';
  const concept = ctx.conceptStore.concept;
  if (!concept) return 'carton';
  if (!ctx.store.project?.material?.carton?.present) return 'concept';
  const conceptAt = ctx.conceptStore.savedAt || concept.updatedAt || 0;
  const projectAt = ctx.store.savedAt || ctx.store.project.updatedAt || 0;
  return conceptAt >= projectAt ? 'concept' : 'carton';
}

function heading(ctx, engine) {
  const cartonPresent = Boolean(ctx.store.project?.material?.carton?.present);
  const hasConcept = Boolean(ctx.conceptStore.concept);
  return `${flowRail(4)}
  <div class="page-heading make-heading">
    <p class="eyebrow">第 4 步 · 制作</p>
    <h1>制作单：材料、尺寸和 AI 步骤都在这一页。</h1>
    <p class="page-lede">设计页只负责改结构。这里集中下料尺寸、材料清单、DeepSeek 写的制作步骤和勾选进度，边做边勾。</p>
    <div class="make-head-actions">
      <a class="btn btn-small btn-outline" href="#/workshop?engine=${engine}">${icon('arrow', 15)} 回设计页</a>
      ${engine !== 'carton' && cartonPresent ? `<a class="btn btn-small btn-quiet" href="#/make?engine=carton">纸盒分隔制作单</a>` : ''}
      ${engine !== 'concept' && hasConcept ? `<a class="btn btn-small btn-quiet" href="#/make?engine=concept">AI 自由方案制作单</a>` : ''}
    </div>
  </div>`;
}

function progressBlock(steps, progress) {
  const done = steps.filter((step) => progress?.[step.id]).length;
  const percent = Math.round((done / Math.max(1, steps.length)) * 100);
  return `<div class="step-progress${percent === 100 ? ' is-complete' : ''}">
    <div class="progress-copy"><strong>${done} / ${steps.length} 步</strong><span>${percent}%</span></div>
    <div class="progress-bar" role="progressbar" aria-label="制作步骤进度" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100"><span style="width:${percent}%"></span></div>
    <p class="completion-note"${percent === 100 ? '' : ' hidden'}>${icon('check', 16)} 步骤已全部勾选，别忘了实物复核。</p>
  </div>`;
}

function specs(items) {
  return `<div class="make-spec-grid">
    ${items.map(([label, value]) => `<div class="make-spec">
      <span>${esc(label)}</span>
      <strong>${esc(value)}</strong>
    </div>`).join('')}
  </div>`;
}

function checksBlock(errors, warnings, measured, backHref) {
  const items = [
    ...errors.map((item) => ({ tone: 'error', text: item.message })),
    ...warnings.map((item) => ({ tone: 'warn', text: item.message })),
    ...measured.map((item) => ({ tone: 'muted', text: item.message })),
  ];
  if (!items.length) {
    return `<section class="panel make-card make-checks">
      <div class="ws-panel-head"><div><span class="panel-kicker">开工前检查</span><h2>没有阻断项</h2></div><span class="panel-index">04</span></div>
      <p class="make-muted">${icon('check', 15)} 结构检查通过。下料前仍要按实物复核一次。</p>
    </section>`;
  }
  return `<section class="panel make-card make-checks">
    <div class="ws-panel-head"><div><span class="panel-kicker">开工前检查</span><h2>${errors.length ? `${errors.length} 个阻断项` : '可以开工'}</h2></div><span class="panel-index">04</span></div>
    <ul class="make-check-list">
      ${items.map((item) => `<li class="is-${item.tone}">${icon(item.tone === 'error' ? 'alert' : item.tone === 'warn' ? 'info' : 'ruler', 14)} <span>${esc(item.text)}</span></li>`).join('')}
    </ul>
    ${errors.length || warnings.length ? `<a class="text-link" href="${backHref}">回设计页修正 ${icon('arrow', 14)}</a>` : ''}
  </section>`;
}

function cartonSteps(ctx, project, localSteps) {
  const key = `r${project.revision}`;
  const bundle = ctx.state.aiSteps;
  const active = bundle?.key === key && bundle.status === 'done' ? bundle : null;
  const aiMap = new Map((active?.steps || []).map((step) => [step.id, step]));
  const steps = active
    ? localSteps.map((step) => {
      const copy = aiMap.get(step.id);
      if (!copy) return step;
      return {
        ...step,
        title: copy.title || step.title,
        body: copy.body || step.body,
        check: copy.check || '',
        tip: copy.tip || '',
        facts: copy.facts || [],
        ai: true,
      };
    })
    : localSteps;
  const meta = {
    key,
    active: Boolean(active),
    status: active ? 'done' : bundle?.key === key ? bundle.status : bundle?.status === 'done' ? 'stale' : 'idle',
    model: active?.model || (bundle?.key !== key ? bundle?.model : '') || '',
    error: bundle?.key === key ? bundle.error || '' : '',
  };
  return { steps, meta };
}

function cartonAiBar(meta) {
  const loading = meta.status === 'loading';
  let copy = '让 DeepSeek 读当前下料尺寸，把步骤写成更贴近现场的指导。';
  let action = '让 DeepSeek 写步骤';
  let badge = 'DeepSeek 步骤';
  if (loading) {
    copy = 'DeepSeek 正在读当前尺寸和材料；下面先保留本地规则版。';
    action = '正在写…';
    badge = '连接 DeepSeek';
  } else if (meta.active) {
    copy = '这些步骤由 DeepSeek 按当前尺寸重写；尺寸、材料和安全边界仍由本地程序校验。';
    action = '换一版';
    badge = meta.model || 'DeepSeek';
  } else if (meta.status === 'error') {
    copy = `这次没拿到在线步骤：${meta.error} 下面继续用本地步骤。`;
    action = '再试一次';
    badge = '在线失败';
  } else if (meta.status === 'stale') {
    copy = '设计改过，下面的步骤文案还是上一版。可以按当前设计重写。';
    action = '按当前设计重写';
    badge = '上一版文案';
  }
  return `<div class="steps-ai${meta.active ? ' is-ai' : ''}${meta.status === 'error' ? ' is-error' : ''}">
    <div class="steps-ai-copy">
      <span class="step-ai-badge">${icon('chat', 13)} ${esc(badge)}</span>
      <p>${esc(copy)}</p>
    </div>
    <button class="btn btn-mini ${meta.active ? 'btn-outline' : 'btn-primary'}" type="button" data-action="make-ai-steps"${loading ? ' disabled' : ''}>${icon('refresh', 13)} ${esc(action)}</button>
  </div>`;
}

function cartonStepList(project, g, steps) {
  return `<ol class="step-list">
    ${steps.map((step, index) => {
      const done = Boolean(project.progress?.[step.id]);
      return `<li class="step-item${done ? ' is-done' : ''}${step.blocked ? ' is-blocked' : ''}">
        <label class="step-check">
          <input type="checkbox" data-step-toggle="${esc(step.id)}"${done ? ' checked' : ''}${step.blocked ? ' disabled' : ''}>
          <span class="step-box">${icon('check', 12)}</span>
        </label>
        <div class="step-copy">
          <div class="step-title"><span>${String(index + 1).padStart(2, '0')}</span><h4>${esc(step.title)}</h4>${step.ai ? '<span class="step-ai-mark">DeepSeek 文案</span>' : ''}</div>
          <p>${esc(step.body)}</p>
          ${step.facts?.length ? `<div class="step-facts">${step.facts.map((fact) => `<span>${esc(fact)}</span>`).join('')}</div>` : ''}
          ${step.detail ? `<p class="step-detail">${esc(step.detail)}</p>` : ''}
          ${step.check ? `<p class="step-verify"><span>验收</span>${esc(step.check)}</p>` : ''}
          ${step.tip ? `<p class="step-tip"><span>技巧</span>${esc(step.tip)}</p>` : ''}
          ${step.blocked ? `<p class="step-block">${icon('alert', 14)} 材料还缺，先补上备用纸板再继续。</p>` : ''}
          <div class="step-parts">${step.parts.map((part) => `<span class="part-chip">${esc(partLabel(part))}</span>`).join('')}</div>
        </div>
      </li>`;
    }).join('')}
  </ol>`;
}

function partLabel(part) {
  if (part === 'carton') return '盒身';
  if (part === 'dividers') return '分隔片';
  if (part === 'tape') return '胶带';
  const match = String(part).match(/^divider-(\d+)$/);
  return match ? `分隔片 ${match[1]}` : part;
}

function renderCarton(ctx) {
  const project = ctx.store.project;
  if (!project || !project.material?.carton?.present) {
    return `${siteHeader({ current: 'make' })}
    <main class="page make-page">
      ${flowRail(4)}
      <div class="empty-panel panel">
        <div class="empty-state">
          <span class="empty-icon">${icon('knife', 28)}</span>
          <h3>还没有可制作的纸盒设计</h3>
          <p>先去材料页放入一只纸盒，或改看 AI 自由方案。</p>
          <div class="inline-actions">
            <a class="btn btn-primary" href="#/materials">去准备材料</a>
            ${ctx.conceptStore.concept ? '<a class="btn btn-outline" href="#/make?engine=concept">AI 方案制作单</a>' : ''}
          </div>
        </div>
      </div>
    </main>`;
  }

  const { geometry: g, checks, steps: localSteps } = getStatus(project);
  const { steps, meta } = cartonSteps(ctx, project, localSteps);
  const carton = project.material.carton;
  const attrs = Array.isArray(carton.attrs) ? carton.attrs : [];
  const dividers = g.d;
  const cellList = g.cellLengths.map((length, index) => `第 ${index + 1} 格 ${fmt(length)} mm`).join(' · ');

  return `${siteHeader({ current: 'make' })}
  <main class="page make-page">
    ${heading(ctx, 'carton')}
    <div class="make-grid">
      <div class="make-col">
        <section class="panel make-card" aria-label="材料清单">
          <div class="ws-panel-head"><div><span class="panel-kicker">材料清单</span><h2>这次要用的</h2></div><span class="panel-index">01</span></div>
          <ul class="mat-list">
            <li class="mat-item">
              <span class="mat-icon">${icon('box', 19)}</span>
              <div class="mat-main">
                <strong>${esc(carton.label || '旧纸盒')} <span>× 1</span></strong>
                <span>内 ${fmt(g.L)} × ${fmt(g.W)} × ${fmt(g.H)} mm · 纸板厚 ${fmt(g.t)} mm</span>
                ${attrs.length ? `<div class="chip-row">${attrs.map((item) => `<span class="chip">${esc(item.k)} ${esc(item.v)}</span>`).join('')}</div>` : ''}
              </div>
              <span class="chip ${carton.confirmed ? 'chip-ok' : 'chip-pending'}">${carton.confirmed ? '已确认' : '待确认'}</span>
            </li>
            <li class="mat-item${g.extraNeeded > 0 && !g.extraBoard ? ' is-missing' : ''}">
              <span class="mat-icon">${icon('layers', 19)}</span>
              <div class="mat-main">
                <strong>分隔片 <span>× ${dividers}</span></strong>
                <span>每片 ${fmt(g.pieceLength)} × ${fmt(g.pieceHeight)} mm</span>
              </div>
              <span class="chip ${g.extraNeeded > 0 && !g.extraBoard ? 'chip-warn' : 'chip-ok'}">${g.extraNeeded > 0 && !g.extraBoard ? `缺 ${g.extraNeeded} 片` : '够用'}</span>
            </li>
            <li class="mat-item">
              <span class="mat-icon">${icon('tape', 19)}</span>
              <div class="mat-main">
                <strong>美纹纸胶带</strong>
                <span>${g.tape ? `约 ${fmt(g.tapeLength)} mm，步骤会多一步` : '这次不用胶带'}</span>
              </div>
              <span class="chip">${project.material.tape?.present ? '已加入' : '未加入'}</span>
            </li>
          </ul>
          <div class="ws-subhead"><span>工具</span><span>无需电动工具</span></div>
          <div class="tool-chips">${TOOLS.map((tool) => `<span class="tool-chip">${icon(['钢尺', '铅笔'].includes(tool) ? 'ruler' : 'knife', 14)} ${esc(tool)}</span>`).join('')}</div>
          <div class="ws-subhead"><span>下料尺寸</span><span>按当前参数重算</span></div>
          ${specs([
            ['内长', `${fmt(g.L)} mm`],
            ['内宽', `${fmt(g.W)} mm`],
            ['内高', `${fmt(g.H)} mm`],
            ['纸板厚', `${fmt(g.t)} mm`],
            ['格子', `${g.cells} 格 · ${dividers} 片分隔`],
            ['每格净长', cellList],
          ])}
        </section>
        ${checksBlock(checks.errors, checks.warnings, checks.measured, '#/workshop?engine=carton')}
      </div>

      <section class="panel make-card make-steps-panel" aria-label="制作步骤">
        <div class="ws-panel-head"><div><span class="panel-kicker">制作步骤</span><h2>照着做，勾掉每一步</h2></div><span class="panel-index">03</span></div>
        ${progressBlock(steps, project.progress)}
        ${cartonAiBar(meta)}
        <div class="step-prep">
          <span class="mini-label">开始前备齐</span>
          <div class="chip-row">
            <span class="chip chip-material">旧纸盒 × 1</span>
            <span class="chip">分隔片 × ${dividers}</span>
            <span class="chip">钢尺 · 铅笔</span>
            <span class="chip">美工刀 · 切割垫</span>
            ${g.tape ? '<span class="chip">美纹纸胶带</span>' : ''}
          </div>
        </div>
        ${cartonStepList(project, g, steps)}
        ${steps.every((step) => project.progress?.[step.id]) ? `<div class="make-done">
          ${icon('check', 20)}
          <div><strong>步骤都勾完了。</strong><p>把这次尺寸存一个版本，下次可以直接恢复。</p></div>
          <button class="btn btn-small btn-primary" type="button" data-action="make-save-carton">存一个版本</button>
        </div>` : ''}
      </section>
    </div>
  </main>`;
}

function conceptAiBar(concept, ctx) {
  const busy = ctx.state.makeBusy;
  const error = ctx.state.makeError;
  const stale = concept.stepsStale;
  return `<div class="steps-ai is-ai${error ? ' is-error' : ''}">
    <div class="steps-ai-copy">
      <span class="step-ai-badge">${icon('chat', 13)} ${esc(concept.source?.model || 'DeepSeek')} 步骤</span>
      <p>${error
        ? `重写没有完成：${esc(error)} 下面仍是上一版步骤。`
        : stale
          ? '部件或尺寸已经改过，步骤文案还是上一版。可以让 AI 按当前结构重写。'
          : '这些步骤由 DeepSeek 按当前部件和尺寸生成；结构再改后可在这里重写。'}</p>
    </div>
    <button class="btn btn-mini btn-primary" type="button" data-action="make-concept-steps"${busy ? ' disabled' : ''}>
      ${icon('refresh', 13)} ${busy ? '正在重写…' : stale ? '按当前结构重写' : '重写一版'}
    </button>
  </div>`;
}

function conceptStepList(concept, progress) {
  return `<ol class="step-list">
    ${concept.steps.map((step, index) => {
      const done = Boolean(progress?.[step.id]);
      return `<li class="step-item${done ? ' is-done' : ''}">
        <label class="step-check">
          <input type="checkbox" data-concept-step="${esc(step.id)}"${done ? ' checked' : ''}>
          <span class="step-box">${icon('check', 12)}</span>
        </label>
        <div class="step-copy">
          <div class="step-title"><span>${String(index + 1).padStart(2, '0')}</span><h4>${esc(step.title)}</h4><span class="step-ai-mark">DeepSeek</span></div>
          <p>${esc(step.body)}</p>
          ${step.check ? `<p class="step-verify"><span>验收</span>${esc(step.check)}</p>` : ''}
        </div>
      </li>`;
    }).join('')}
  </ol>`;
}

function renderConcept(ctx, concept) {
  if (!concept) {
    return `${siteHeader({ current: 'make' })}
    <main class="page make-page">
      ${flowRail(4)}
      <div class="empty-panel panel">
        <div class="empty-state">
          <span class="empty-icon">${icon('layers', 28)}</span>
          <h3>还没有 AI 方案可以制作</h3>
          <p>先去用途页让 DeepSeek 生成一个 3D 结构，再来这里照着做。</p>
          <div class="inline-actions">
            <a class="btn btn-primary" href="#/ideas">去看 AI 用途</a>
            ${ctx.store.project?.material?.carton?.present ? '<a class="btn btn-outline" href="#/make?engine=carton">纸盒分隔制作单</a>' : ''}
          </div>
        </div>
      </div>
    </main>`;
  }

  const bounds = conceptBounds(concept);
  const materials = concept.materials || [];
  const progress = ctx.conceptStore.progress;
  return `${siteHeader({ current: 'make' })}
  <main class="page make-page">
    ${heading(ctx, 'concept')}
    <div class="make-grid">
      <div class="make-col">
        <section class="panel make-card" aria-label="材料与部件">
          <div class="ws-panel-head"><div><span class="panel-kicker">材料与部件</span><h2>${esc(concept.title)}</h2></div><span class="panel-index">01</span></div>
          <div class="ws-subhead"><span>需要准备</span><span>${materials.length} 项</span></div>
          <ul class="mat-list">
            ${materials.length
              ? materials.map((item) => `<li class="mat-item">
                <span class="mat-icon">${icon('box', 18)}</span>
                <div class="mat-main">
                  <strong>${esc(item.name)}${item.qty ? ` <span>× ${esc(item.qty)}</span>` : ''}</strong>
                  <span>${esc(item.spec || '按实物尺寸核对')}</span>
                </div>
              </li>`).join('')
              : '<li class="mat-item"><div class="mat-main"><span>这个方案没有单独列材料，按部件尺寸准备。</span></div></li>'}
          </ul>
          <div class="ws-subhead"><span>部件</span><span>${concept.parts.length} 个</span></div>
          <ul class="make-part-list">
            ${concept.parts.map((part) => `<li>
              <i class="concept-swatch" style="background:${CONCEPT_COLORS[part.color] || CONCEPT_COLORS.board}" aria-hidden="true"></i>
              <span>${esc(part.name)}</span>
              <small>${esc(partSizeLabel(part))}</small>
            </li>`).join('')}
          </ul>
          <div class="ws-subhead"><span>总尺寸</span><span>程序按部件重算</span></div>
          ${specs([
            ['总长', `${Math.round(bounds.L)} mm`],
            ['总宽', `${Math.round(bounds.W)} mm`],
            ['总高', `${Math.round(bounds.H)} mm`],
            ['步骤', `${concept.steps.length} 步`],
          ])}
        </section>
        <section class="panel make-card make-checks">
          <div class="ws-panel-head"><div><span class="panel-kicker">开工前检查</span><h2>结构与安全</h2></div><span class="panel-index">04</span></div>
          ${concept.checks.length ? `<ul class="make-check-list">${concept.checks.map((item) => `<li class="is-warn">${icon('info', 14)} <span>${esc(item)}</span></li>`).join('')}</ul>` : '<p class="make-muted">没有额外的结构提醒，下料前仍要按实物复核。</p>'}
          ${concept.safety.length ? `<div class="ws-subhead"><span>安全边界</span><span>开始前读一遍</span></div>
          <ul class="make-check-list">${concept.safety.map((item) => `<li class="is-error">${icon('alert', 14)} <span>${esc(item)}</span></li>`).join('')}</ul>` : ''}
          <a class="text-link" href="#/workshop?engine=concept">回设计页调整部件 ${icon('arrow', 14)}</a>
        </section>
      </div>

      <section class="panel make-card make-steps-panel" aria-label="AI 生成的制作步骤">
        <div class="ws-panel-head"><div><span class="panel-kicker">制作步骤</span><h2>按 AI 步骤做，勾掉每一步</h2></div><span class="panel-index">03</span></div>
        ${progressBlock(concept.steps, progress)}
        ${conceptAiBar(concept, ctx)}
        ${conceptStepList(concept, progress)}
        ${concept.steps.every((step) => progress?.[step.id]) ? `<div class="make-done">
          ${icon('check', 20)}
          <div><strong>步骤都勾完了。</strong><p>把这个结构存成版本，下次可以直接恢复。</p></div>
          <button class="btn btn-small btn-primary" type="button" data-action="make-save-concept">存一个版本</button>
        </div>` : ''}
      </section>
    </div>
  </main>`;
}

export function renderMake(ctx) {
  const engine = engineOf(ctx);
  return engine === 'concept' ? renderConcept(ctx, ctx.conceptStore.concept) : renderCarton(ctx);
}

async function loadCartonSteps(ctx) {
  const project = ctx.store.project;
  if (!project?.material?.carton?.present || ctx.state.aiSteps?.status === 'loading') return;
  const g = deriveGeometry(project);
  const key = `r${project.revision}`;
  const seed = ((ctx.state.aiSteps?.seed || 0) + 1) % 100000;
  ctx.state.aiSteps = { key, status: 'loading', steps: null, model: '', seed, error: '' };
  ctx.refresh();
  try {
    const data = await generateSteps({
      design: {
        L: g.L,
        W: g.W,
        H: g.H,
        t: g.t,
        cells: g.cells,
        ratios: g.ratios,
        condition: project.material.carton.condition,
        tape: g.tape,
        extraBoard: g.extraBoard,
      },
      seed,
    });
    if (ctx.state.aiSteps?.key !== key) return;
    ctx.state.aiSteps = { key, status: 'done', steps: data.steps, model: data.model || 'DeepSeek', seed, error: '' };
  } catch (error) {
    if (ctx.state.aiSteps?.key !== key) return;
    ctx.state.aiSteps = { key, status: 'error', steps: null, model: '', seed, error: error?.message || '在线步骤暂时不可用' };
  }
  if (window.location.hash.startsWith('#/make')) ctx.refresh();
}

async function rewriteConceptSteps(ctx) {
  const concept = ctx.conceptStore.concept;
  if (!concept || ctx.state.makeBusy) return;
  const baseRevision = ctx.conceptStore.revision;
  const instruction = '按现在的部件和尺寸重写制作步骤，保持结构不变。';
  ctx.state.makeBusy = true;
  ctx.state.makeError = '';
  ctx.refresh();
  try {
    const data = await editConcept({ concept, instruction, focus: 'steps' });
    if (ctx.conceptStore.revision !== baseRevision) {
      ctx.state.makeBusy = false;
      ctx.state.makeError = '方案在你等待时已经变化，这次结果已丢弃，请重新重写。';
      ctx.refresh();
      return;
    }
    const partsSame = JSON.stringify(concept.parts) === JSON.stringify(data.concept.parts);
    ctx.state.makeBusy = false;
    if (partsSame) {
      ctx.conceptStore.commit(data.concept, { label: 'DeepSeek 重写制作步骤' });
      toast(data.explanation || '已按当前结构重写步骤。', 'success');
      ctx.refresh();
      return;
    }
    ctx.state.conceptProposal = {
      concept: data.concept,
      explanation: data.explanation,
      model: data.model,
      instruction,
      focus: 'steps',
      baseRevision,
      diff: conceptDiff(concept, data.concept),
    };
    toast('AI 同时调整了部件，已带去设计页让你预览。', 'info');
    ctx.navigate('#/workshop?engine=concept');
  } catch (error) {
    ctx.state.makeBusy = false;
    ctx.state.makeError = error?.message || 'AI 重写暂时不可用，可以继续用当前步骤。';
    ctx.refresh();
  }
}

export function bindMake(root, ctx) {
  const listen = createBindings();
  root.querySelectorAll('[data-step-toggle]').forEach((input) => {
    listen(input, 'change', () => {
      ctx.store.updateProgress(input.dataset.stepToggle, input.checked);
      ctx.refresh();
    });
  });
  root.querySelectorAll('[data-concept-step]').forEach((input) => {
    listen(input, 'change', () => {
      ctx.conceptStore.updateProgress(input.dataset.conceptStep, input.checked);
      ctx.refresh();
    });
  });
  listen(root.querySelector('[data-action="make-ai-steps"]'), 'click', () => loadCartonSteps(ctx));
  listen(root.querySelector('[data-action="make-concept-steps"]'), 'click', () => rewriteConceptSteps(ctx));
  listen(root.querySelector('[data-action="make-save-carton"]'), 'click', () => {
    const saved = ctx.store.saveSnapshot('制作完成');
    if (saved) toast(`已存版本「${saved.label}」。`, 'success');
  });
  listen(root.querySelector('[data-action="make-save-concept"]'), 'click', () => {
    const saved = ctx.conceptStore.saveVersion('制作完成');
    if (saved) toast(`已存版本「${saved.label}」。`, 'success');
  });
  return () => listen.destroy();
}
