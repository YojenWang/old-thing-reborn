const ease = 'cubic-bezier(.2,.8,.2,1)';

export function createMotion(root) {
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const seen = new WeakSet();
  const reveals = new Set();
  const presses = new WeakMap();
  const disclosures = new WeakMap();
  const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver((entries) => {
    entries.forEach(({ target, isIntersecting }, index) => {
      if (!isIntersecting) return;
      observer.unobserve(target);
      reveals.delete(target);
      if (preference.matches) return;
      target.animate([{ opacity: .6, translate: '0 9px' }, { opacity: 1, translate: '0 0' }], {
        duration: 420, delay: Math.min(index * 40, 120), easing: ease,
      });
    });
  }, { threshold: .08 }) : null;

  root.addEventListener('pointerdown', (event) => {
    if (preference.matches || event.button !== 0) return;
    const button = event.target.closest('button, .btn, .idea-line');
    if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true') return;
    presses.get(button)?.cancel();
    const animation = button.animate([{ scale: '.97' }, { scale: '1' }], { duration: 260, easing: ease });
    presses.set(button, animation);
  }, { passive: true });

  root.addEventListener('click', (event) => {
    const summary = event.target.closest('summary');
    if (!summary || preference.matches || event.target.closest('a, button, input')) return;
    const details = summary.parentElement;
    if (details.tagName !== 'DETAILS') return;
    event.preventDefault();
    const previous = disclosures.get(details);
    const expanded = previous ? !previous.expanded : !details.open;
    const from = details.getBoundingClientRect().height;
    previous?.animation.cancel();
    const overflow = previous?.overflow ?? details.style.overflow;
    details.open = expanded;
    const to = details.getBoundingClientRect().height;
    details.open = true;
    details.style.overflow = 'hidden';
    const animation = details.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 240, easing: ease });
    disclosures.set(details, { expanded, animation, overflow });
    animation.onfinish = () => {
      details.open = expanded;
      details.style.overflow = overflow;
      disclosures.delete(details);
    };
    animation.oncancel = () => {
      if (disclosures.get(details)?.animation !== animation) return;
      details.open = expanded;
      details.style.overflow = overflow;
      disclosures.delete(details);
    };
  });

  root.addEventListener('change', (event) => {
    const input = event.target;
    if (!input.matches('input[data-step-toggle], input[data-concept-step]') || !input.checked || preference.matches) return;
    const item = input.closest('.step-item');
    item?.animate([{ backgroundColor: 'rgba(125,154,133,.22)', translate: '3px 0' }, {
      backgroundColor: 'transparent', translate: '0 0',
    }], { duration: 520, easing: ease });
    input.nextElementSibling?.animate([{ scale: '1.2' }, { scale: '1.06' }], { duration: 280, easing: ease });
    const completion = root.querySelector('.completion-note:not([hidden])');
    if (completion) completion.animate([{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }], { duration: 380, easing: ease });
  });

  preference.addEventListener('change', () => {
    if (preference.matches) root.getAnimations({ subtree: true }).forEach((animation) => animation.cancel());
  });

  return {
    sync() {
      reveals.forEach((node) => {
        if (!node.isConnected) { observer?.unobserve(node); reveals.delete(node); }
      });
      root.querySelectorAll('.flow-band li, .home-ai, .home-ideas, .resume, .material-panel, .goal-panel, .ai-idea-card, .make-card, .empty-panel').forEach((node) => {
        if (seen.has(node)) return;
        seen.add(node);
        if (preference.matches || !observer) return;
        reveals.add(node);
        observer.observe(node);
      });
    },
  };
}
