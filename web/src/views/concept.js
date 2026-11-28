import { createBindings } from '../live-dom.js';
import { bindScene } from '../live-scene.js';
import { requestStatus } from '../request-status.js';
import {
  icon, siteHeader, esc, toast, openDialog, closeDialog, dateTimeText, timeText, replayEnter,
  workbenchSwitch, flowRail,
} from '../ui.js';
import {
  CONCEPT_COLORS, CONCEPT_LIMITS, conceptBounds, partAxisValue, partSizeLabel,
  resizeConcept, nudgeConceptPart, renameConceptPart, conceptDiff, round1,
} from '../concept-model.js';
import { editConcept, checkService } from '../api.js';
import { renderConcept3D } from '../concept-3d.js';

const MOBILE_QUERY = '(max-width: 1100px)';
const TABS = ['params', 'parts'];
const SHAPE_LABELS = { box: '板件', cylinder: '圆筒' };
const AXIS_TITLES = { x: '左右', y: '前后', z: '上下' };
const SIZE_TITLES = { length: '总长', width: '总宽', height: '总高' };
const DEFAULT_VIEW = { yaw: -0.66, pitch: 0.5, zoom: 1 };

function isMobile() {
  return typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches;
}

function mmText(value) {
  return `${round1(value)} mm`;
}

function selectedIdFor(concept, id) {
  if (concept.parts.some((part) => part.id === id)) return id;
  return concept.parts[0]?.id || null;
}

function swatch(part) {
  return CONCEPT_COLORS[part.color] || CONCEPT_COLORS.board;
}

function sourceBlock(concept) {
  const source = concept.source || {};
  return `<div class="concept-source">
    <span class="panel-kicker">灵感来源</span>
    <h3>${esc(source.ideaTitle || concept.title)}</h3>
    <p>${esc(source.summary || concept.summary)}</p>
    <a class="text-link" href="#/ideas">换一条方向 ${icon('arrow', 14)}</a>
  </div>`;
}

function partList(concept, selectedId) {
  return `<div class="concept-part-list">
    ${concept.parts.map((part) => `<button type="button" class="concept-part${part.id === selectedId ? ' is-active' : ''}" data-concept-select="${esc(part.id)}" aria-pressed="${part.id === selectedId}">
      <i class="concept-swatch" style="background:${swatch(part)}" aria-hidden="true"></i>
      <span class="concept-part-copy">
        <strong>${esc(part.name)}</strong>
        <small>${SHAPE_LABELS[part.shape] || '部件'} · ${partSizeLabel(part)}</small>
      </span>
    </button>`).join('')}
  </div>`;
}

function materialsBlock(concept) {
  if (!concept.materials.length) return '';
  return `<div class="ws-subhead"><span>需要准备</span><span>${concept.materials.length} 项</span></div>
    <ul class="mat-list concept-mats">
      ${concept.materials.map((item) => `<li class="mat-item">
        <span class="mat-icon">${icon('box', 18)}</span>
        <div class="mat-main">
          <strong>${esc(item.name)}${item.qty ? ` <span>× ${esc(item.qty)}</span>` : ''}</strong>
          <span>${esc(item.spec || '按实物尺寸核对')}</span>
        </div>
      </li>`).join('')}
    </ul>`;
}

function checksBlock(concept) {
  return `<div class="ws-subhead"><span>结构检查</span><span>${concept.checks.length} 条</span></div>
    ${concept.checks.length
      ? `<ul class="plain-list concept-checks">${concept.checks.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>`
      : '<p class="concept-muted">这个方案没有额外的结构提醒，下料前仍要按实物复核。</p>'}
    <div class="ws-subhead"><span>安全边界</span><span>开始前读一遍</span></div>
    <ul class="plain-list concept-safety">
      ${concept.safety.map((item) => `<li>${icon('alert', 13)} ${esc(item)}</li>`).join('')}
    </ul>`;
}

function leftPanel(concept, selectedId, locked) {
  return `<aside class="ws-left panel" aria-label="AI 方案信息">
    <div class="ws-panel-head">
      <div><span class="panel-kicker">AI 方案</span><h2>结构和材料</h2></div>
      <span class="panel-index">01</span>
    </div>
    ${sourceBlock(concept)}
    <div class="left-rule"></div>
    <div class="ws-subhead"><span>部件</span><span>点选后可在右侧微调</span></div>
    ${partList(concept, selectedId)}
    <div class="left-rule"></div>
    ${materialsBlock(concept)}
    <div class="left-rule"></div>
    ${checksBlock(concept)}
    <div class="concept-left-actions">
      <button class="btn btn-small btn-outline" type="button" data-action="concept-versions">${icon('save', 15)} 版本与恢复</button>
      <button class="btn btn-small btn-quiet" type="button" data-action="concept-save-version"${locked ? ' disabled' : ''}>${icon('plus', 15)} 存当前版本</button>
    </div>
  </aside>`;
}

function diffLines(diff, limit = 5) {
  if (!diff || !diff.lines.length) return '<p class="diff-empty">部件与尺寸没有变化。</p>';
  const shown = diff.lines.slice(0, limit);
  return `<div class="diff-lines">
    ${shown.map((line) => `<div class="diff-line">
      <span class="diff-label">${esc(line.label)}</span>
      <span class="diff-before">${esc(line.before)}</span>
      <span class="diff-arrow">→</span>
      <span class="diff-after">${esc(line.after)}</span>
    </div>`).join('')}
    ${diff.lines.length > limit ? `<span class="diff-more">还有 ${diff.lines.length - limit} 项变化</span>` : ''}
  </div>`;
}

function selectedInfo(concept, selectedId, previewing) {
  const part = concept.parts.find((item) => item.id === selectedId);
  if (!part) return '';
  return `<div class="part-info">
    <div class="part-info-head">
      <span class="part-kicker">${previewing ? '改版中的部件' : '已选部件'}</span>
      <h3>${esc(part.name)}</h3>
      <span class="part-value">${partSizeLabel(part)}</span>
    </div>
    <p>${previewing
      ? '这是 AI 改版预览；应用后可以继续点选部件、改尺寸或让 AI 再调。'
      : '在 3D 里点选部件，右侧「部件」可以改名称、尺寸和位置。拖动画面只会旋转视角。'}</p>
  </div>`;
}

function changeStrip(ctx) {
  const last = ctx.conceptStore.lastChange;
  if (!last || !last.hasChanges || ctx.state.dismissedConceptChangeAt === last.at) return '';
  return `<div class="change-strip" role="status">
    <div class="change-head">
      <span class="change-tag">${icon('check', 13)} 已更新</span>
      <span class="change-label">${esc(last.label)} · ${timeText(last.at)}</span>
    </div>
    ${diffLines(last, 3)}
    <div class="change-actions">
      <a class="text-link" href="#/make?engine=concept">看制作步骤 ${icon('arrow', 14)}</a>
      <button class="text-link" type="button" data-action="concept-undo">${icon('undo', 14)} 撤销</button>
      <button class="icon-btn icon-btn-small" type="button" data-action="concept-dismiss-change" aria-label="收起变化提示">${icon('close', 14)}</button>
    </div>
  </div>`;
}

function centerPanel(concept, shown, proposal, selectedId, ctx) {
  const bounds = conceptBounds(shown);
  const previewing = Boolean(proposal);
  return `<section class="ws-center" aria-label="AI 3D 方案预览">
    <div class="preview-head">
      <div>
        <span class="panel-kicker">${previewing ? '改版预览' : '3D 方案'}</span>
        <h2>${previewing ? 'AI 改版还没应用' : '可旋转的结构'}</h2>
      </div>
      <div class="preview-head-tools">
        <div class="preview-meta">
          <span>${previewing ? '预览中' : '参数实时渲染'}</span>
          <span class="drag-hint" aria-live="polite"></span>
        </div>
      </div>
    </div>
    ${previewing ? `<div class="preview-note">
      ${icon('eye', 15)} 正在预览 AI 改版，尚未应用。旋转查看后，应用或放弃再继续手动调整。
    </div>` : ''}
    <div class="preview-host preview-host-3d${previewing ? ' is-previewing' : ''}">
      <canvas data-concept-canvas tabindex="0" role="img" aria-label="${esc(shown.title)} 的 3D 结构预览，可拖动旋转、滚轮缩放、点选部件"></canvas>
      <button class="view3d-fs" type="button" data-fs-toggle aria-pressed="false" aria-label="全屏查看 3D" title="全屏查看 3D">${icon('expand', 15)}</button>
      <span class="view3d-hint">拖动旋转 · 上拖仰视 · 滚轮缩放 · 点部件选中</span>
      <span class="view3d-dim">${mmText(bounds.L)} × ${mmText(bounds.W)} × ${mmText(bounds.H)} · ${shown.parts.length} 部件</span>
      <button class="btn btn-mini btn-outline view3d-reset" type="button" data-action="concept-reset-view">${icon('refresh', 13)} 重置视角</button>
    </div>
    <a class="btn btn-primary ws-next-panel" href="#/make?engine=concept">下一步：看制作步骤 ${icon('arrow', 16)}</a>
    <p class="view3d-note">${icon('info', 14)} 这不是照片重建：DeepSeek 返回部件、坐标和尺寸，浏览器按这些数据实时绘制；旋转和缩放不会修改方案。</p>
    ${selectedInfo(concept, selectedId, previewing)}
    ${proposal ? '' : changeStrip(ctx)}
  </section>`;
}

function sizeField(key, bounds, locked) {
  const limit = CONCEPT_LIMITS[key];
  const value = round1(bounds[limit.axis]);
  return `<label class="param-field concept-size-field" data-wrap="c-${key}">
    <span class="param-label">${SIZE_TITLES[key]}</span>
    <span class="input-shell">
      <input type="number" data-concept-size="${key}" value="${value}" min="${limit.min}" max="${limit.max}" step="${limit.step}" inputmode="decimal" aria-describedby="concept-error-${key}"${locked ? ' disabled' : ''}>
      <em>mm</em>
    </span>
    <span class="concept-size-steps">
      <button type="button" class="btn btn-mini btn-outline" data-concept-size-step="${key}:-10" aria-label="${SIZE_TITLES[key]}减少 10 毫米"${locked || value <= limit.min ? ' disabled' : ''}>−10</button>
      <button type="button" class="btn btn-mini btn-outline" data-concept-size-step="${key}:10" aria-label="${SIZE_TITLES[key]}增加 10 毫米"${locked || value >= limit.max ? ' disabled' : ''}>+10</button>
    </span>
    <small>${limit.min}–${limit.max} mm</small>
    <span class="param-error" id="concept-error-${key}" data-error-for="${key}" hidden></span>
  </label>`;
}

function paramsPanel(concept, bounds, locked) {
  return `<div class="params-panel">
    <div class="concept-ai-note">
      <span class="step-ai-badge">${icon('chat', 13)} DeepSeek 结构 · 程序校验</span>
      <p>改总长、总宽或总高时，所有部件沿这个方向一起缩放；单个部件的尺寸和位置在「部件」里微调。改完尺寸后，可以让 AI 按新结构重写步骤。</p>
    </div>
    <div class="param-grid">
      ${sizeField('length', bounds, locked)}
      ${sizeField('width', bounds, locked)}
      ${sizeField('height', bounds, locked)}
    </div>
    <div class="param-summary">
      <span>${concept.parts.length} 个部件</span>
      <span>${concept.steps.length} 步制作</span>
      <span>${concept.materials.length} 项材料</span>
    </div>
    <p class="concept-hint">${locked ? 'AI 改版预览中，先应用或放弃建议，再手动调整。' : '尺寸和结构在本地计算与校验；AI 只负责提出结构。'}</p>
  </div>`;
}

function partSizeRows(part, locked) {
  const axes = part.shape === 'box'
    ? [['x', '长'], ['y', '宽'], ['z', '高']]
    : [['x', '直径'], ['z', '高']];
  return axes.map(([axis, label]) => `<div class="concept-axis-row">
    <span class="concept-axis-label">${label}</span>
    <button class="btn btn-mini btn-outline" type="button" data-concept-part-size="${axis}:-5" aria-label="${label}减少 5 毫米"${locked ? ' disabled' : ''}>−5</button>
    <span class="concept-axis-value">${mmText(partAxisValue(part, axis))}</span>
    <button class="btn btn-mini btn-outline" type="button" data-concept-part-size="${axis}:5" aria-label="${label}增加 5 毫米"${locked ? ' disabled' : ''}>+5</button>
  </div>`).join('');
}

function partMoveRows(part, locked) {
  return ['x', 'y', 'z'].map((axis) => {
    const index = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
    const blockedDown = axis === 'z' && part.at[2] <= 0;
    return `<div class="concept-axis-row">
      <span class="concept-axis-label">${AXIS_TITLES[axis]}</span>
      <button class="btn btn-mini btn-outline" type="button" data-concept-part-move="${axis}:-5" aria-label="向${AXIS_TITLES[axis]}负方向移动 5 毫米"${locked || blockedDown ? ' disabled' : ''}>−5</button>
      <span class="concept-axis-value">${mmText(part.at[index])}</span>
      <button class="btn btn-mini btn-outline" type="button" data-concept-part-move="${axis}:5" aria-label="向${AXIS_TITLES[axis]}正方向移动 5 毫米"${locked ? ' disabled' : ''}>+5</button>
    </div>`;
  }).join('');
}

function selectedPart(concept, selectedId) {
  return concept.parts.find((part) => part.id === selectedId) || concept.parts[0] || null;
}

function partsPanel(concept, selectedId, locked) {
  const part = selectedPart(concept, selectedId);
  if (!part) return '<p class="concept-muted">这个方案没有可选部件。</p>';
  return `<div class="params-panel concept-parts-panel">
    <label class="field concept-part-select">
      <span class="field-label">编辑哪个部件</span>
      <select data-concept-part-select${locked ? ' disabled' : ''}>
        ${concept.parts.map((item) => `<option value="${esc(item.id)}"${item.id === part.id ? ' selected' : ''}>${esc(item.name)} · ${SHAPE_LABELS[item.shape]}</option>`).join('')}
      </select>
    </label>
    <label class="field concept-part-name">
      <span class="field-label">部件名称</span>
      <input type="text" data-concept-name maxlength="24" value="${esc(part.name)}"${locked ? ' disabled' : ''}>
    </label>
    <div class="concept-editor-summary">
      <span class="concept-swatch" style="background:${swatch(part)}" aria-hidden="true"></span>
      <span>${SHAPE_LABELS[part.shape]} · ${partSizeLabel(part)}</span>
    </div>
    <div class="ws-subhead"><span>尺寸</span><span>每次 5 mm</span></div>
    <div class="concept-axis-list">${partSizeRows(part, locked)}</div>
    <div class="ws-subhead"><span>位置</span><span>相对桌面中心</span></div>
    <div class="concept-axis-list">${partMoveRows(part, locked)}</div>
    <p class="concept-hint">${
      part.shape === 'cylinder'
        ? '圆筒的「直径」同时控制两个水平方向；高度单独调整。'
        : '位置和尺寸都由本地程序限制在可探索范围内；改动后会标记步骤文案待更新。'
    }</p>
  </div>`;
}

function stepsPanel(concept, progress, locked) {
  const steps = concept.steps;
  const done = steps.filter((step) => progress?.[step.id]).length;
  const percent = Math.round((done / Math.max(1, steps.length)) * 100);
  return `<div class="steps-panel">
    <div class="step-progress">
      <div class="progress-copy"><strong>${done} / ${steps.length} 步</strong><span>${percent}%</span></div>
      <div class="progress-bar"><span style="width:${percent}%"></span></div>
    </div>
    ${concept.stepsStale ? `<div class="concept-stale">
      ${icon('alert', 15)}
      <div><strong>结构已经改过</strong><p>下面的步骤文案还是上一版。可以让 AI 按新尺寸重写，部件不变。</p></div>
      <button class="btn btn-mini btn-primary" type="button" data-action="concept-rewrite-steps"${locked ? ' disabled' : ''}>重写步骤</button>
    </div>` : ''}
    <ol class="step-list">
      ${steps.map((step, index) => {
        const isDone = Boolean(progress?.[step.id]);
        return `<li class="step-item${isDone ? ' is-done' : ''}">
          <label class="step-check">
            <input type="checkbox" data-concept-step="${esc(step.id)}"${isDone ? ' checked' : ''}>
            <span class="step-box">${icon('check', 12)}</span>
          </label>
          <div class="step-copy">
            <div class="step-title"><span>${String(index + 1).padStart(2, '0')}</span><h4>${esc(step.title)}</h4><span class="step-ai-mark">DeepSeek</span></div>
            <p>${esc(step.body)}</p>
            ${step.check ? `<p class="step-verify"><span>验收</span>${esc(step.check)}</p>` : ''}
          </div>
        </li>`;
      }).join('')}
    </ol>
    ${done === steps.length ? `<div class="make-done">
      ${icon('check', 20)}
      <div><strong>步骤都勾完了。</strong><p>把这个结构存成版本，下次可以直接恢复。</p></div>
      <button class="btn btn-small btn-primary" type="button" data-action="concept-save-version">存一个版本</button>
    </div>` : ''}
  </div>`;
}

function rightPanel(concept, bounds, selectedId, locked, tab) {
  return `<aside class="ws-right panel" aria-label="AI 方案参数与部件">
    <div class="right-tabs" role="tablist" aria-label="方案面板">
      ${[['params', '参数'], ['parts', '部件']].map(([id, label]) => `<button type="button" role="tab" data-concept-tab="${id}" class="${tab === id ? 'is-active' : ''}" aria-selected="${tab === id ? 'true' : 'false'}">${label}</button>`).join('')}
    </div>
    <div class="right-content" data-scroll-preserve="concept-right">
      <div data-tab-panel="params"${tab === 'params' ? '' : ' hidden'}>${paramsPanel(concept, bounds, locked)}</div>
      <div data-tab-panel="parts"${tab === 'parts' ? '' : ' hidden'}>${partsPanel(concept, selectedId, locked)}</div>
    </div>
  </aside>`;
}

function proposalCard(ctx, concept, proposal, assistant) {
  if (assistant) {
    return `<div class="assistant-card">
      <div class="assistant-head">
        <span class="assistant-badge">${icon('chat', 15)} ${assistant.source === 'ai-error' ? 'AI 改版失败' : '提示'}</span>
        <button class="icon-btn icon-btn-small" type="button" data-action="concept-dismiss-assistant" aria-label="关闭提示">${icon('close', 14)}</button>
      </div>
      <p>${esc(assistant.text)}</p>
    </div>`;
  }
  if (!proposal) return '';
  const stale = proposal.baseRevision !== ctx.conceptStore.revision;
  const diff = proposal.diff || { lines: [], hasChanges: false };
  return `<div class="proposal-card">
    <div class="proposal-head">
      <div>
        <span class="proposal-tag">${icon('chat', 14)} ${esc(proposal.model || 'DeepSeek')} 改版 · 未应用</span>
        <h3>${esc(proposal.instruction)}</h3>
      </div>
      <button class="icon-btn icon-btn-small" type="button" data-action="concept-discard-proposal" aria-label="放弃改版">${icon('close', 14)}</button>
    </div>
    <p class="proposal-explain">${esc(proposal.explanation)}</p>
    ${stale ? `<p class="proposal-stale">${icon('alert', 15)} 方案在你等待时已经变化，这条改版已过期。请重新输入。</p>` : ''}
    ${!stale && diff.hasChanges ? diffLines(diff, 6) : ''}
    ${!stale && !diff.hasChanges ? '<p class="diff-empty">部件和尺寸没有变化，这次只更新了步骤或说明。</p>' : ''}
    ${!stale ? `<div class="proposal-checks">
      <span class="proposal-check is-ok">${icon('check', 14)} 部件数量、尺寸范围和材料通过程序校验</span>
      <span class="proposal-check">${icon('info', 14)} ${proposal.concept.parts.length} 个部件 · ${proposal.concept.steps.length} 步</span>
    </div>` : ''}
    <div class="proposal-actions">
      ${!stale ? `<button class="btn btn-primary btn-small" type="button" data-action="concept-apply-proposal">应用到方案 ${icon('arrow', 15)}</button>` : ''}
      <button class="btn btn-quiet btn-small" type="button" data-action="concept-discard-proposal">${stale ? '知道了' : '先不应用'}</button>
    </div>
    <p class="proposal-hint">应用后仍可撤销；3D 会按新结构立即重绘。</p>
  </div>`;
}

function composer(ctx, locked) {
  const busy = ctx.state.conceptBusy;
  const serviced = ctx.state.aiService;
  const modeText = !serviced
    ? '正在检查 AI 服务…'
    : serviced.online && serviced.concept
      ? 'DeepSeek 提出结构 · 程序校验尺寸'
      : serviced.online
        ? '在线服务未配置结构生成'
        : '在线服务未接通，暂时不能改结构';
  return `<div class="composer-wrap composer-top">
    <form class="composer" data-concept-composer>
      <div class="composer-ai-line">
        <span class="ai-badge">${icon('chat', 13)} ${serviced?.online && serviced?.concept ? 'DeepSeek 在线结构助手' : 'AI 结构助手'}</span>
        <span>描述结构改动，AI 出改版，程序校验后再应用</span>
      </div>
      <div class="composer-head">
        <span class="composer-title">${icon('chat', 17)} 用一句话改这个 AI 方案</span>
        <span class="composer-mode" id="concept-composer-mode" data-tone="${serviced?.online && serviced?.concept ? 'ok' : serviced ? 'muted' : 'pending'}">${modeText}</span>
      </div>
      <div class="composer-row">
        <textarea name="instruction" rows="1" maxlength="300" placeholder="例如：把笔筒加高 20 mm，左侧再隔一个浅格"${busy || locked ? ' disabled' : ''}>${esc(ctx.state.conceptDraft || '')}</textarea>
        <button class="composer-send" type="submit"${busy || locked ? ' disabled' : ''} aria-label="生成改版建议">
          ${busy ? '<span class="spinner-dot"></span>' : icon('arrow', 19)}
        </button>
      </div>
      <div class="composer-foot">
        <div class="prompt-chips">
          <button type="button" class="prompt-chip is-ai" data-concept-prompt="把最高的圆筒加高 20 mm，其他部件保持不变">加高笔筒</button>
          <button type="button" class="prompt-chip is-ai" data-concept-prompt="在不改变总尺寸的前提下，再加一个浅格">加一个浅格</button>
          <button type="button" class="prompt-chip is-ai" data-concept-prompt="让结构更稳，不依赖胶水，必要时调整底板">让它更稳</button>
          <button type="button" class="prompt-chip" data-concept-prompt="按现在的部件和尺寸重写制作步骤，保持结构不变" data-concept-focus="steps">只重写步骤</button>
        </div>
        ${busy ? requestStatus({title:'正在生成改版建议',detail:'当前结构不变，返回后由你预览并应用。',startedAt:ctx.state.conceptRequestStartedAt}) : '<span class="composer-note">先看改版预览，再应用；不会自动改。</span>'}
      </div>
    </form>
  </div>`;
}

function mobileTabs(ctx, steps) {
  const tabs = [
    ['materials', '材料', 'box'],
    ['design', '设计', 'layers'],
    ['make', `制作 · ${steps}步`, 'knife'],
  ];
  return `<nav class="mobile-tabs" aria-label="AI 方案台视图">
    ${tabs.map(([id, label, iconName]) => `<button type="button" data-concept-mobile="${id}" class="${ctx.state.conceptMobileView === id ? 'is-active' : ''}${id === 'make' ? ' is-next' : ''}" aria-current="${ctx.state.conceptMobileView === id ? 'page' : 'false'}">
      ${icon(iconName, 20)}<span>${label}</span>
    </button>`).join('')}
  </nav>`;
}

export function renderConcept(ctx) {
  const concept = ctx.conceptStore.concept;
  const cartonPresent = Boolean(ctx.store.project?.material?.carton?.present);
  if (!concept) {
    return `${siteHeader({ current: 'workshop' })}
    <main class="page">
      ${workbenchSwitch('concept', { cartonPresent, hasConcept: false })}
      <div class="empty-panel panel">
        <div class="empty-state">
          <span class="empty-icon">${icon('layers', 28)}</span>
          <h3>还没有 AI 方案</h3>
          <p>先去材料页用文字或照片建一个近似模型，再让 DeepSeek 按这份模型生成 3D 结构、部件尺寸和制作步骤。</p>
          <div class="inline-actions">
            <a class="btn btn-primary" href="#/materials">去建模材料 ${icon('arrow', 16)}</a>
            <a class="btn btn-outline" href="#/ideas">直接看灵感</a>
            ${cartonPresent
              ? `<a class="btn btn-quiet" href="#/workshop?engine=carton">纸盒分隔模板</a>`
              : ''}
          </div>
        </div>
      </div>
    </main>`;
  }

  if (!TABS.includes(ctx.state.conceptTab)) ctx.state.conceptTab = 'params';
  if (!['materials', 'design', 'make'].includes(ctx.state.conceptMobileView)) {
    ctx.state.conceptMobileView = 'design';
  }
  if (!ctx.state.conceptView3d) ctx.state.conceptView3d = { ...DEFAULT_VIEW };

  const proposal = ctx.state.conceptProposal;
  const assistant = ctx.state.conceptAssistant;
  const locked = Boolean(proposal) || ctx.state.conceptBusy;
  const selectedId = proposal ? null : selectedIdFor(concept, ctx.state.conceptSelection);
  if (!proposal) ctx.state.conceptSelection = selectedId;
  const bounds = conceptBounds(concept);
  const shown = proposal?.concept || concept;
  const statusTone = concept.stepsStale ? 'warn' : 'ok';
  const statusLabel = concept.stepsStale ? '结构已改 · 步骤待更新' : 'AI 结构 · 可继续修改';
  const headerActions = `<button class="btn btn-small btn-quiet" type="button" data-action="concept-undo"${ctx.conceptStore.canUndo() ? '' : ' disabled'} title="撤销上一步（Ctrl+Z）">${icon('undo', 16)}<span class="btn-label">撤销</span></button>
    <button class="btn btn-small btn-outline ws-archive-button" type="button" data-action="concept-versions" title="查看已保存的方案版本" aria-label="查看版本">${icon('save', 16)}<span class="btn-label">查看版本</span></button>`;

  return `${siteHeader({ current: 'workshop', actions: headerActions })}
  <main class="ws-shell" data-mobile-view="${esc(ctx.state.conceptMobileView)}">
    ${workbenchSwitch('concept', { cartonPresent, hasConcept: true })}
    ${flowRail(3)}
    <div class="ws-titlebar">
      <div class="ws-title">
        <p class="eyebrow">AI 自由建模 · DeepSeek 结构生成 · ${esc(concept.source?.model || 'deepseek-chat')}</p>
        <h1>${esc(concept.title)}</h1>
        <div class="ws-meta">
          <span>修订 ${ctx.conceptStore.revision}</span>
          <span>${ctx.conceptStore.savedAt ? `已自动保存 ${timeText(ctx.conceptStore.savedAt)}` : '尚未保存'}</span>
          <button class="btn btn-mini btn-outline ws-save-mobile" type="button" data-action="concept-save-version"${locked ? ' disabled' : ''}>${icon('save', 13)} 存版本</button>
          <span>${concept.parts.length} 个部件 · ${mmText(bounds.L)} × ${mmText(bounds.W)} × ${mmText(bounds.H)}</span>
          ${cartonPresent ? `<a class="ws-jump" href="#/workshop?engine=carton">${icon('box', 12)} 纸盒分隔模板</a>` : ''}
          <a class="ws-jump" href="#/make?engine=concept">${icon('knife', 12)} 制作单 · ${concept.steps.length} 步</a>
        </div>
      </div>
      <div class="ws-status">
        <span class="status status-${statusTone}"><span class="status-dot" aria-hidden="true"></span>${statusLabel}</span>
        <p>${concept.stepsStale ? '可以让 AI 按新结构重写步骤。' : '3D 由结构化参数实时绘制，可旋转、缩放、点选部件。'}</p>
      </div>
    </div>
    ${!ctx.conceptStore.storage ? `<div class="ws-banner is-warn">${icon('alert', 16)} 浏览器未提供本机存储，刷新后方案可能丢失。请先存一个版本。</div>` : ''}
    ${ctx.conceptStore.storageError ? `<div class="ws-banner is-warn">${icon('alert', 16)} ${esc(ctx.conceptStore.storageError)}</div>` : ''}
    ${concept.stepsStale && !proposal ? `<div class="ws-banner is-soft">
      ${icon('info', 16)} <span>结构已经改过，步骤文案还是上一版。可以让 AI 按现在的部件和尺寸重写。</span>
      <button class="btn btn-mini btn-outline" type="button" data-action="concept-rewrite-steps">重写步骤</button>
    </div>` : ''}
    ${proposal ? `<div class="ws-banner is-soft">${icon('eye', 16)} 正在预览 AI 改版，尚未应用；应用或放弃后才能继续手动编辑。</div>` : ''}

    ${composer(ctx, locked)}
    <div class="concept-scroll-cue" data-concept-scroll-cue aria-hidden="true">
      <span>下滑查看 3D 模型</span>
      ${icon('down', 15)}
    </div>

    <div class="ws-grid">
      ${leftPanel(concept, selectedId, locked)}
      ${centerPanel(concept, shown, proposal, selectedId, ctx)}
      ${rightPanel(concept, bounds, selectedId, locked, ctx.state.conceptTab)}
    </div>

    <div class="proposal-zone">${proposalCard(ctx, concept, proposal, assistant)}</div>
    ${mobileTabs(ctx, concept.steps.length)}
  </main>`;
}

function normalizeStateSelection(ctx) {
  const concept = ctx.conceptStore.concept;
  if (!concept) return;
  ctx.state.conceptSelection = selectedIdFor(concept, ctx.state.conceptSelection);
}

function clearTransient(ctx) {
  ctx.state.conceptProposal = null;
  ctx.state.conceptAssistant = null;
  ctx.state.dismissedConceptChangeAt = null;
}

function doUndo(ctx) {
  if (!ctx.conceptStore.undo()) {
    toast('没有可撤销的修改。', 'info');
    return;
  }
  clearTransient(ctx);
  normalizeStateSelection(ctx);
  ctx.refresh();
  toast('已撤销上一步修改。', 'info');
}

function showSizeError(input, message) {
  const wrap = input.closest('[data-wrap]');
  const err = wrap?.querySelector('[data-error-for]');
  if (err) {
    err.textContent = message;
    err.hidden = false;
  }
  input.setAttribute('aria-invalid', 'true');
  wrap?.classList.add('has-error');
}

function clearSizeError(input) {
  const wrap = input.closest('[data-wrap]');
  const err = wrap?.querySelector('[data-error-for]');
  if (err) {
    err.textContent = '';
    err.hidden = true;
  }
  input.removeAttribute('aria-invalid');
  wrap?.classList.remove('has-error');
}

function applyResize(ctx, key, value, input = null) {
  const concept = ctx.conceptStore.concept;
  if (!concept || ctx.state.conceptProposal) return;
  const limit = CONCEPT_LIMITS[key];
  const current = round1(conceptBounds(concept)[limit.axis]);
  const target = round1(Number(value));
  if (!Number.isFinite(target)) {
    if (input) showSizeError(input, '请输入一个数字。');
    return;
  }
  if (Math.abs(target - current) < 0.05) return;
  try {
    const next = resizeConcept(concept, key, target);
    ctx.conceptStore.commit(next, { label: `${SIZE_TITLES[key]}改为 ${mmText(conceptBounds(next)[limit.axis])}` });
    clearTransient(ctx);
    normalizeStateSelection(ctx);
    ctx.refresh();
  } catch (error) {
    if (input) showSizeError(input, error?.message || '这个尺寸不在可探索范围内。');
    else toast(error?.message || '这个尺寸不在可探索范围内。', 'error');
  }
}

function applyPartSize(ctx, axis, delta) {
  const concept = ctx.conceptStore.concept;
  const id = ctx.state.conceptSelection;
  if (!concept || !id || ctx.state.conceptProposal) return;
  const part = concept.parts.find((item) => item.id === id);
  if (!part) return;
  try {
    const next = nudgeConceptPart(concept, id, { axis, sizeDelta: delta });
    ctx.conceptStore.commit(next, { label: `${part.name}${delta > 0 ? '加大' : '缩小'} ${Math.abs(delta)} mm` });
    clearTransient(ctx);
    ctx.refresh();
  } catch (error) {
    toast(error?.message || '这个部件不能继续调整。', 'error');
  }
}

function applyPartMove(ctx, axis, delta) {
  const concept = ctx.conceptStore.concept;
  const id = ctx.state.conceptSelection;
  if (!concept || !id || ctx.state.conceptProposal) return;
  const part = concept.parts.find((item) => item.id === id);
  if (!part) return;
  try {
    const next = nudgeConceptPart(concept, id, { axis, moveDelta: delta });
    ctx.conceptStore.commit(next, { label: `${part.name}向${AXIS_TITLES[axis]}移动 ${Math.abs(delta)} mm` });
    clearTransient(ctx);
    ctx.refresh();
  } catch (error) {
    toast(error?.message || '这个部件不能继续移动。', 'error');
  }
}

function applyRename(ctx, input) {
  const concept = ctx.conceptStore.concept;
  const id = ctx.state.conceptSelection;
  if (!concept || !id || ctx.state.conceptProposal) return;
  try {
    const next = renameConceptPart(concept, id, input.value);
    const renamed = next.parts.find((part) => part.id === id);
    ctx.conceptStore.commit(next, { label: `部件改名为「${renamed?.name || input.value}」` });
    clearTransient(ctx);
    ctx.refresh();
  } catch (error) {
    toast(error?.message || '部件名至少两个字。', 'error');
    input.value = concept.parts.find((part) => part.id === id)?.name || '';
  }
}

function saveVersion(ctx, label = '') {
  const concept = ctx.conceptStore.concept;
  if (!concept) return;
  const bounds = conceptBounds(concept);
  const fallback = `${concept.parts.length} 部件 · ${round1(bounds.L)}×${round1(bounds.W)}×${round1(bounds.H)}`;
  const saved = ctx.conceptStore.saveVersion(label || fallback);
  if (saved) toast(`已存版本「${saved.label}」。`, 'success');
}

function openVersions(ctx) {
  const concept = ctx.conceptStore.concept;
  if (!concept) return;
  const bounds = conceptBounds(concept);
  const defaultLabel = `${concept.parts.length} 部件 · ${round1(bounds.L)}×${round1(bounds.W)}×${round1(bounds.H)}`;
  const list = ctx.conceptStore.versions.map((version) => {
    const vb = conceptBounds(version.concept);
    return `<li class="snapshot-item">
      <div class="snapshot-main">
        <strong>${esc(version.label)}</strong>
        <span>${dateTimeText(version.createdAt)} · ${version.concept.parts.length} 部件 · ${round1(vb.L)}×${round1(vb.W)}×${round1(vb.H)} mm</span>
      </div>
      <div class="snapshot-actions">
        <button class="btn btn-mini btn-primary" type="button" data-version-restore="${version.id}">恢复</button>
      </div>
    </li>`;
  }).join('');

  openDialog(`<div class="dialog-head">
      <h2>AI 方案版本</h2>
      <button class="icon-btn" type="button" data-close aria-label="关闭">${icon('close', 18)}</button>
    </div>
    <p class="dialog-copy">方案随时自动保存。这里可以额外存版本，最多保留 8 个；恢复后仍可撤销。</p>
    <div class="snapshot-save">
      <label class="field">
        <span class="field-label">这次版本叫什么</span>
        <input id="concept-version-label" type="text" maxlength="40" value="${esc(defaultLabel)}">
      </label>
      <button class="btn btn-primary btn-small" type="button" data-version-save>保存当前版本</button>
    </div>
    <ul class="snapshot-list">${list || '<li class="snapshot-empty">还没有存过版本。改出一个满意的结构后，再存一个。</li>'}</ul>
    <div class="dialog-actions">
      <button class="btn btn-ghost" type="button" data-close>关闭</button>
      <button class="btn btn-outline" type="button" data-version-origin>恢复 AI 初始结构</button>
    </div>
    <p class="dialog-foot">恢复会替换当前的部件、尺寸和步骤，仍可用撤销回退。</p>`, {
    label: 'AI 方案版本',
    onMount(dialog) {
      const input = dialog.querySelector('#concept-version-label');
      const save = () => {
        saveVersion(ctx, input?.value.trim() || '');
        closeDialog();
      };
      dialog.querySelector('[data-version-save]')?.addEventListener('click', save);
      input?.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          save();
        }
      });
      dialog.querySelectorAll('[data-version-restore]').forEach((button) => {
        button.addEventListener('click', () => {
          if (!ctx.conceptStore.restoreVersion(button.dataset.versionRestore)) {
            toast('恢复失败，请重试。', 'error');
            return;
          }
          clearTransient(ctx);
          normalizeStateSelection(ctx);
          closeDialog();
          ctx.refresh();
          toast('已恢复这个版本，可撤销。', 'success');
        });
      });
      dialog.querySelector('[data-version-origin]')?.addEventListener('click', () => {
        if (!ctx.conceptStore.resetToOrigin()) return;
        clearTransient(ctx);
        normalizeStateSelection(ctx);
        closeDialog();
        ctx.refresh();
        toast('已恢复 AI 初始结构，可撤销。', 'success');
      });
    },
  });
}

function showSteps(ctx) {
  ctx.navigate('#/make?engine=concept');
}

async function submitEdit(ctx, text, { focus = 'concept' } = {}) {
  const concept = ctx.conceptStore.concept;
  const instruction = String(text || '').trim();
  if (!concept || !instruction || ctx.state.conceptBusy) return;
  if (ctx.state.conceptProposal) {
    toast('先应用或放弃当前的改版建议。', 'info');
    return;
  }
  const baseRevision = ctx.conceptStore.revision;
  ctx.state.conceptBusy = true;
  ctx.state.conceptRequestStartedAt = Date.now();
  ctx.state.conceptAssistant = null;
  ctx.state.conceptDraft = instruction;
  ctx.refresh();
  try {
    const data = await editConcept({ concept, instruction, focus });
    if (ctx.conceptStore.revision !== baseRevision) {
      ctx.state.conceptBusy = false;
      ctx.state.conceptAssistant = {
        source: 'ai-error',
        text: '方案在你等待回复时已经变化，这次改版已丢弃。请重新输入。',
      };
      ctx.refresh();
      return;
    }
    ctx.state.conceptBusy = false;
    ctx.state.conceptProposal = {
      concept: data.concept,
      explanation: data.explanation,
      model: data.model,
      instruction,
      focus,
      baseRevision,
      diff: conceptDiff(concept, data.concept),
    };
    ctx.state.conceptDraft = '';
    ctx.refresh();
    requestAnimationFrame(() => {
      document.querySelector('.proposal-zone')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  } catch (error) {
    ctx.state.conceptBusy = false;
    ctx.state.conceptAssistant = {
      source: 'ai-error',
      text: `${error?.message || 'AI 改版暂时不可用。'} 当前结构没有改变，可以换一种说法或继续手动调整。`,
    };
    ctx.refresh();
  }
}

function applyProposal(ctx) {
  const proposal = ctx.state.conceptProposal;
  const concept = ctx.conceptStore.concept;
  if (!proposal || !concept) return;
  if (proposal.baseRevision !== ctx.conceptStore.revision) {
    toast('方案已经变化，这条改版已过期。', 'error');
    ctx.state.conceptProposal = null;
    ctx.refresh();
    return;
  }
  const label = proposal.instruction ? `应用：${proposal.instruction.slice(0, 24)}` : '应用 AI 改版';
  ctx.conceptStore.commit(proposal.concept, { label });
  ctx.state.conceptProposal = null;
  ctx.state.conceptAssistant = null;
  ctx.state.conceptDraft = '';
  normalizeStateSelection(ctx);
  ctx.refresh();
  toast('已应用到 AI 方案，可撤销。', 'success');
}

function switchMobileTab(root, view) {
  const shell = root.querySelector('.ws-shell');
  if (shell) shell.dataset.mobileView = view;
  root.querySelectorAll('[data-concept-mobile]').forEach((button) => {
    const active = button.dataset.conceptMobile === view;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-current', active ? 'page' : 'false');
  });
  const pane = view === 'materials' ? root.querySelector('.ws-left') : root.querySelector('.ws-center');
  replayEnter(pane, 'pane-enter');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function updateTabs(root, tab) {
  root.querySelectorAll('[data-concept-tab]').forEach((button) => {
    const active = button.dataset.conceptTab === tab;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  root.querySelectorAll('[data-tab-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.tabPanel !== tab;
  });
  replayEnter(root.querySelector(`[data-tab-panel="${tab}"]`), 'panel-enter');
  const content = root.querySelector('.right-content');
  if (content) content.scrollTop = 0;
}

export function bindConcept(root, ctx) {
  if (!ctx.conceptStore.concept) return () => {};
  const cleanups = [];
  const listen = createBindings();
  cleanups.push(() => listen.destroy());
  const on = (selector, event, handler) => {
    root.querySelectorAll(selector).forEach((element) => listen(element, event, handler));
  };

  on('[data-action="concept-undo"]', 'click', () => doUndo(ctx));
  on('[data-action="concept-versions"]', 'click', () => openVersions(ctx));
  on('[data-action="concept-save-version"]', 'click', () => saveVersion(ctx));
  on('[data-action="concept-view-steps"]', 'click', () => showSteps(ctx));
  on('[data-action="concept-dismiss-change"]', 'click', () => {
    ctx.state.dismissedConceptChangeAt = ctx.conceptStore.lastChange?.at || Date.now();
    ctx.refresh();
  });
  on('[data-action="concept-dismiss-assistant"]', 'click', () => {
    ctx.state.conceptAssistant = null;
    ctx.refresh();
  });
  on('[data-action="concept-discard-proposal"]', 'click', () => {
    ctx.state.conceptProposal = null;
    ctx.refresh();
  });
  on('[data-action="concept-apply-proposal"]', 'click', () => applyProposal(ctx));
  on('[data-action="concept-rewrite-steps"]', 'click', () => {
    submitEdit(ctx, '按现在的部件和尺寸重写制作步骤，保持结构不变。', { focus: 'steps' });
  });
  on('[data-action="concept-reset-view"]', 'click', () => {
    ctx.state.conceptView3d.reset = true;
    ctx.refresh();
  });

  root.querySelectorAll('[data-concept-tab]').forEach((button) => {
    listen(button, 'click', () => {
      ctx.state.conceptTab = button.dataset.conceptTab;
      updateTabs(root, ctx.state.conceptTab);
    });
  });

  root.querySelectorAll('[data-concept-mobile]').forEach((button) => {
    listen(button, 'click', () => {
      if (button.dataset.conceptMobile === 'make') {
        ctx.navigate('#/make?engine=concept');
        return;
      }
      ctx.state.conceptMobileView = button.dataset.conceptMobile;
      switchMobileTab(root, ctx.state.conceptMobileView);
    });
  });

  root.querySelectorAll('[data-concept-size]').forEach((input) => {
    const handler = () => applyResize(ctx, input.dataset.conceptSize, input.value, input);
    listen.liveNumber(input, handler);
    listen(input, 'change', handler);
    listen(input, 'keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        handler();
        input.blur();
      }
    });
  });

  root.querySelectorAll('[data-concept-size-step]').forEach((button) => {
    listen(button, 'click', () => {
      const [key, delta] = button.dataset.conceptSizeStep.split(':');
      const concept = ctx.conceptStore.concept;
      if (!concept) return;
      const limit = CONCEPT_LIMITS[key];
      const current = conceptBounds(concept)[limit.axis];
      const target = Math.min(limit.max, Math.max(limit.min, round1(current + Number(delta))));
      if (target === round1(current)) return;
      applyResize(ctx, key, target);
    });
  });

  root.querySelectorAll('[data-concept-select]').forEach((button) => {
    listen(button, 'click', () => {
      if (ctx.state.conceptProposal) return;
      const id = button.dataset.conceptSelect;
      if (id === ctx.state.conceptSelection) return;
      ctx.state.conceptSelection = id;
      ctx.refresh();
    });
  });

  const partSelect = root.querySelector('[data-concept-part-select]');
  listen(partSelect, 'change', () => {
    if (ctx.state.conceptProposal) return;
    ctx.state.conceptSelection = partSelect.value;
    ctx.refresh();
  });

  const nameInput = root.querySelector('[data-concept-name]');
  listen(nameInput, 'change', () => applyRename(ctx, nameInput));

  root.querySelectorAll('[data-concept-part-size]').forEach((button) => {
    listen(button, 'click', () => {
      const [axis, delta] = button.dataset.conceptPartSize.split(':');
      applyPartSize(ctx, axis, Number(delta));
    });
  });

  root.querySelectorAll('[data-concept-part-move]').forEach((button) => {
    listen(button, 'click', () => {
      const [axis, delta] = button.dataset.conceptPartMove.split(':');
      applyPartMove(ctx, axis, Number(delta));
    });
  });

  root.querySelectorAll('input[data-concept-step]').forEach((input) => {
    listen(input, 'change', () => {
      ctx.conceptStore.updateProgress(input.dataset.conceptStep, input.checked);
      ctx.refresh();
    });
  });

  const form = root.querySelector('[data-concept-composer]');
  if (form) {
    const input = form.querySelector('textarea');
    listen(input, 'input', () => {
      ctx.state.conceptDraft = input.value;
    });
    listen(form, 'submit', (event) => {
      event.preventDefault();
      submitEdit(ctx, input?.value || '');
    });
    listen(input, 'keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        form.requestSubmit();
      }
    });
    form.querySelectorAll('[data-concept-prompt]').forEach((button) => {
      listen(button, 'click', () => {
        const text = button.dataset.conceptPrompt;
        if (input) input.value = text;
        submitEdit(ctx, text, { focus: button.dataset.conceptFocus === 'steps' ? 'steps' : 'concept' });
      });
    });
    cleanups.push(() => {});
  }

  const canvas = root.querySelector('[data-concept-canvas]');
  if (canvas) {
    const shown = ctx.state.conceptProposal?.concept || ctx.conceptStore.concept;
    const options = {
      selectedId: ctx.state.conceptProposal ? null : ctx.state.conceptSelection,
      interactive: true,
      view: ctx.state.conceptView3d ||= {},
      onSelect: (id) => {
        if (ctx.state.conceptProposal) return;
        if (id === ctx.state.conceptSelection) return;
        ctx.state.conceptSelection = id;
        ctx.refresh();
      },
    };
    const scene = bindScene(canvas, root.querySelector('.preview-host-3d'),
      () => renderConcept3D(canvas, shown, options),
      (controller) => controller.update(shown, {
        ...options, reset: ctx.state.conceptView3d.reset,
      }), ctx.conceptStore.lastChange);
    delete ctx.state.conceptView3d.reset;
    cleanups.push(scene.destroy);
  }

  const cue = root.querySelector('[data-concept-scroll-cue]');
  const cueHost = root.querySelector('.preview-host-3d');
  if (cue && cueHost && typeof IntersectionObserver === 'function') {
    const cueObserver = new IntersectionObserver(([entry]) => {
      cue.classList.toggle('is-hidden', entry.isIntersecting);
    }, { threshold: 0.15 });
    cueObserver.observe(cueHost);
    cleanups.push(() => cueObserver.disconnect());
  }

  const serviceEl = root.querySelector('#concept-composer-mode');
  if (serviceEl) {
    checkService().then((service) => {
      ctx.state.aiService = service;
      if (!serviceEl.isConnected) return;
      serviceEl.textContent = service.online && service.concept
        ? 'DeepSeek 提出结构 · 程序校验尺寸'
        : service.online
          ? '在线服务未配置结构生成'
          : '在线服务未接通，暂时不能改结构';
      serviceEl.dataset.tone = service.online && service.concept ? 'ok' : 'muted';
    });
  }

  const onGlobalKey = (event) => {
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || event.target?.isContentEditable) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      doUndo(ctx);
    }
  };
  listen(window, 'keydown', onGlobalKey);
  cleanups.push(() => window.removeEventListener('keydown', onGlobalKey));

  return (options) => {
    document.body.classList.remove('is-dragging');
    cleanups.forEach((fn) => fn(options));
  };
}
