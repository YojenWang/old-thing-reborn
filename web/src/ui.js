const ICONS = {
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6"/></svg>',
  camera: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8.5h3l1.6-2.2h6.8L17 8.5h3v10H4Z"/><circle cx="12" cy="13.2" r="3.3"/></svg>',
  box: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3.5 8 8.5-5 8.5 5v8L12 21l-8.5-5Z"/><path d="m3.5 8 8.5 4 8.5-4M12 12v9"/></svg>',
  ruler: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="8.5" width="18" height="7" rx="1.5"/><path d="M7 8.5v3M11 8.5v4M15 8.5v3M19 8.5v4"/></svg>',
  knife: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18.5 16.5 6a3 3 0 0 1 4.2 4.2L8 20.5H4Z"/><path d="m13.5 9 3.4 3.4"/></svg>',
  tape: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M17.7 6.3 9 15"/></svg>',
  undo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5 4 9.5 8.5 14"/><path d="M4 9.5h9.7a5.6 5.6 0 0 1 0 11.2H10"/></svg>',
  save: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h11l3 3v13H5Z"/><path d="M8 4v6h8V4M8 20v-6h8v6"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 6.8"/></svg>',
  alert: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 3 20h18Z"/><path d="M12 9.5v4.5M12 17.2v.2"/></svg>',
  eye: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.6"/></svg>',
  chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4Z"/><path d="M8 9h8M8 12.5h5"/></svg>',
  layers: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5Z"/><path d="m3 12.5 9 5 9-5M3 17l9 5 9-5"/></svg>',
  download: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/></svg>',
  down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10.5l5 5 5-5"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2 6.3"/><path d="M20 5v6h-6"/></svg>',
  book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H20v16H7.5A2.5 2.5 0 0 0 5 21.5Z"/><path d="M5 18.5A2.5 2.5 0 0 1 7.5 16H20"/></svg>',
  info: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.7v.2"/></svg>',
  expand: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H4v5M15 4h5v5M20 15v5h-5M4 15v5h5"/></svg>',
  shrink: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h5V4M20 9h-5V4M20 15h-5v5M4 15h5v5"/></svg>',
};

export function icon(name, size = 20) {
  const svg = ICONS[name] || ICONS.info;
  return svg.replace('<svg ', `<svg width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false" `);
}

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

export function replayEnter(el, className) {
  if (!el) return;
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
}

export function brand(href = '#/') {
  return `<a class="brand" href="${href}" aria-label="旧物重塑，回到首页">
    <span class="brand-mark"><img src="assets/favicon.svg" alt="" width="34" height="34"></span>
    <span class="brand-name">旧物重塑</span>
  </a>`;
}

export function siteHeader({ current = '', actions = '' } = {}) {
  const links = [
    ['materials', '#/materials', '材料'],
    ['ideas', '#/ideas', '用途'],
    ['workshop', '#/workshop', '工作台'],
    ['make', '#/make', '制作'],
  ];
  const nav = links.map(([id, href, label]) => (
    `<a href="${href}"${current === id ? ' aria-current="page"' : ''}>${label}</a>`
  )).join('');
  return `<header class="site-header">
    ${brand()}
    <nav class="site-nav" aria-label="主要导航">${nav}</nav>
    <div class="site-header-actions">${actions}</div>
  </header>`;
}

export function workbenchSwitch(engine, { cartonPresent = false, hasConcept = false } = {}) {
  const modes = [
    ['carton', '#/workshop?engine=carton', '纸盒分隔', cartonPresent ? '模板尺寸与分格' : '需要一只纸盒', 'box'],
    ['concept', '#/workshop?engine=concept', 'AI 自由建模', hasConcept ? '3D 结构可继续改' : '按材料生成 3D', 'layers'],
  ];
  return `<nav class="ws-engine" aria-label="工作台模式">
    <span class="ws-engine-tag">工作台模式</span>
    <div class="ws-engine-tabs">
      ${modes.map(([id, href, label, hint, iconName]) => `<a class="ws-engine-tab${engine === id ? ' is-active' : ''}" href="${href}"${engine === id ? ' aria-current="page"' : ''}>
        ${icon(iconName, 16)}
        <span><strong>${label}</strong><small>${hint}</small></span>
      </a>`).join('')}
    </div>
  </nav>`;
}

export function siteFooter() {
  return `<footer class="site-footer">
    <div class="foot-brand">
      <span class="foot-mark"><img src="assets/favicon.svg" alt="" width="18" height="18"></span>
      <span>函数未定义</span>
      <span class="dot" aria-hidden="true">·</span>
      <span>2026 Qoder 高校创造力大赛</span>
      <span class="dot" aria-hidden="true">·</span>
      <span>Hack4Good 环保方向</span>
    </div>
    <p>在线能力：智谱 GLM-4V-Flash 看图识别，DeepSeek-Chat 生成创意、3D 概念方案、分格、步骤和收纳建议；均由服务端调用，页面不保存任何密钥。尺寸计算、结构校验、3D 渲染与存档在本地完成。</p>
  </footer>`;
}

export function statusBadge(status, { compact = false } = {}) {
  const map = {
    ready: ['可进入制作', 'ok'],
    unconfirmed: ['待确认设计', 'warn'],
    blocked: ['暂不可制作', 'muted'],
  };
  const [label, tone] = map[status] || map.blocked;
  return `<span class="status status-${tone}${compact ? ' status-compact' : ''}">
    <span class="status-dot" aria-hidden="true"></span>${label}
  </span>`;
}

export function timeText(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function dateTimeText(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return `${d.getMonth() + 1}月${d.getDate()}日 ${timeText(ts)}`;
}

export function toast(message, tone = 'info') {
  const host = document.getElementById('toast-region');
  if (!host) return;
  const el = document.createElement('div');
  el.className = `toast toast-${tone}`;
  el.setAttribute('role', tone === 'error' ? 'alert' : 'status');
  el.textContent = message;
  host.append(el);
  setTimeout(() => el.classList.add('toast-leave'), 3400);
  setTimeout(() => el.remove(), 3900);
}

export function openDialog(innerHtml, { label = '对话框', onMount } = {}) {
  const dialog = document.getElementById('app-dialog');
  if (!dialog) return null;
  dialog.innerHTML = `<div class="dialog-body">${innerHtml}</div>`;
  dialog.setAttribute('aria-label', label);
  if (!dialog.open) dialog.showModal();
  dialog.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => closeDialog());
  });
  dialog.onclick = (event) => {
    if (event.target === dialog) closeDialog();
  };
  dialog.onCancel = (event) => {
    event.preventDefault();
    closeDialog();
  };
  if (onMount) onMount(dialog);
  return dialog;
}

export function closeDialog() {
  const dialog = document.getElementById('app-dialog');
  if (!dialog) return;
  if (dialog.open) dialog.close();
  dialog.innerHTML = '';
  dialog.onclick = null;
  dialog.onCancel = null;
}

export function confirmDialog({
  title,
  body,
  confirmLabel = '确认',
  cancelLabel = '取消',
  tone = 'default',
}) {
  return new Promise((resolve) => {
    const dialog = openDialog(`
      <div class="dialog-head">
        <h2>${esc(title)}</h2>
        <button class="icon-btn" type="button" data-close aria-label="关闭">${icon('close', 18)}</button>
      </div>
      <p class="dialog-copy">${body}</p>
      <div class="dialog-actions">
        <button class="btn btn-ghost" type="button" data-close>${esc(cancelLabel)}</button>
        <button class="btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}" type="button" data-confirm>${esc(confirmLabel)}</button>
      </div>
    `, {
      label: title,
      onMount(d) {
        d.querySelector('[data-confirm]').addEventListener('click', () => {
          closeDialog();
          resolve(true);
        });
        d.addEventListener('close', () => resolve(false), { once: true });
      },
    });
    if (!dialog) resolve(false);
  });
}

export function flowRail(active) {
  const steps = [
    [1, '材料', '照片或示例', '#/materials'],
    [2, '用途', '选一个方向', '#/ideas'],
    [3, '设计', '改 3D 结构', '#/workshop'],
    [4, '制作', '下料与步骤', '#/make'],
  ];
  return `<ol class="flow-rail" aria-label="制作流程">
    ${steps.map(([n, label, hint, href]) => `<li class="${active === n ? 'is-active' : active > n ? 'is-done' : ''}">
      <a class="rail-link" href="${href}"${active === n ? ' aria-current="step"' : ''}>
        <span class="rail-num">${active > n ? icon('check', 13) : n}</span>
        <span><strong>${label}</strong><small>${hint}</small></span>
      </a>
    </li>`).join('')}
  </ol>`;
}

export function emptyState({ iconName = 'box', title, body, action = '' }) {
  return `<div class="empty-state">
    <span class="empty-icon">${icon(iconName, 28)}</span>
    <h3>${esc(title)}</h3>
    <p>${esc(body)}</p>
    ${action}
  </div>`;
}

export function mm(value) {
  const n = Number(value);
  return `${Number.isInteger(n) ? n : n.toFixed(1)} mm`;
}
