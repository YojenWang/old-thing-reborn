import { bind3dFullscreen } from './fullscreen.js';

const scenes = new WeakMap();

export function bindScene(canvas, host, create, update, feedback = null) {
  let scene = scenes.get(canvas);
  if (scene) {
    update(scene.controller);
    if (feedback?.at && feedback.at !== scene.stamp) {
      scene.badge?.remove();
      const badge = document.createElement('div');
      badge.className = 'scene-change';
      badge.setAttribute('role', 'status');
      badge.textContent = feedback.label || '结构已更新';
      host.append(badge);
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const animation = badge.animate([
        { opacity: 0, transform: reduced ? 'none' : 'translateY(-5px)' },
        { opacity: 1, transform: 'none', offset: .15 },
        { opacity: 1, transform: 'none', offset: .8 },
        { opacity: 0, transform: 'none' },
      ], { duration: 1600, easing: 'ease-out' });
      animation.onfinish = () => badge.remove();
      animation.oncancel = () => badge.remove();
      scene.badge = badge;
    }
    scene.stamp = feedback?.at;
  }
  else {
    scene = { controller: create(), cleanups: [], stamp: feedback?.at };
    bind3dFullscreen(host, scene.cleanups);
    scenes.set(canvas, scene);
  }
  return {
    controller: scene.controller,
    destroy(options) {
      if (options?.updating && canvas.isConnected) return;
      scene.controller.destroy();
      scene.badge?.remove();
      scene.cleanups.forEach((cleanup) => cleanup());
      scenes.delete(canvas);
    },
  };
}
