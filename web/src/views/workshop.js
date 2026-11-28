import { createBindings, patchDOM } from '../live-dom.js';
import { bindScene } from '../live-scene.js';
import { requestStatus } from '../request-status.js';
import {
  icon, siteHeader, esc, mm, toast, confirmDialog, openDialog, closeDialog,
  statusBadge, timeText, dateTimeText, replayEnter, workbenchSwitch, flowRail,
} from '../ui.js';
import {
  LIMITS, PARAM_LABELS, DEFAULT_DIMS, TOOLS, MATERIAL_LABELS,
  deriveGeometry, getStatus, setParam, setMaterial, setCartonCondition,
  setDimensionsConfirmed, confirmMaterial, adjustCell, moveDivider,
  equalizeCells, equalRatios, summarizeDiff, fmt, round1,
} from '../model.js';
import { parseCommand, applyOperations, HELP } from '../nlp.js';
import { requestRevision, checkService, generateSteps, generateAdvice } from '../api.js';
import { renderDesignSvg } from '../design-svg.js';
import { render3DPreview } from '../design-3d.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
const MOBILE_QUERY = '(max-width: 1100px)';

function isMobile() {
  return typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches;
}

function selectionFromId(id) {
  if (id === 'carton') return { type: 'carton' };
  if (id === 'dividers') return { type: 'dividers' };
  if (id?.startsWith('divider-')) return { type: 'divider', index: Number(id.split('-')[1]) };
  if (id?.startsWith('cell-')) return { type: 'cell', index: Number(id.split('-')[1]) };
  if (id === 'tape' || id === 'extraBoard') return { type: 'dividers' };
  return { type: 'carton' };
}

function normalizeSelection(project, selection) {
  const g = deriveGeometry(project);
  if (!selection) return { type: 'divider', index: 1 };
  if (selection.type === 'divider') {
    const index = Math.min(Math.max(1, Math.round(selection.index || 1)), Math.max(1, g.d));
    return { type: 'divider', index };
  }
  if (selection.type === 'cell') {
    const index = Math.min(Math.max(1, Math.round(selection.index || 1)), g.cells);
    return { type: 'cell', index };
  }
  if (selection.type === 'dividers' || selection.type === 'carton') return selection;
  return { type: 'divider', index: 1 };
}

function selectionParams(selection) {
  return {
    type: selection.type,
    index: selection.index || null,
    cell: selection.type === 'cell' ? selection.index : null,
    divider: selection.type === 'divider' ? selection.index : null,
  };
}

function selectionTitle(selection, g) {
  if (selection.type === 'carton') return '盒身';
  if (selection.type === 'dividers') return '分隔片（全部）';
  if (selection.type === 'cell') return `第 ${selection.index} 格`;
  return `分隔片 ${selection.index}`;
}

function partInfo(project, g, selection, view = '2d') {
  if (selection.type === 'cell') {
    const length = g.cellLengths[selection.index - 1] ?? 0;
    return `<div class="part-info">
      <div class="part-info-head"><span class="part-kicker">已选部件</span><h3>第 ${selection.index} 格</h3><span class="part-value">${mm(length)} 净长</span></div>
      <p>调整这一格的宽度时，其余格子会按比例让出或补上空间，总内长不变。</p>
      <div class="inline-actions">
        <button class="btn btn-small btn-outline" type="button" data-cell-adjust="${selection.index}:-5">− 5 mm</button>
        <button class="btn btn-small btn-outline" type="button" data-cell-adjust="${selection.index}:5">+ 5 mm</button>
        <button class="btn btn-small btn-quiet" type="button" data-action="equalize">全部等宽</button>
      </div>
    </div>`;
  }
  if (selection.type === 'divider') {
    const divider = g.dividers[selection.index - 1];
    if (!divider) return '';
    return `<div class="part-info">
      <div class="part-info-head"><span class="part-kicker">已选部件</span><h3>分隔片 ${selection.index}</h3><span class="part-value">距左端 ${mm(divider.center)}</span></div>
      <p>${view === '3d' ? '切到「俯视 2D」可以拖动分隔片；也可以在右侧直接微调。左右两格会一起变化。' : '拖动预览里的绿色分隔片，或在这里微调。左右两格会一起变化。'}</p>
      <div class="inline-actions">
        <button class="btn btn-small btn-outline" type="button" data-divider-move="${selection.index}:-5">← 5 mm</button>
        <button class="btn btn-small btn-outline" type="button" data-divider-move="${selection.index}:5">5 mm →</button>
      </div>
    </div>`;
  }
  if (selection.type === 'dividers') {
    const shortage = g.extraNeeded > 0;
    return `<div class="part-info">
      <div class="part-info-head"><span class="part-kicker">已选部件</span><h3>全部 ${g.d} 片分隔片</h3><span class="part-value">${mm(g.pieceLength)} × ${mm(g.pieceHeight)}</span></div>
      <p>每片从盒盖裁出，插入两侧成对插槽。盒盖最多可裁 ${g.lidPieces} 片。</p>
      <div class="inline-actions">
        ${shortage ? `<button class="btn btn-small btn-primary" type="button" data-action="add-extra">${icon('plus', 15)} 加入备用纸板</button>` : `<span class="mini-ok">${icon('check', 15)} 盒盖材料够用</span>`}
      </div>
    </div>`;
  }
  const confirmed = project.material.carton.confirmed;
  return `<div class="part-info">
    <div class="part-info-head"><span class="part-kicker">已选部件</span><h3>盒身</h3><span class="part-value">${mm(g.L)} × ${mm(g.W)} × ${mm(g.H)}</span></div>
    <p>内尺寸决定格子宽度和分隔片高度。改完之后，用钢尺复核再开始裁切。</p>
    <div class="inline-actions">
      ${!confirmed ? `<button class="btn btn-small btn-primary" type="button" data-action="confirm-carton">确认纸盒类别</button>` : `<span class="mini-ok">${icon('check', 15)} 材料类别已确认</span>`}
      ${!project.dimensionsConfirmed ? `<button class="btn btn-small btn-outline" type="button" data-action="toggle-dims">标记尺寸已量</button>` : `<span class="mini-ok">${icon('check', 15)} 尺寸已量过</span>`}
    </div>
  </div>`;
}

function matTag(status) {
  const map = {
    ok: ['已备', 'ok'],
    pending: ['待确认', 'warn'],
    blocked: ['不足', 'bad'],
    missing: ['缺少', 'bad'],
    optional: ['可选', 'muted'],
  };
  const [label, tone] = map[status] || map.pending;
  return `<span class="mini-tag mini-tag-${tone}">${label}</span>`;
}

function conditionLabel(value) {
  return { good: '完好', slight: '轻微变形', severe: '严重受损', unknown: '待检查' }[value] || '待检查';
}

function leftPanel(project, g, checks) {
  const carton = project.material.carton;
  const dividerShort = g.extraNeeded > 0 && !g.extraBoard;
  return `<aside class="ws-left panel" aria-label="材料与工具">
    <div class="ws-panel-head">
      <div><span class="panel-kicker">材料与工具</span><h2>这次要用的</h2></div>
      <span class="panel-index">01</span>
    </div>
    ${project.source?.photo ? `<div class="photo-strip">
      <img src="${esc(project.source.photo)}" alt="当前项目的旧物照片">
      <div><strong>照片项目</strong><span>照片保存在这台设备</span></div>
    </div>` : ''}
    <ul class="mat-list">
      <li class="mat-item ${carton.present ? '' : 'is-missing'}">
        <span class="mat-icon">${icon('box', 19)}</span>
        <div class="mat-main">
          <strong>旧纸盒 <span>× 1</span></strong>
          <span>内 ${fmt(g.L)} × ${fmt(g.W)} × ${fmt(g.H)} mm · 厚 ${fmt(g.t)} mm</span>
        </div>
        ${matTag(!carton.present ? 'missing' : carton.confirmed ? 'ok' : 'pending')}
      </li>
      <li class="mat-item ${dividerShort ? 'is-missing' : ''}">
        <span class="mat-icon">${icon('layers', 19)}</span>
        <div class="mat-main">
          <strong>分隔片 <span>× ${g.d}</span></strong>
          <span>每片 ${fmt(g.pieceLength)} × ${fmt(g.pieceHeight)} mm</span>
        </div>
        ${matTag(dividerShort ? 'blocked' : 'ok')}
      </li>
      <li class="mat-item">
        <span class="mat-icon">${icon('layers', 19)}</span>
        <div class="mat-main">
          <strong>备用纸板</strong>
          <span>${g.extraNeeded > 0 ? `当前需补 ${g.extraNeeded} 片` : '格子多时才需要'}</span>
        </div>
        <label class="switch-mini">
          <input type="checkbox" data-mat-toggle="extraBoard"${project.material.extraBoard?.present ? ' checked' : ''}>
          <span aria-hidden="true"></span>
        </label>
      </li>
      <li class="mat-item">
        <span class="mat-icon">${icon('tape', 19)}</span>
        <div class="mat-main">
          <strong>美纹纸胶带</strong>
          <span>${g.tape ? `约 ${fmt(g.tapeLength)} mm，步骤 +1` : '可选，辅助固定'}</span>
        </div>
        <label class="switch-mini">
          <input type="checkbox" data-mat-toggle="tape"${project.material.tape?.present ? ' checked' : ''}>
          <span aria-hidden="true"></span>
        </label>
      </li>
    </ul>

    ${!carton.present ? `<div class="mini-banner">
      <span>纸盒不在方案里。</span>
      <button class="text-link" type="button" data-action="add-carton">加回纸盒</button>
    </div>` : `<div class="mat-actions">
      ${!carton.confirmed ? `<button class="btn btn-small btn-primary" type="button" data-action="confirm-carton">确认这是纸盒</button>` : `<span class="mini-ok">${icon('check', 14)} 类别已确认</span>`}
      ${carton.present ? `<label class="condition-line">
        <span>纸盒状态</span>
        <select data-condition>
          ${['good', 'slight', 'severe', 'unknown'].map((value) => `<option value="${value}"${carton.condition === value ? ' selected' : ''}>${conditionLabel(value)}</option>`).join('')}
        </select>
      </label>` : ''}
    </div>`}

    <div class="left-rule"></div>
    <div class="ws-subhead"><span>工具</span><span>无需电动工具</span></div>
    <div class="tool-chips">
      ${TOOLS.map((tool) => `<span class="tool-chip">${icon(['钢尺', '铅笔'].includes(tool) ? 'ruler' : 'knife', 14)} ${tool}</span>`).join('')}
    </div>

    <div class="confirm-card">
      <label class="check-card">
        <span class="check-card-copy">
          <strong>内尺寸已经量过</strong>
          <span>${fmt(g.L)} × ${fmt(g.W)} × ${fmt(g.H)} mm</span>
        </span>
        <input type="checkbox" data-dims-toggle${project.dimensionsConfirmed ? ' checked' : ''}>
        <span class="switch" aria-hidden="true"></span>
      </label>
      <p>没量也能继续改；工作台只会在状态里提示，不会阻止你探索。</p>
    </div>
    ${checks.errors.length ? `<p class="left-alert">${icon('alert', 15)} ${checks.errors.length} 个阻断项，查看右侧「检查」。</p>` : ''}
  </aside>`;
}

function paramField(key, project, g) {
  const limit = LIMITS[key];
  const value = project.params[key];
  return `<label class="param-field" data-wrap="${key}">
    <span class="param-label">${PARAM_LABELS[key]}</span>
    <span class="input-shell">
      <input type="number" data-param="${key}" value="${value}" min="${limit.min}" max="${limit.max}" step="${limit.step}" inputmode="decimal" aria-describedby="param-error-${key}">
      <em>${limit.unit}</em>
    </span>
    <small>${limit.min}–${limit.max} ${limit.unit}</small>
    <span class="param-error" id="param-error-${key}" data-error-for="${key}" hidden></span>
  </label>`;
}

function cellWidths(project, g, selection) {
  const max = Math.max(...g.cellLengths);
  return `<div class="cell-widths">
    <div class="ws-subhead"><span>格子宽度</span><span>净长 / 可拖动分隔片</span></div>
    ${g.cellLengths.map((length, i) => {
      const selected = selection.type === 'cell' && selection.index === i + 1;
      return `<div class="cell-row${selected ? ' is-active' : ''}">
        <button class="cell-name" type="button" data-select-part="cell-${i + 1}">第 ${i + 1} 格</button>
        <span class="cell-bar"><span style="width:${Math.max(8, (length / max) * 100)}%"></span></span>
        <span class="cell-value">${fmt(length)}</span>
        <button class="cell-step" type="button" data-cell-adjust="${i + 1}:-5" aria-label="第 ${i + 1} 格收窄 5 毫米">−</button>
        <button class="cell-step" type="button" data-cell-adjust="${i + 1}:5" aria-label="第 ${i + 1} 格加宽 5 毫米">+</button>
      </div>`;
    }).join('')}
  </div>`;
}

function paramsPanel(project, g, selection, adviceView = null) {
  return `<div class="params-panel">
    <div class="param-grid">
      ${paramField('length', project, g)}
      ${paramField('width', project, g)}
      ${paramField('height', project, g)}
      ${paramField('thickness', project, g)}
      <div class="param-field cells-field" data-wrap="cells">
        <span class="param-label">${PARAM_LABELS.cells}</span>
        <span class="cells-stepper">
          <button type="button" data-cells-step="-1" aria-label="减少一格">${icon('minus', 14)}</button>
          <input type="number" data-param="cells" value="${project.params.cells}" min="${LIMITS.cells.min}" max="${LIMITS.cells.max}" step="1" inputmode="numeric" aria-describedby="param-error-cells">
          <button type="button" data-cells-step="1" aria-label="增加一格">${icon('plus', 14)}</button>
        </span>
        <small>${LIMITS.cells.min}–${LIMITS.cells.max} 格</small>
        <span class="param-error" id="param-error-cells" data-error-for="cells" hidden></span>
      </div>
    </div>
    <div class="param-summary">
      <span>可用内长 ${fmt(g.usableLength)} mm = 内长 − ${g.d} × 板厚</span>
      <span>分隔片 ${g.d} 片</span>
    </div>
    ${cellWidths(project, g, selection)}
    <div class="inline-actions">
      <button class="btn btn-small btn-outline" type="button" data-action="equalize">恢复等宽</button>
      <button class="btn btn-small btn-quiet" type="button" data-action="snap-default">恢复默认尺寸</button>
    </div>
    <div data-advice-host>${advicePanel(g, adviceView)}</div>
  </div>`;
}

function issueAction(issue, project) {
  const g = deriveGeometry(project);
  if (issue.code === 'material.lid_shortage') {
    return `<button class="btn btn-mini btn-outline" type="button" data-fix="extraBoard">加入备用纸板</button>`;
  }
  if (issue.code === 'material.no_tape') {
    return `<button class="btn btn-mini btn-outline" type="button" data-fix="tape">加入胶带</button>`;
  }
  if (issue.code === 'confirm.dimensions') {
    return `<button class="btn btn-mini btn-outline" type="button" data-fix="dims">标记已量过</button>`;
  }
  if (issue.code === 'confirm.category') {
    return `<button class="btn btn-mini btn-outline" type="button" data-fix="carton">确认纸盒</button>`;
  }
  if (issue.code === 'geometry.cell_too_narrow' || issue.code === 'geometry.bad_cells') {
    return g.cells > LIMITS.cells.min
      ? `<button class="btn btn-mini btn-outline" type="button" data-fix="fewer-cells">减少一格</button>`
      : `<button class="btn btn-mini btn-outline" type="button" data-fix="params">去改尺寸</button>`;
  }
  if (issue.code.startsWith('param.') || issue.code.startsWith('geometry.')) {
    return `<button class="btn btn-mini btn-outline" type="button" data-fix="params">去改参数</button>`;
  }
  return '';
}

function checksPanel(project, status, checks) {
  const list = (items, kind) => items.map((issue) => `<li class="check-item check-${kind}">
    <span class="check-icon">${icon(kind === 'error' ? 'alert' : kind === 'warning' ? 'info' : 'check', 15)}</span>
    <div class="check-copy"><p>${esc(issue.message)}</p>${issueAction(issue, project)}</div>
  </li>`).join('');

  return `<div class="checks-panel">
    <div class="check-status check-status-${status.tone}">
      ${statusBadge(status.key)}
      <p>${esc(status.hint)}</p>
    </div>
    ${checks.errors.length ? `<section class="check-group">
      <h3>先处理 ${checks.errors.length} 个阻断项</h3>
      <ul class="check-list">${list(checks.errors, 'error')}</ul>
    </section>` : ''}
    ${checks.warnings.length ? `<section class="check-group">
      <h3>还需要留意 ${checks.warnings.length} 项</h3>
      <ul class="check-list">${list(checks.warnings, 'warning')}</ul>
    </section>` : ''}
    ${checks.passed.length ? `<details class="check-details"${checks.errors.length ? '' : ' open'}>
      <summary>${icon('check', 15)} 已通过 ${checks.passed.length} 项结构检查</summary>
      <ul class="plain-list">${checks.passed.map((item) => `<li>${esc(item.message)}</li>`).join('')}</ul>
    </details>` : ''}
    <details class="check-details">
      <summary>${icon('ruler', 15)} 做完后还要实物检查 ${checks.measured.length} 项</summary>
      <ul class="plain-list">${checks.measured.map((item) => `<li>${esc(item.message)}</li>`).join('')}</ul>
    </details>
  </div>`;
}

function partLabel(part) {
  if (part === 'carton') return '盒身';
  if (part === 'dividers') return '分隔片';
  if (part === 'tape') return '胶带';
  const m = String(part).match(/^divider-(\d+)$/);
  return m ? `分隔片 ${m[1]}` : part;
}

function stepsKey(project) {
  return `r${project.revision}`;
}

function resolveWorkshopSteps(ctx, project, localSteps) {
  const key = stepsKey(project);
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
  return {
    steps,
    meta: {
      key,
      hasCarton: project.material.carton.present,
      active: Boolean(active),
      status: active
        ? 'done'
        : bundle?.key === key
          ? bundle.status
          : bundle?.status === 'done' ? 'stale' : 'idle',
      model: active?.model || (bundle?.key !== key ? bundle?.model : '') || '',
      error: bundle?.key === key ? bundle.error || '' : '',
    },
  };
}

async function loadSteps(ctx, project, { force = false } = {}) {
  if (!project?.material?.carton?.present) return;
  const key = stepsKey(project);
  const current = ctx.state.aiSteps;
  if (!force && current?.key === key && (current.status === 'loading' || current.status === 'done')) return;
  const g = deriveGeometry(project);
  const seed = ((current?.seed || 0) + 1) % 100000;
  ctx.state.aiSteps = { key, status: 'loading', steps: null, model: '', seed, error: '' };
  if (window.location.hash.startsWith('#/workshop')) ctx.refresh();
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
    ctx.state.aiSteps = {
      key,
      status: 'done',
      steps: data.steps,
      model: data.model || 'DeepSeek',
      seed,
      error: '',
      at: Date.now(),
    };
  } catch (error) {
    if (ctx.state.aiSteps?.key !== key) return;
    ctx.state.aiSteps = {
      key,
      status: 'error',
      steps: null,
      model: '',
      seed,
      error: error?.message || '在线步骤暂时不可用',
    };
  } finally {
    if (window.location.hash.startsWith('#/workshop')) ctx.refresh();
  }
}

function resolveAdvice(ctx, project) {
  const key = stepsKey(project);
  const bundle = ctx.state.aiAdvice;
  const active = bundle?.key === key && bundle.status === 'done' ? bundle : null;
  return {
    active: Boolean(active),
    key,
    status: active
      ? 'done'
      : bundle?.key === key
        ? bundle.status
        : bundle?.status === 'done' ? 'stale' : 'idle',
    cells: active?.cells || [],
    summary: active?.summary || '',
    model: active?.model || (bundle?.key !== key ? bundle?.model : '') || '',
    error: bundle?.key === key ? bundle.error || '' : '',
  };
}

async function loadAdvice(ctx, project, { force = false } = {}) {
  if (!project?.material?.carton?.present) return;
  const key = stepsKey(project);
  const current = ctx.state.aiAdvice;
  if (!force && current?.key === key && (current.status === 'loading' || current.status === 'done')) return;
  const g = deriveGeometry(project);
  const seed = ((current?.seed || 0) + 1) % 100000;
  ctx.state.aiAdvice = { key, status: 'loading', cells: [], summary: '', model: '', seed, error: '' };
  if (window.location.hash.startsWith('#/workshop')) syncAdviceCard(ctx);
  try {
    const data = await generateAdvice({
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
    if (ctx.state.aiAdvice?.key !== key) return;
    ctx.state.aiAdvice = {
      key,
      status: 'done',
      cells: data.cells,
      summary: data.summary,
      model: data.model || 'DeepSeek',
      seed,
      error: '',
      at: Date.now(),
    };
  } catch (error) {
    if (ctx.state.aiAdvice?.key !== key) return;
    ctx.state.aiAdvice = {
      key,
      status: 'error',
      cells: [],
      summary: '',
      model: '',
      seed,
      error: error?.message || '在线收纳建议暂时不可用',
    };
  } finally {
    if (window.location.hash.startsWith('#/workshop')) syncAdviceCard(ctx);
  }
}

function syncAdviceCard(ctx) {
  const host = document.querySelector('[data-advice-host]');
  const project = ctx.store.project;
  if (!host || !project) return;
  patchDOM(host, advicePanel(deriveGeometry(project), resolveAdvice(ctx, project)));
}

function advicePanel(g, view) {
  if (!view) return '';
  const loading = view.status === 'loading';
  let badge = 'DeepSeek 收纳建议';
  let copy = '结合每一格的净尺寸，让 DeepSeek 推荐适合放进去的小物。';
  let action = '看每格放什么';
  if (loading) {
    copy = 'DeepSeek 正在读每一格的净尺寸，通常需要几秒。';
    action = '正在看…';
    badge = '连接 DeepSeek';
  } else if (view.active) {
    copy = view.summary || '按当前格位分配，取用前先量一下实物。';
    action = '换一组';
    badge = view.model || 'deepseek-chat';
  } else if (view.status === 'error') {
    copy = `这次没拿到在线建议：${view.error} 尺寸仍然可以照常修改。`;
    action = '再试一次';
    badge = '在线失败';
  } else if (view.status === 'stale') {
    copy = '设计已修改，下面还是上一版建议。可以按现在的格子重新看。';
    action = '按当前格重看';
    badge = '上一版建议';
  }
  const cells = view.active
    ? `<ul class="advice-cells">
        ${g.cellLengths.map((length, index) => {
          const item = view.cells.find((cell) => cell.index === index + 1);
          if (!item) return '';
          return `<li>
            <span class="advice-index">${String(index + 1).padStart(2, '0')}</span>
            <div class="advice-cell-body">
              <span class="advice-dims">${fmt(length)} × ${fmt(g.W)} × ${fmt(g.H)} mm</span>
              <div class="advice-items">${item.items.map((name) => `<span>${esc(name)}</span>`).join('')}</div>
              ${item.note ? `<p class="advice-note">${esc(item.note)}</p>` : ''}
            </div>
          </li>`;
        }).join('')}
      </ul>`
    : '';
  return `<div class="advice-card${view.active ? ' is-ai' : ''}${view.status === 'error' ? ' is-error' : ''}" data-advice-card data-ai-advice="${view.status}">
    <div class="advice-head">
      <span class="step-ai-badge">${icon('chat', 13)} ${esc(badge)}</span>
      <button class="btn btn-mini ${view.active ? 'btn-outline' : 'btn-primary'}" type="button" data-action="regen-advice"${loading ? ' disabled' : ''}>${icon('refresh', 13)} ${esc(action)}</button>
    </div>
    <p class="advice-copy">${esc(copy)}</p>
    ${cells}
    <p class="advice-foot">${icon('ruler', 13)} 格位尺寸由本地程序计算；AI 只给物品建议，放之前请量一下实物。</p>
  </div>`;
}

function stepsAiBar(meta) {
  if (!meta?.hasCarton) return '';
  const loading = meta.status === 'loading';
  let copy = '可以让 DeepSeek 按当前尺寸和材料，把步骤写成更贴近现场的指导。';
  let action = '让 AI 写步骤';
  let badge = 'AI 步骤';
  if (loading) {
    copy = 'DeepSeek 正在读取当前 3D 几何参数并写步骤；下面先显示本地规则版。';
    action = '正在写…';
    badge = '连接 DeepSeek';
  } else if (meta.active) {
    copy = 'DeepSeek 已读取当前 3D 几何参数并写完步骤。尺寸、材料与安全边界仍由本地程序校验。';
    action = '换一版';
    badge = meta.model || 'DeepSeek';
  } else if (meta.status === 'error') {
    copy = `这次没拿到在线步骤：${meta.error} 下面继续用本地步骤。`;
    action = '再试一次';
    badge = '在线失败';
  } else if (meta.status === 'stale') {
    copy = '设计已修改：3D 尺寸已重算，下面的步骤文案还是上一版。可以按当前设计重写。';
    action = '按当前设计重写';
    badge = '上一版文案';
  }
  return `<div class="steps-ai${meta.active ? ' is-ai' : ''}${meta.status === 'error' ? ' is-error' : ''}">
    <div class="steps-ai-copy">
      <span class="step-ai-badge">${icon('chat', 13)} ${esc(badge)}</span>
      <p>${esc(copy)}</p>
    </div>
    <button class="btn btn-mini ${meta.active ? 'btn-outline' : 'btn-primary'}" type="button" data-action="regen-steps"${loading ? ' disabled' : ''}>${icon('refresh', 13)} ${esc(action)}</button>
  </div>`;
}

function stepsPanel(project, g, steps, meta = null, showAi = false) {
  const done = steps.filter((step) => project.progress?.[step.id]).length;
  const percent = Math.round((done / Math.max(1, steps.length)) * 100);
  return `<div class="steps-panel">
    <div class="step-progress">
      <div class="progress-copy"><strong>${done} / ${steps.length} 步</strong><span>${percent}%</span></div>
      <div class="progress-bar"><span style="width:${percent}%"></span></div>
    </div>
    ${showAi && meta ? stepsAiBar(meta) : ''}
    <div class="step-prep">
      <span class="mini-label">开始前备齐</span>
      <div class="chip-row">
        <span class="chip chip-material">旧纸盒 × 1</span>
        <span class="chip">分隔片 × ${g.d}</span>
        <span class="chip">钢尺 · 铅笔</span>
        <span class="chip">美工刀 · 切割垫</span>
        ${g.tape ? '<span class="chip">美纹纸胶带</span>' : ''}
      </div>
    </div>
    <ol class="step-list">
      ${steps.map((step, i) => {
        const isDone = Boolean(project.progress?.[step.id]);
        return `<li class="step-item${isDone ? ' is-done' : ''}${step.blocked ? ' is-blocked' : ''}">
          <label class="step-check">
            <input type="checkbox" data-step-toggle="${step.id}"${isDone ? ' checked' : ''}${step.blocked ? ' disabled' : ''}>
            <span class="step-box">${icon('check', 12)}</span>
          </label>
          <div class="step-copy">
            <div class="step-title"><span>${String(i + 1).padStart(2, '0')}</span><h4>${esc(step.title)}</h4>${step.ai ? '<span class="step-ai-mark">DeepSeek 文案</span>' : ''}</div>
            <p>${esc(step.body)}</p>
            ${step.facts?.length ? `<div class="step-facts">${step.facts.map((fact) => `<span>${esc(fact)}</span>`).join('')}</div>` : ''}
            ${step.detail ? `<p class="step-detail">${esc(step.detail)}</p>` : ''}
            ${step.check ? `<p class="step-verify"><span>验收</span>${esc(step.check)}</p>` : ''}
            ${step.tip ? `<p class="step-tip"><span>技巧</span>${esc(step.tip)}</p>` : ''}
            ${step.blocked ? `<p class="step-block">${icon('alert', 14)} 材料还缺，先补上备用纸板再继续。</p>` : ''}
            <div class="step-parts">
              ${step.parts.map((part) => `<button type="button" class="part-chip" data-select-part="${esc(part)}">${esc(partLabel(part))}</button>`).join('')}
            </div>
          </div>
        </li>`;
      }).join('')}
    </ol>
    ${done === steps.length ? `<div class="make-done">
      ${icon('check', 20)}
      <div><strong>步骤都勾完了。</strong><p>把这次好用的尺寸存一个版本，下次可以直接恢复。</p></div>
      <button class="btn btn-small btn-primary" type="button" data-action="snapshot">存一个版本</button>
    </div>` : ''}
  </div>`;
}

function diffLines(diff, limit = 4) {
  if (!diff || !diff.lines.length) return '<p class="diff-empty">数值没有变化。</p>';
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

function changeStrip(ctx) {
  const last = ctx.store.lastChange;
  if (!last || !last.hasChanges || ctx.state.dismissedChangeAt === last.at) return '';
  return `<div class="change-strip" role="status">
    <div class="change-head">
      <span class="change-tag">${icon('check', 13)} 已更新</span>
      <span class="change-label">${esc(last.label)} · ${timeText(last.at)}</span>
    </div>
    ${diffLines(last, 3)}
    <div class="change-actions">
      <button class="text-link" type="button" data-action="view-steps">看更新后的步骤 ${icon('arrow', 14)}</button>
      <button class="text-link" type="button" data-action="undo-change">${icon('undo', 14)} 撤销</button>
      <button class="icon-btn icon-btn-small" type="button" data-action="dismiss-change" aria-label="收起变化提示">${icon('close', 14)}</button>
    </div>
  </div>`;
}

function previewBlock(project, effective, selection, proposal, ctx) {
  const g = deriveGeometry(project);
  const view = ctx.state.wsView === '2d' ? '2d' : '3d';
  const previewing = Boolean(proposal?.previewProject);
  const shownG = previewing ? deriveGeometry(effective) : g;
  const hasCarton = project.material.carton.present;
  const blocked = project.material.carton.condition === 'severe';
  const viewToggle = `<div class="view-toggle" role="group" aria-label="预览方式">
    <button type="button" class="segmented${view === '3d' ? ' is-active' : ''}" data-view-mode="3d" aria-pressed="${view === '3d'}">立体 3D</button>
    <button type="button" class="segmented${view === '2d' ? ' is-active' : ''}" data-view-mode="2d" aria-pressed="${view === '2d'}">俯视 2D</button>
  </div>`;

  return `<section class="ws-center" aria-label="设计预览">
    <div class="preview-head">
      <div>
        <span class="panel-kicker">设计预览</span>
        <h2>${view === '3d' ? '可旋转的立体结构' : '俯视图与分隔片'}</h2>
      </div>
      <div class="preview-head-tools">
        ${viewToggle}
        <div class="preview-meta">
          <span>${view === '3d' ? '按当前参数生成' : '比例示意'}</span>
          <span id="drag-hint" class="drag-hint" aria-live="polite"></span>
        </div>
      </div>
    </div>
    ${previewing ? `<div class="preview-note">
      ${icon('eye', 15)} 正在预览修改建议，尚未应用。应用或放弃后继续编辑。
    </div>` : ''}
    ${!hasCarton ? `<div class="preview-note is-warn">${icon('alert', 15)} 纸盒不在方案中，下面是保留的几何参数，暂不可制作。</div>` : ''}
    ${view === '3d'
      ? `<div class="preview-host preview-host-3d${previewing ? ' is-previewing' : ''}">
          <canvas data-canvas-3d tabindex="0" role="img" aria-label="纸盒分隔收纳的立体预览，可用方向键旋转，加减号缩放"></canvas>
          <button class="view3d-fs" type="button" data-fs-toggle aria-pressed="false" aria-label="全屏查看 3D" title="全屏查看 3D">${icon('expand', 15)}</button>
          <span class="view3d-hint">拖动旋转 · 上拖仰视 · 滚轮缩放 · 双击复位</span>
          <span class="view3d-dim">内 ${mm(shownG.L)} × ${mm(shownG.W)} × ${mm(shownG.H)} · ${shownG.cells} 格</span>
          <button class="btn btn-mini btn-outline view3d-reset" type="button" data-action="reset-3d">${icon('refresh', 13)} 重置视角</button>
        </div>
        <p class="view3d-note">${icon('info', 14)} 立体图由当前内尺寸、格数和分隔片实时生成，不是照片重建；拖动它不会修改设计。</p>`
      : `<div class="preview-host${previewing ? ' is-previewing' : ''}">
          ${renderDesignSvg(effective, { selection })}
        </div>`}
    <div class="preview-legend">
      <span><i class="legend-swatch legend-board"></i>盒身</span>
      <span><i class="legend-swatch legend-cell"></i>格子</span>
      <span><i class="legend-swatch legend-divider"></i>分隔片</span>
      <span class="legend-hint">${previewing ? '建议预览中' : view === '3d' ? '旋转看结构 · 切到 2D 拖动分隔片' : '拖动绿色分隔片，或点选部件'}</span>
    </div>
    ${blocked ? '' : `<a class="btn btn-primary ws-next-panel" href="#/make?engine=carton">下一步：看制作步骤 ${icon('arrow', 16)}</a>`}
    ${previewing ? `<div class="part-info is-muted"><p>应用建议后，可以继续拖动分隔片或调整格子宽度。</p></div>` : partInfo(project, g, selection, view)}
    ${proposal ? '' : changeStrip(ctx)}
  </section>`;
}

function renderProposal(ctx, project) {
  const proposal = ctx.state.proposal;
  const assistant = ctx.state.assistant;
  if (!proposal && !assistant) return '';
  if (assistant) {
    return `<div class="assistant-card">
      <div class="assistant-head">
        <span class="assistant-badge">${icon('chat', 15)} ${esc(assistant.source === 'ai-error' ? '在线修改' : '提示')}</span>
        <button class="icon-btn icon-btn-small" type="button" data-action="dismiss-assistant" aria-label="关闭提示">${icon('close', 14)}</button>
      </div>
      <p>${esc(assistant.text)}</p>
      ${assistant.help ? `<pre class="help-text">${esc(HELP)}</pre>` : ''}
    </div>`;
  }
  const stale = proposal.baseRevision !== project.revision;
  const hasPreview = Boolean(proposal.previewProject);
  const checks = proposal.checks;
  const blockedAfter = checks?.errors?.length > 0;
  const hardBlocked = Boolean(checks?.errors?.some((item) => /^(param|geometry)\./.test(item.code)));
  return `<div class="proposal-card${proposal.error ? ' is-error' : ''}">
    <div class="proposal-head">
      <div>
        <span class="proposal-tag">${icon('chat', 14)} ${proposal.source === 'ai' ? `${esc(proposal.model || 'DeepSeek')} 建议` : '本地规则建议'} · 未应用</span>
        <h3>${esc(proposal.instruction || '修改建议')}</h3>
      </div>
      <button class="icon-btn icon-btn-small" type="button" data-action="discard-proposal" aria-label="放弃建议">${icon('close', 14)}</button>
    </div>
    <p class="proposal-explain">${esc(proposal.explanation || '')}</p>
    ${stale ? `<p class="proposal-stale">${icon('alert', 15)} 设计在你输入之后已经变化，这条建议已过期。请重新输入。</p>` : ''}
    ${proposal.error ? `<div class="proposal-error">
      ${icon('alert', 16)}
      <div><strong>这句修改没有通过校验，设计没有改变。</strong><p>${esc(proposal.error)}</p></div>
    </div>` : ''}
    ${hasPreview && !stale ? diffLines(proposal.diff, 6) : ''}
    ${hasPreview && checks ? `<div class="proposal-checks">
      ${hardBlocked
        ? `<span class="proposal-check is-warn">${icon('alert', 14)} 尺寸或格子宽度不成立，不能应用</span>`
        : blockedAfter
          ? `<span class="proposal-check is-warn">${icon('alert', 14)} 应用后有 ${checks.errors.length} 个材料或确认项</span>
             <span class="proposal-check">${icon('info', 14)} ${checks.warnings.length} 条提醒</span>`
          : `<span class="proposal-check is-ok">${icon('check', 14)} 参数与几何校验通过</span>`}
      ${proposal.requiredConfirmations?.length ? `<span class="proposal-check">要先确认：${proposal.requiredConfirmations.map(esc).join('、')}</span>` : ''}
    </div>` : ''}
    ${hardBlocked ? `<p class="proposal-stale">${icon('info', 14)} 可改用「第 2 格加宽 5 mm」或减少格子，再看一次建议。</p>` : ''}
    ${!hasPreview && !proposal.error && !stale ? '<p class="proposal-stale">这条建议没有改变任何数值。</p>' : ''}
    <div class="proposal-actions">
      ${hasPreview && !stale && !hardBlocked ? `<button class="btn btn-primary btn-small" type="button" data-action="apply-proposal">应用到设计 ${icon('arrow', 15)}</button>` : ''}
      <button class="btn btn-quiet btn-small" type="button" data-action="discard-proposal">${hasPreview ? '先不应用' : '知道了'}</button>
      <button class="text-link" type="button" data-action="proposal-help">能改什么？</button>
    </div>
    <p class="proposal-hint">应用后仍可撤销；不会自动替你改动尺寸。</p>
  </div>`;
}

function composer(ctx) {
  const busy = ctx.state.busy === 'ai';
  const serviced = ctx.state.aiService;
  const modeText = !serviced
    ? '正在检查在线修改…'
    : serviced.online && serviced.text
      ? '本地规则优先 · 创意与复杂说法交给 DeepSeek'
      : '本地规则可用 · 在线修改未接通';
  return `<div class="composer-wrap composer-top">
    <form class="composer" data-composer>
      <div class="composer-ai-line">
        <span class="ai-badge">${icon('chat', 13)} ${serviced?.online && serviced?.text ? 'DeepSeek 在线设计助手' : 'AI 设计助手'}</span>
        <span>说一句，AI 出改法，程序校验后再应用</span>
      </div>
      <div class="composer-head">
        <span class="composer-title">${icon('chat', 17)} 用一句话改设计</span>
        <span class="composer-mode" id="composer-mode" data-tone="${serviced?.online && serviced?.text ? 'ok' : serviced ? 'muted' : 'pending'}">${modeText}</span>
      </div>
      <div class="composer-row">
        <textarea name="instruction" rows="1" maxlength="300" placeholder="例如：分成 4 格，第 2 格宽一点，不要胶带" ${busy ? 'disabled' : ''}>${esc(ctx.state.draft || '')}</textarea>
        <button class="composer-send" type="submit" ${busy ? 'disabled' : ''} aria-label="生成修改建议">
          ${busy ? '<span class="spinner-dot"></span>' : icon('arrow', 19)}
        </button>
      </div>
      <div class="composer-foot">
        <div class="prompt-chips">
          ${['多一格', '第 2 格加宽 10mm', '内长改成 240mm', '不要胶带', '平均分配'].map((text) => `<button type="button" class="prompt-chip" data-prompt="${esc(text)}">${esc(text)}</button>`).join('')}
          <button type="button" class="prompt-chip is-ai" data-creative="在可制作范围内给我一个不对称的四格布局：第 2 格最宽，另外两格稍窄">AI 创意分格</button>
          <button type="button" class="prompt-chip is-ai" data-creative="做成长短格：第 1 格放尺子和长工具，其余格放小零件，不要胶带">AI 工具长格</button>
        </div>
        ${busy ? requestStatus({title:'正在理解修改要求',detail:'保留当前设计，返回后先预览差异。',startedAt:ctx.state.requestStartedAt}) : '<span class="composer-note">先预览，再应用；不会自动改。</span>'}
      </div>
    </form>
  </div>`;
}

function mobileTabs(ctx, steps) {
  const tabs = [
    ['materials', '材料', 'box'],
    ['design', '设计', 'ruler'],
    ['make', `制作 · ${steps}步`, 'knife'],
  ];
  return `<nav class="mobile-tabs" aria-label="工作台视图">
    ${tabs.map(([id, label, iconName]) => `<button type="button" data-mobile-tab="${id}" class="${ctx.state.mobileView === id ? 'is-active' : ''}${id === 'make' ? ' is-next' : ''}" aria-current="${ctx.state.mobileView === id ? 'page' : 'false'}">
      ${icon(iconName, 20)}<span>${label}</span>
    </button>`).join('')}
  </nav>`;
}

export function renderWorkshop(ctx) {
  const project = ctx.store.project;
  const hasConcept = Boolean(ctx.conceptStore.concept);
  if (!project) {
    return `${siteHeader({ current: 'workshop' })}
    <main class="page">
      ${workbenchSwitch('carton', { hasConcept })}
      <div class="empty-panel panel">
        <div class="empty-state">
          <span class="empty-icon">${icon('ruler', 28)}</span>
          <h3>工作台还没有设计</h3>
          <p>先用示例纸盒、任意材料的文字描述或一张照片开始；材料会先建成可微调的 3D 近似模型，再进入创意。</p>
          <div class="inline-actions">
            <a class="btn btn-primary" href="#/materials">去选材料 ${icon('arrow', 16)}</a>
            ${hasConcept
              ? `<a class="btn btn-outline" href="#/workshop?engine=concept">继续 AI 方案</a>`
              : `<a class="btn btn-quiet" href="#/ideas">看用途</a>`}
          </div>
        </div>
      </div>
    </main>`;
  }

  if (!project.material.carton.present) {
    const otherType = ['bottle', 'can', 'jar', 'tube', 'bag', 'wood', 'other'].find((key) => project.material?.[key]?.present);
    const otherLabel = otherType === 'other'
      ? project.material.other.label
      : otherType ? MATERIAL_LABELS[otherType] : '';
    return `${siteHeader({ current: 'workshop' })}
    <main class="page">
      ${workbenchSwitch('carton', { hasConcept })}
      <div class="empty-panel panel">
        <div class="empty-state">
          <span class="empty-icon">${icon(otherType ? 'box' : 'ruler', 28)}</span>
          <h3>${otherType ? '这份材料走 AI 自由建模' : '纸盒不在方案中'}</h3>
          <p>${otherType
            ? `当前项目是${esc(otherLabel || '其他材料')}，纸盒分隔模板不适用。`
            : '纸盒模板需要一只在方案里的纸盒。'}</p>
          <p>${hasConcept
            ? '之前生成的 AI 3D 方案还在本机，可以继续旋转、改部件和重写步骤。'
            : '去用途页选一条方向，DeepSeek 会按当前材料生成可旋转的 3D 结构。'}</p>
          <div class="inline-actions">
            ${hasConcept
              ? `<a class="btn btn-primary" href="#/workshop?engine=concept">继续 AI 方案 ${icon('arrow', 16)}</a>`
              : `<a class="btn btn-primary" href="#/ideas">去看 AI 用途 ${icon('arrow', 16)}</a>`}
            <button class="btn btn-outline" type="button" data-action="add-carton">把纸盒加回方案</button>
            <a class="btn btn-quiet" href="#/materials">回材料页</a>
          </div>
        </div>
      </div>
    </main>`;
  }

  const { geometry: g, checks, status, steps: localSteps } = getStatus(project);
  ctx.state.selection = normalizeSelection(project, ctx.state.selection);
  if (!ctx.state.wsTab) ctx.state.wsTab = 'params';
  if (!ctx.state.mobileView) ctx.state.mobileView = 'design';
  const selection = ctx.state.selection;
  const proposal = ctx.state.proposal;
  const effective = proposal?.previewProject || project;
  const steps = localSteps;
  const adviceView = resolveAdvice(ctx, project);
  const modeLabel = project.mode === 'photo' ? '照片项目' : '示例项目';
  const blockedReason = !project.material.carton.present
    ? '纸盒不在方案中'
    : project.material.carton.condition === 'severe'
      ? '纸盒严重受损'
      : '';
  const storageNote = ctx.store.storage
    ? ''
    : `<div class="ws-banner is-warn">${icon('alert', 16)} 浏览器未提供本机存储，刷新后设计可能丢失。请先存档或复制参数。</div>`;

  const headerActions = `<button class="btn btn-small btn-quiet" type="button" data-action="undo"${ctx.store.canUndo() ? '' : ' disabled'} title="撤销上一步（Ctrl+Z）">${icon('undo', 16)}<span class="btn-label">撤销</span></button>
    <button class="btn btn-small btn-outline ws-archive-button" type="button" data-action="snapshot" title="查看已保存的版本" aria-label="查看存档">${icon('save', 16)}<span class="btn-label">查看存档</span></button>`;

  return `${siteHeader({ current: 'workshop', actions: headerActions })}
  <main class="ws-shell" data-mobile-view="${esc(ctx.state.mobileView)}">
    ${workbenchSwitch('carton', { cartonPresent: true, hasConcept })}
    ${flowRail(3)}
    <div class="ws-titlebar">
      <div class="ws-title">
        <p class="eyebrow">纸盒分隔收纳 · 模板 A · ${esc(modeLabel)}</p>
        <h1>${esc(project.title)}</h1>
        <div class="ws-meta">
          <span>修订 ${project.revision}</span>
          <span>${ctx.store.savedAt ? `已自动保存 ${timeText(ctx.store.savedAt)}` : '尚未保存'}</span>
          <span>${esc(project.dimensionsConfirmed ? '尺寸已确认' : '尺寸待确认')}</span>
          ${hasConcept ? `<a class="ws-jump" href="#/workshop?engine=concept">${icon('layers', 12)} AI 3D 方案</a>` : ''}
          <a class="ws-jump" href="#/make?engine=carton">${icon('knife', 12)} 制作单 · ${steps.length} 步</a>
        </div>
      </div>
      <div class="ws-status">
        ${statusBadge(status.key)}
        <p>${esc(status.hint)}</p>
      </div>
    </div>
    ${storageNote}
    ${ctx.store.storageError ? `<div class="ws-banner is-warn">${icon('alert', 16)} ${esc(ctx.store.storageError)}</div>` : ''}
    ${blockedReason ? `<div class="ws-banner is-warn">
      ${icon('alert', 16)} <span>${esc(blockedReason)}。设计参数仍保留，但不能进入制作。</span>
      ${!project.material.carton.present ? '<button class="btn btn-mini btn-outline" type="button" data-action="add-carton">加回纸盒</button>' : ''}
    </div>` : ''}
    ${!blockedReason && status.key === 'unconfirmed' ? `<div class="ws-banner is-soft">
      ${icon('info', 16)} <span>结构检查已通过，但还有条件没确认。确认后再开始裁切。</span>
      ${!project.material.carton.confirmed ? '<button class="btn btn-mini btn-outline" type="button" data-action="confirm-carton">确认纸盒</button>' : ''}
      ${!project.dimensionsConfirmed ? '<button class="btn btn-mini btn-outline" type="button" data-action="toggle-dims">尺寸已量</button>' : ''}
    </div>` : ''}

    ${composer(ctx)}

    <div class="ws-grid">
      ${leftPanel(project, g, checks)}
      ${previewBlock(project, effective, selection, proposal, ctx)}
      <aside class="ws-right panel" aria-label="参数与检查">
        <div class="right-tabs" role="tablist" aria-label="工作台面板">
          ${[['params', '参数'], ['checks', `检查${checks.errors.length ? ` ${checks.errors.length}` : ''}`]].map(([id, label]) => `<button type="button" role="tab" data-ws-tab="${id}" class="${ctx.state.wsTab === id ? 'is-active' : ''}" aria-selected="${ctx.state.wsTab === id ? 'true' : 'false'}">${label}</button>`).join('')}
        </div>
        <div class="right-content" data-scroll-preserve="right">
          <div data-tab-panel="params"${ctx.state.wsTab === 'params' ? '' : ' hidden'}>${paramsPanel(project, g, selection, adviceView)}</div>
          <div data-tab-panel="checks"${ctx.state.wsTab === 'checks' ? '' : ' hidden'}>${checksPanel(project, status, checks)}</div>
        </div>
      </aside>
    </div>

    <div class="proposal-zone">${renderProposal(ctx, project)}</div>
    ${mobileTabs(ctx, steps.length)}
  </main>`;
}

function setSelection(ctx, selection) {
  ctx.state.selection = selection;
  if (isMobile()) ctx.state.mobileView = 'design';
  ctx.refresh();
}

function commitResult(ctx, result, label) {
  if (!result.ok) {
    toast(result.error, 'error');
    return false;
  }
  ctx.state.proposal = null;
  ctx.state.assistant = null;
  ctx.state.dismissedChangeAt = null;
  ctx.state.selection = normalizeSelection(result.project, ctx.state.selection);
  ctx.store.commit(result.project, { label });
  ctx.refresh();
  return true;
}

function doUndo(ctx) {
  if (!ctx.store.undo()) {
    toast('没有可撤销的修改。', 'info');
    return;
  }
  ctx.state.proposal = null;
  ctx.state.assistant = null;
  ctx.state.dismissedChangeAt = null;
  ctx.state.selection = normalizeSelection(ctx.store.project, ctx.state.selection);
  ctx.refresh();
  toast('已撤销上一步修改。', 'info');
}

function showParamError(input, message) {
  const wrap = input.closest('[data-wrap]');
  const err = wrap?.querySelector('[data-error-for]');
  if (err) {
    err.textContent = message;
    err.hidden = false;
  }
  input.setAttribute('aria-invalid', 'true');
  wrap?.classList.add('has-error');
}

function clearParamError(input) {
  const wrap = input.closest('[data-wrap]');
  const err = wrap?.querySelector('[data-error-for]');
  if (err) {
    err.textContent = '';
    err.hidden = true;
  }
  input.removeAttribute('aria-invalid');
  wrap?.classList.remove('has-error');
}

function handleParam(input, ctx) {
  clearParamError(input);
  const project = ctx.store.project;
  const key = input.dataset.param;
  if (input.value.trim() && Number(input.value) === project.params[key]) return;
  const result = setParam(project, key, input.value);
  if (!result.ok) {
    showParamError(input, result.error);
    return;
  }
  const value = result.project.params[key];
  commitResult(ctx, result, `${PARAM_LABELS[key]}改为 ${fmt(value)}${key === 'cells' ? ' 格' : ' mm'}`);
}

function selectPart(ctx, id) {
  const project = ctx.store.project;
  if (!project) return;
  setSelection(ctx, normalizeSelection(project, selectionFromId(id)));
}

function showSteps(ctx) {
  ctx.navigate('#/make?engine=carton');
}

function updateRightTabs(root, tab) {
  root.querySelectorAll('[data-ws-tab]').forEach((button) => {
    const active = button.dataset.wsTab === tab;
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

function switchMobileTab(root, view) {
  const shell = root.querySelector('.ws-shell');
  if (shell) shell.dataset.mobileView = view;
  root.querySelectorAll('[data-mobile-tab]').forEach((button) => {
    const active = button.dataset.mobileTab === view;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-current', active ? 'page' : 'false');
  });
  const pane = view === 'materials' ? root.querySelector('.ws-left') : root.querySelector('.ws-center');
  replayEnter(pane, 'pane-enter');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function normalizeInstructionOps(project, operations, instruction) {
  const applied = applyOperations(project, operations);
  return {
    kind: 'proposal',
    baseRevision: project.revision,
    source: 'ai',
    operations,
    instruction,
    explanation: '',
    error: applied.ok ? null : applied.error,
    checks: applied.checks || null,
    previewProject: applied.ok ? applied.project : null,
    diff: applied.ok ? summarizeDiff(project, applied.project) : null,
    steps: applied.ok ? applied.steps : null,
    requiredConfirmations: [],
  };
}

async function submitInstruction(text, ctx, { forceAi = false } = {}) {
  const project = ctx.store.project;
  const instruction = String(text || '').trim();
  if (!project || !instruction || ctx.state.busy === 'ai') return;

  const local = forceAi ? { kind: 'none' } : parseCommand(instruction, project, selectionParams(ctx.state.selection));
  if (local.kind === 'action' && local.action === 'undo') {
    ctx.state.draft = '';
    doUndo(ctx);
    return;
  }
  if (local.kind === 'action' && local.action === 'reset') {
    const ok = await confirmDialog({
      title: '恢复默认尺寸？',
      body: '会回到 220 × 150 × 90 mm、3 格，并清除制作进度。尺寸需要重新确认；之后仍可撤销。',
      confirmLabel: '恢复默认',
      tone: 'danger',
    });
    if (!ok) return;
    const next = clone(project);
    next.params = { ...DEFAULT_DIMS };
    next.layout = { ratios: equalRatios(DEFAULT_DIMS.cells) };
    next.dimensionsConfirmed = false;
    next.progress = {};
    ctx.state.draft = '';
    ctx.state.selection = { type: 'divider', index: 1 };
    commitResult(ctx, { ok: true, project: next }, '恢复默认尺寸');
    toast('已恢复默认尺寸，记得重新确认。', 'info');
    return;
  }
  if (local.kind === 'help') {
    ctx.state.proposal = null;
    ctx.state.assistant = { text: local.message, source: 'local', help: false };
    ctx.state.draft = instruction;
    ctx.refresh();
    return;
  }
  if (local.kind === 'proposal') {
    ctx.state.assistant = null;
    ctx.state.proposal = { ...local, instruction };
    ctx.state.draft = instruction;
    ctx.refresh();
    if (local.error) toast('这条修改没有通过校验，设计未改变。', 'error');
    return;
  }

  let service = ctx.state.aiService;
  if (!service) {
    service = await checkService();
    ctx.state.aiService = service;
  }
  if (!service.online || !service.text) {
    ctx.state.proposal = null;
    ctx.state.assistant = {
      text: '本地规则没有理解这句话，在线修改也还没接通。可以换一种说法，或点下面的示例指令。',
      source: 'local',
      help: true,
    };
    ctx.state.draft = instruction;
    ctx.refresh();
    return;
  }

  ctx.state.busy = 'ai';
  ctx.state.requestStartedAt = Date.now();
  ctx.state.assistant = null;
  ctx.state.draft = instruction;
  ctx.refresh();
  try {
    const ai = await requestRevision({
      project,
      instruction,
      selection: selectionParams(ctx.state.selection),
    });
    if (ctx.store.project.revision !== project.revision) {
      ctx.state.busy = null;
      ctx.state.assistant = {
        text: '设计在你等待回复时已经变化了，这次建议已丢弃。请重新输入。',
        source: 'ai-error',
      };
      ctx.refresh();
      return;
    }
    const proposal = normalizeInstructionOps(project, ai.operations, instruction);
    proposal.explanation = ai.explanation;
    proposal.requiredConfirmations = ai.requiredConfirmations;
    proposal.model = ai.model;
    ctx.state.busy = null;
    ctx.state.proposal = proposal;
    ctx.refresh();
  } catch (error) {
    ctx.state.busy = null;
    ctx.state.assistant = {
      text: `${error?.message || '在线修改暂时不可用。'} 当前设计没有改变，可以换一种说法或继续手动调整。`,
      source: 'ai-error',
    };
    ctx.refresh();
  }
}

function applyProposal(ctx) {
  const proposal = ctx.state.proposal;
  const project = ctx.store.project;
  if (!proposal?.previewProject || !project) return;
  if (proposal.baseRevision !== project.revision) {
    toast('设计已经变化，这条建议已过期。', 'error');
    ctx.refresh();
    return;
  }
  const result = applyOperations(project, proposal.operations);
  if (!result.ok) {
    toast(result.error, 'error');
    return;
  }
  const status = getStatus(result.project);
  if (status.checks.errors.some((item) => /^(param|geometry)\./.test(item.code))) {
    toast('这条建议会让尺寸或格子宽度不成立，先调整后再应用。', 'error');
    return;
  }
  const blocked = status.checks.errors.length > 0;
  ctx.state.proposal = null;
  ctx.state.assistant = null;
  ctx.state.draft = '';
  ctx.state.selection = normalizeSelection(result.project, ctx.state.selection);
  ctx.store.commit(result.project, { label: proposal.instruction ? `应用：${proposal.instruction.slice(0, 24)}` : '应用修改建议' });
  ctx.refresh();
  toast(blocked ? '已应用，但有阻断项需要处理。' : '已应用到设计，可撤销。', blocked ? 'info' : 'success');
}

function resetDesign(ctx) {
  const project = ctx.store.project;
  if (!project) return;
  const next = clone(project);
  next.params = { ...DEFAULT_DIMS };
  next.layout = { ratios: equalRatios(DEFAULT_DIMS.cells) };
  next.dimensionsConfirmed = false;
  next.progress = {};
  ctx.state.selection = { type: 'divider', index: 1 };
  commitResult(ctx, { ok: true, project: next }, '恢复默认尺寸');
  toast('已恢复默认尺寸，记得重新确认。', 'info');
}

function openSnapshots(ctx) {
  const project = ctx.store.project;
  if (!project) return;
  const g = deriveGeometry(project);
  const defaultLabel = `${g.cells}格 · ${fmt(g.L)}×${fmt(g.W)}×${fmt(g.H)}`;
  const list = ctx.store.snapshots.map((snapshot) => {
    const snapProject = ctx.store.snapshotAsProject(snapshot);
    const sg = snapProject ? deriveGeometry(snapProject) : null;
    return `<li class="snapshot-item">
      <div class="snapshot-main">
        <strong>${esc(snapshot.label)}</strong>
        <span>${dateTimeText(snapshot.createdAt)}${sg ? ` · ${sg.cells} 格 · ${fmt(sg.L)}×${fmt(sg.W)}×${fmt(sg.H)} mm` : ''}</span>
      </div>
      <div class="snapshot-actions">
        <button class="btn btn-mini btn-outline" type="button" data-snap-compare="${snapshot.id}">比较</button>
        <button class="btn btn-mini btn-primary" type="button" data-snap-restore="${snapshot.id}">恢复</button>
      </div>
    </li>`;
  }).join('');

  const dialog = openDialog(`<div class="dialog-head">
      <h2>存档与历史版本</h2>
      <button class="icon-btn" type="button" data-close aria-label="关闭">${icon('close', 18)}</button>
    </div>
    <p class="dialog-copy">当前设计随时自动保存。存档用于保留“某一版特别好”的参数，最多保留 10 个。</p>
    <div class="snapshot-save">
      <label class="field">
        <span class="field-label">这次版本叫什么</span>
        <input id="snap-label" type="text" maxlength="40" value="${esc(defaultLabel)}">
      </label>
      <button class="btn btn-primary btn-small" type="button" data-snap-save>保存当前版本</button>
    </div>
    <ul class="snapshot-list">${list || '<li class="snapshot-empty">还没有存档。改出一个满意的版本后，再存一个。</li>'}</ul>
    <p class="dialog-foot">恢复存档会替换设计参数，但保留照片和材料；仍可用撤销回退。</p>`, {
    label: '存档与历史版本',
    onMount(d) {
      const input = d.querySelector('#snap-label');
      const save = () => {
        const label = input.value.trim() || `版本 ${ctx.store.snapshots.length + 1}`;
        ctx.store.saveSnapshot(label);
        closeDialog();
        toast('已保存版本。', 'success');
      };
      d.querySelector('[data-snap-save]')?.addEventListener('click', save);
      input?.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          save();
        }
      });
      d.querySelectorAll('[data-snap-compare]').forEach((button) => {
        button.addEventListener('click', () => {
          const snapshot = ctx.store.snapshots.find((item) => item.id === button.dataset.snapCompare);
          closeDialog();
          if (snapshot) openCompare(ctx, snapshot);
        });
      });
      d.querySelectorAll('[data-snap-restore]').forEach((button) => {
        button.addEventListener('click', () => {
          const snapshot = ctx.store.snapshots.find((item) => item.id === button.dataset.snapRestore);
          if (!snapshot) return;
          const ok = ctx.store.restoreSnapshot(snapshot.id);
          if (!ok) {
            toast('恢复失败，请重试。', 'error');
            return;
          }
          ctx.state.proposal = null;
          ctx.state.assistant = null;
          ctx.state.selection = normalizeSelection(ctx.store.project, ctx.state.selection);
          closeDialog();
          ctx.refresh();
          toast(`已恢复「${snapshot.label}」，可撤销。`, 'success');
        });
      });
    },
  });
  return dialog;
}

function openCompare(ctx, snapshot) {
  const current = ctx.store.project;
  const snapProject = ctx.store.snapshotAsProject(snapshot);
  if (!current || !snapProject) return;
  const diff = summarizeDiff(snapProject, current);
  const sg = deriveGeometry(snapProject);
  openDialog(`<div class="dialog-head">
      <h2>比较：${esc(snapshot.label)} → 当前</h2>
      <button class="icon-btn" type="button" data-close aria-label="关闭">${icon('close', 18)}</button>
    </div>
    <p class="dialog-copy">对比存档版本和当前设计的参数差异。这里只读，不会改动设计。</p>
    <div class="compare-summary">
      <span>存档：${sg.cells} 格 · ${fmt(sg.L)}×${fmt(sg.W)}×${fmt(sg.H)} mm</span>
      <span>${dateTimeText(snapshot.createdAt)}</span>
    </div>
    ${diff.hasChanges ? diffLines(diff, 20) : '<p class="diff-empty">存档和当前设计一样。</p>'}
    <div class="dialog-actions">
      <button class="btn btn-ghost" type="button" data-close>关闭</button>
      <button class="btn btn-primary" type="button" data-compare-restore>恢复这个存档</button>
    </div>`, {
    label: '比较存档',
    onMount(d) {
      d.querySelector('[data-compare-restore]')?.addEventListener('click', () => {
        if (!ctx.store.restoreSnapshot(snapshot.id)) {
          toast('恢复失败，请重试。', 'error');
          return;
        }
        ctx.state.proposal = null;
        ctx.state.assistant = null;
        ctx.state.selection = normalizeSelection(ctx.store.project, ctx.state.selection);
        closeDialog();
        ctx.refresh();
        toast(`已恢复「${snapshot.label}」，可撤销。`, 'success');
      });
    },
  });
}

function beginDividerDrag(event, target, ctx, previewHost) {
  if (ctx.state.proposal || event.button !== 0) return;
  const index = Number(target.dataset.part?.split('-')[1]);
  if (!index) return;
  const inner = previewHost.querySelector('.carton-inner');
  const rect = inner?.getBoundingClientRect();
  if (!rect || !rect.width) return;
  event.preventDefault();
  const project = ctx.store.project;
  const g = deriveGeometry(project);
  const startProject = clone(project);
  const startX = event.clientX;
  const mmPerPx = g.L / rect.width;
  let candidate = null;
  let moved = false;
  const hint = document.getElementById('drag-hint');

  const selectDrag = () => {
    ctx.state.selection = { type: 'divider', index };
    ctx.state.proposal = null;
  };
  selectDrag();
  document.body.classList.add('is-dragging');

  const updatePreview = (next) => {
    if (!next) return;
    previewHost.innerHTML = renderDesignSvg(next, { selection: { type: 'divider', index } });
    if (hint) hint.textContent = `${next ? '拖动中' : ''} ${fmt(g.dividers[index - 1]?.center || 0)} mm`;
  };
  updatePreview(startProject);

  const onMove = (moveEvent) => {
    const dx = moveEvent.clientX - startX;
    if (Math.abs(dx) < 3) return;
    moved = true;
    const delta = round1(dx * mmPerPx);
    const result = moveDivider(startProject, index, delta);
    if (result.ok) {
      candidate = result.project;
      previewHost.innerHTML = renderDesignSvg(candidate, { selection: { type: 'divider', index } });
      if (hint) hint.textContent = `${delta > 0 ? '右移' : '左移'} ${fmt(Math.abs(delta))} mm`;
    } else if (hint) {
      hint.textContent = result.error;
    }
  };
  const finish = (commit) => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    document.body.classList.remove('is-dragging');
    if (commit && moved && candidate) {
      ctx.store.commit(candidate, { label: `拖动分隔片 ${index}` });
      ctx.state.dismissedChangeAt = null;
      ctx.state.selection = { type: 'divider', index };
      ctx.refresh();
    } else if (!moved) {
      setSelection(ctx, { type: 'divider', index });
    } else {
      ctx.refresh();
    }
  };
  const onUp = () => finish(true);
  const onCancel = () => finish(false);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
}

export function bindWorkshop(root, ctx) {
  const project = ctx.store.project;
  if (!project) return () => {};
  const cleanups = [];
  const listen = createBindings();
  cleanups.push(() => listen.destroy());

  const on = (selector, event, handler) => {
    root.querySelectorAll(selector).forEach((element) => listen(element, event, handler));
  };

  on('[data-action="undo"]', 'click', () => doUndo(ctx));
  on('[data-action="snapshot"]', 'click', () => openSnapshots(ctx));
  on('[data-action="add-carton"]', 'click', () => {
    const result = setMaterial(ctx.store.project, 'carton', true);
    commitResult(ctx, result, '把纸盒加回方案');
  });
  on('[data-action="add-extra"]', 'click', () => {
    const result = setMaterial(ctx.store.project, 'extraBoard', true);
    commitResult(ctx, result, '确认备用纸板');
  });
  on('[data-action="confirm-carton"]', 'click', () => {
    const result = confirmMaterial(ctx.store.project, 'carton', true);
    commitResult(ctx, result, '确认纸盒材料');
    toast('材料类别已确认。', 'success');
  });
  on('[data-dims-toggle]', 'change', (event) => {
    const result = setDimensionsConfirmed(ctx.store.project, event.target.checked);
    commitResult(ctx, result, event.target.checked ? '确认内尺寸已量过' : '取消尺寸确认');
  });
  on('[data-action="toggle-dims"]', 'click', () => {
    commitResult(ctx, setDimensionsConfirmed(ctx.store.project, true), '确认内尺寸已量过');
  });
  on('[data-action="equalize"]', 'click', () => {
    commitResult(ctx, equalizeCells(ctx.store.project), '格子恢复等宽');
  });
  on('[data-action="snap-default"]', 'click', () => resetDesign(ctx));
  on('[data-action="view-steps"]', 'click', () => showSteps(ctx));
  on('[data-action="undo-change"]', 'click', () => doUndo(ctx));
  on('[data-action="dismiss-change"]', 'click', () => {
    ctx.state.dismissedChangeAt = ctx.store.lastChange?.at || Date.now();
    ctx.refresh();
  });

  root.querySelectorAll('[data-ws-tab]').forEach((button) => {
    listen(button, 'click', () => {
      ctx.state.wsTab = button.dataset.wsTab;
      updateRightTabs(root, ctx.state.wsTab);
    });
  });

  root.querySelectorAll('[data-mobile-tab]').forEach((button) => {
    listen(button, 'click', () => {
      if (button.dataset.mobileTab === 'make') {
        ctx.navigate('#/make?engine=carton');
        return;
      }
      ctx.state.mobileView = button.dataset.mobileTab;
      switchMobileTab(root, ctx.state.mobileView);
    });
  });

  root.querySelectorAll('[data-param]').forEach((input) => {
    listen.liveNumber(input, () => handleParam(input, ctx));
    listen(input, 'change', () => handleParam(input, ctx));
    listen(input, 'keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        handleParam(input, ctx);
        input.blur();
      }
    });
  });

  root.querySelectorAll('[data-cells-step]').forEach((button) => {
    listen(button, 'click', () => {
      const projectNow = ctx.store.project;
      const delta = Number(button.dataset.cellsStep);
      const result = setParam(projectNow, 'cells', projectNow.params.cells + delta);
      commitResult(ctx, result, `格子数量改为 ${projectNow.params.cells + delta} 格`);
    });
  });

  const adjust = (index, delta) => {
    const result = adjustCell(ctx.store.project, index, delta);
    commitResult(ctx, result, `第 ${index} 格${delta > 0 ? '加宽' : '收窄'} ${Math.abs(delta)} mm`);
  };
  root.querySelectorAll('[data-cell-adjust]').forEach((button) => {
    listen(button, 'click', () => {
      const [index, delta] = button.dataset.cellAdjust.split(':').map(Number);
      adjust(index, delta);
    });
  });
  root.querySelectorAll('[data-divider-move]').forEach((button) => {
    listen(button, 'click', () => {
      const [index, delta] = button.dataset.dividerMove.split(':').map(Number);
      commitResult(ctx, moveDivider(ctx.store.project, index, delta), `移动第 ${index} 片分隔片`);
    });
  });
  root.querySelectorAll('[data-select-part]').forEach((button) => {
    listen(button, 'click', () => selectPart(ctx, button.dataset.selectPart));
  });

  root.querySelectorAll('[data-mat-toggle]').forEach((input) => {
    listen(input, 'change', () => {
      const id = input.dataset.matToggle;
      const result = setMaterial(ctx.store.project, id, input.checked);
      const label = id === 'tape'
        ? (input.checked ? '加入美纹纸胶带' : '移除美纹纸胶带')
        : (input.checked ? '确认备用纸板' : '移除备用纸板');
      commitResult(ctx, result, label);
    });
  });

  const condition = root.querySelector('[data-condition]');
  listen(condition, 'change', () => {
    const result = setCartonCondition(ctx.store.project, condition.value);
    commitResult(ctx, result, `纸盒状态：${conditionLabel(condition.value)}`);
  });

  root.querySelectorAll('[data-step-toggle]').forEach((input) => {
    listen(input, 'change', () => {
      ctx.store.updateProgress(input.dataset.stepToggle, input.checked);
      ctx.refresh();
    });
  });

  root.querySelectorAll('[data-fix]').forEach((button) => {
    listen(button, 'click', () => {
      const fix = button.dataset.fix;
      if (fix === 'extraBoard' || fix === 'tape') {
        const result = setMaterial(ctx.store.project, fix, true);
        commitResult(ctx, result, fix === 'tape' ? '加入美纹纸胶带' : '确认备用纸板');
      } else if (fix === 'dims') {
        commitResult(ctx, setDimensionsConfirmed(ctx.store.project, true), '确认内尺寸已量过');
      } else if (fix === 'carton') {
        commitResult(ctx, confirmMaterial(ctx.store.project, 'carton', true), '确认纸盒材料');
      } else if (fix === 'fewer-cells') {
        const projectNow = ctx.store.project;
        commitResult(ctx, setParam(projectNow, 'cells', projectNow.params.cells - 1), '减少一格');
      } else if (fix === 'params') {
        ctx.state.wsTab = 'params';
        if (isMobile()) ctx.state.mobileView = 'design';
        ctx.refresh();
      }
    });
  });

  on('[data-action="regen-advice"]', 'click', () => {
    loadAdvice(ctx, ctx.store.project, { force: true });
  });
  if (project.material.carton.present && !ctx.state.aiAdvice) {
    setTimeout(() => {
      if (window.location.hash.startsWith('#/workshop') && !ctx.state.aiAdvice) {
        loadAdvice(ctx, ctx.store.project);
      }
    }, 0);
  }

  on('[data-action="dismiss-assistant"]', 'click', () => {
    ctx.state.assistant = null;
    ctx.refresh();
  });
  on('[data-action="discard-proposal"]', 'click', () => {
    ctx.state.proposal = null;
    ctx.refresh();
  });
  on('[data-action="apply-proposal"]', 'click', () => applyProposal(ctx));
  on('[data-action="proposal-help"]', 'click', () => {
    ctx.state.proposal = null;
    ctx.state.assistant = { text: '这些是本地规则能理解的说法：', source: 'local', help: true };
    ctx.refresh();
  });

  root.querySelectorAll('[data-view-mode]').forEach((button) => {
    listen(button, 'click', () => {
      const mode = button.dataset.viewMode === '3d' ? '3d' : '2d';
      if (ctx.state.wsView === mode) return;
      ctx.state.wsView = mode;
      ctx.refresh();
    });
  });

  const canvas3d = root.querySelector('[data-canvas-3d]');
  if (canvas3d) {
    const shown = ctx.state.proposal?.previewProject || ctx.store.project;
    const options = {
      selection: ctx.state.selection,
      view: ctx.state.cartonView3d ||= {},
    };
    const scene = bindScene(canvas3d, root.querySelector('.preview-host-3d'),
      () => render3DPreview(canvas3d, shown, options),
      (controller) => controller.update(shown, options), ctx.store.lastChange);
    const { controller } = scene;
    root.querySelectorAll('[data-action="reset-3d"]').forEach((button) => {
      listen(button, 'click', () => controller.reset());
    });
    cleanups.push(scene.destroy);
  }

  const previewHost = root.querySelector('.preview-host');
  if (previewHost && !canvas3d) {
    const onClick = (event) => {
      if (ctx.state.proposal) return;
      const target = event.target.closest('[data-part]');
      if (!target || target.closest('[data-part^="divider-"]')) return;
      selectPart(ctx, target.dataset.part);
    };
    listen(previewHost, 'click', onClick);
    const onKey = (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const target = event.target.closest('[data-part]');
      if (!target || ctx.state.proposal) return;
      event.preventDefault();
      selectPart(ctx, target.dataset.part);
    };
    listen(previewHost, 'keydown', onKey);
    const onPointerDown = (event) => {
      const target = event.target.closest('[data-part^="divider-"]');
      if (target) beginDividerDrag(event, target, ctx, previewHost);
    };
    listen(previewHost, 'pointerdown', onPointerDown);
    cleanups.push(() => {
      previewHost.removeEventListener('click', onClick);
      previewHost.removeEventListener('keydown', onKey);
      previewHost.removeEventListener('pointerdown', onPointerDown);
    });
  }

  const form = root.querySelector('[data-composer]');
  if (form) {
    const input = form.querySelector('textarea');
    listen(input, 'input', () => {
      ctx.state.draft = input.value;
    });
    listen(form, 'submit', (event) => {
      event.preventDefault();
      submitInstruction(input?.value || '', ctx);
    });
    listen(input, 'keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        form.requestSubmit();
      }
    });
    form.querySelectorAll('[data-prompt]').forEach((button) => {
      listen(button, 'click', () => {
        if (input) input.value = button.dataset.prompt;
        submitInstruction(button.dataset.prompt, ctx);
      });
    });
    form.querySelectorAll('[data-creative]').forEach((button) => {
      listen(button, 'click', () => {
        const instruction = button.dataset.creative;
        if (input) input.value = instruction;
        submitInstruction(instruction, ctx, { forceAi: true });
      });
    });
    cleanups.push(() => {});
  }

  const serviceEl = root.querySelector('#composer-mode');
  if (serviceEl) {
    checkService().then((service) => {
      ctx.state.aiService = service;
      if (!serviceEl.isConnected) return;
      serviceEl.textContent = service.online && service.text
        ? '本地规则优先 · 创意与复杂说法交给 DeepSeek'
        : service.online
          ? '本地规则可用 · 在线修改未配置'
          : '本地规则可用 · 在线修改未接通';
      serviceEl.dataset.tone = service.online && service.text ? 'ok' : 'muted';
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

  if (ctx.state.busy === 'ai') {
    const input = form?.querySelector('textarea');
    input?.focus();
  }

  return (options) => {
    document.body.classList.remove('is-dragging');
    cleanups.forEach((fn) => fn(options));
  };
}
