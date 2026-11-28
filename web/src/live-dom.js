// 更新变化的节点，保留正在编辑的控件、画布和页面容器。
function key(node) {
  if (node.nodeType !== 1) return null;
  if (node.id) return `${node.tagName}#${node.id}`;
  const identity = [...node.attributes].find(({ name }) => name.startsWith('data-')
    && !['data-tone', 'data-motion', 'data-mobile-view'].includes(name));
  if (identity) return `${node.tagName}:${identity.name}=${identity.value}`;
  const firstClass = [...node.classList].find((name) => !name.startsWith('is-'));
  return firstClass ? `${node.tagName}.${firstClass}` : node.tagName;
}

function same(a, b) {
  return a?.nodeType === b.nodeType && (b.nodeType !== 1 || key(a) === key(b));
}

export function patchDOM(host, html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const changed = new Set();
  const mark = (node) => {
    const region = node.parentElement?.closest('.view3d-dim, .change-strip, .param-note, .material-row, .make-progress');
    if (region) changed.add(region);
  };
  function patch(current, next) {
    if (current.nodeType !== 1) {
      if (current.nodeValue !== next.nodeValue) { current.nodeValue = next.nodeValue; mark(current); }
      return;
    }
    // 全屏按钮与画布包含运行时状态，由各自控制器管理。
    if (current.matches('canvas, [data-fs-toggle]')) return;
    const focused = document.activeElement === current;
    for (const attribute of [...current.attributes]) {
      if (current.tagName === 'DETAILS' && attribute.name === 'open') continue;
      if (!next.hasAttribute(attribute.name)) {
        if (attribute.name === 'class' && current.classList.contains('is-maxi')) continue;
        current.removeAttribute(attribute.name);
      }
    }
    for (const { name, value } of next.attributes) {
      if (current.tagName === 'DETAILS' && name === 'open') continue;
      if (name === 'class') {
        const runtime = ['is-maxi', 'is-ready'].filter((item) => current.classList.contains(item));
        const classes = [...new Set([...value.split(/\s+/).filter(Boolean), ...runtime])].join(' ');
        if (current.className !== classes) current.setAttribute(name, classes);
      } else if (current.getAttribute(name) !== value) current.setAttribute(name, value);
    }
    if (current.matches('input, textarea, select')) {
      if (!focused && current.type !== 'file' && current.value !== next.value) current.value = next.value;
      if (current.matches('input')) current.checked = next.checked;
    }
    children(current, next);
  }
  function children(current, next) {
    let cursor = current.firstChild;
    for (const child of [...next.childNodes]) {
      if (!same(cursor, child)) {
        let match = cursor && child.nodeType === 1 ? [...current.childNodes].find((candidate) =>
          candidate !== cursor && same(candidate, child)
          && [...current.childNodes].indexOf(candidate) >= [...current.childNodes].indexOf(cursor)) : null;
        if (match) current.insertBefore(match, cursor);
        else { match = child.cloneNode(true); current.insertBefore(match, cursor); }
        cursor = match;
      }
      patch(cursor, child);
      cursor = cursor.nextSibling;
    }
    while (cursor) { const nextSibling = cursor.nextSibling; cursor.remove(); cursor = nextSibling; }
  }
  children(host, template.content);
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    changed.forEach((node) => {
      if (!node.isConnected || !node.animate) return;
      node.getAnimations().forEach((animation) => animation.cancel());
      node.animate([{ backgroundColor: 'rgba(125,154,133,.22)' }, { backgroundColor: 'transparent' }], { duration: 700, easing: 'ease-out' });
    });
  }
}

export function createBindings() {
  const controller = new AbortController();
  const listen = (target, event, handler, options = {}) => target?.addEventListener(event, handler, {
    ...(typeof options === 'boolean' ? { capture: options } : options), signal: controller.signal,
  });
  listen.liveNumber = (input, update) => {
    let timer;
    listen(input, 'input', () => {
      clearTimeout(timer);
      if (input.value.trim() && input.validity.valid) timer = setTimeout(update, 160);
    });
    controller.signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
  };
  listen.destroy = () => controller.abort();
  return listen;
}
