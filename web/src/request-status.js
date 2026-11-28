import { esc } from './ui.js';

export function requestStatus({ title, detail = '', startedAt = Date.now() }) {
  return `<div class="request-status" role="status">
    <strong>${esc(title)}</strong>
    ${detail ? `<p>${esc(detail)}</p>` : ''}
    <span class="request-clock" data-request-started="${Number(startedAt)}" aria-live="off">正在等待响应</span>
    <p class="request-patience" data-request-patience hidden>这次响应较慢，原有内容会保留，无需重复提交。</p>
  </div>`;
}

export function createRequestClock(root) {
  function tick() {
    root.querySelectorAll('[data-request-started]').forEach((element) => {
      const seconds = Math.max(0, Math.floor((Date.now() - Number(element.dataset.requestStarted)) / 1000));
      element.textContent = `已等待 ${seconds} 秒`;
      const note = element.parentElement.querySelector('[data-request-patience]');
      if (note) note.hidden = seconds < 20;
    });
  }
  let timer;
  return {
    sync() {
      clearInterval(timer);
      tick();
      if (root.querySelector('[data-request-started]')) timer = setInterval(tick, 1000);
    },
  };
}
