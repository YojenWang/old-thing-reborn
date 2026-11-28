import { icon } from './ui.js';

function nativeElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

export function bind3dFullscreen(host, cleanups = []) {
  if (!host) return;
  const button = host.querySelector('[data-fs-toggle]');
  if (!button) return;
  let fallback = false;

  const mark = () => {
    const on = nativeElement() === host || fallback;
    host.classList.toggle('is-maxi', fallback);
    document.body.classList.toggle('has-3d-maxi', on);
    // 放大期间锁掉根元素滚动：只锁 body 在移动端挡不住上划，锁 html 才生效。
    document.documentElement.classList.toggle('is-3d-maxi', on);
    button.classList.toggle('is-on', on);
    button.innerHTML = icon(on ? 'shrink' : 'expand', 15);
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', on ? '退出全屏' : '全屏查看 3D');
    button.title = on ? '退出全屏（Esc）' : '全屏查看 3D';
  };

  const onChange = () => {
    if (nativeElement() !== host) fallback = false;
    mark();
  };

  const onClick = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (nativeElement() === host) {
      try { await document.exitFullscreen?.(); } catch { /* already closed */ }
      return;
    }
    if (fallback) {
      fallback = false;
      mark();
      return;
    }
    const request = host.requestFullscreen || host.webkitRequestFullscreen;
    if (request) {
      try {
        await request.call(host);
        mark();
        return;
      } catch {
        // Some mobile browsers expose the API but reject it without a user gesture.
      }
    }
    fallback = true;
    mark();
  };

  const onKey = (event) => {
    if (event.key === 'Escape' && fallback) {
      fallback = false;
      mark();
    }
  };

  button.addEventListener('click', onClick);
  document.addEventListener('fullscreenchange', onChange);
  document.addEventListener('webkitfullscreenchange', onChange);
  document.addEventListener('keydown', onKey);

  cleanups.push(() => {
    button.removeEventListener('click', onClick);
    document.removeEventListener('fullscreenchange', onChange);
    document.removeEventListener('webkitfullscreenchange', onChange);
    document.removeEventListener('keydown', onKey);
    if (nativeElement() === host) {
      try { document.exitFullscreen?.(); } catch { /* already closed */ }
    }
    fallback = false;
    host.classList.remove('is-maxi');
    document.body.classList.remove('has-3d-maxi');
    document.documentElement.classList.remove('is-3d-maxi');
  });
}