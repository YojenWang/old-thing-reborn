import { deriveGeometry } from './model.js';
import { createMeshMotion } from './mesh-motion.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const selectionKey = (selection) => selection ? `${selection.type}:${selection.index ?? ''}` : '';

const COLORS = {
  boxOuter: ['#c6a071', '#d8b98c', '#b78f5d', '#cda97a'],
  boxInner: ['#f1e2c6', '#e7d4b3', '#f5e8d1', '#ecdcc0'],
  rim: '#d2af80',
  floor: '#f8eedb',
  slot: '#8f6d45',
  divider: { side: '#4f715d', side2: '#5d816b', end: '#456552', top: '#7d9a85' },
  dividerSelected: { side: '#c96a49', side2: '#d57a58', end: '#b85d3f', top: '#e08a67' },
  cellSelected: 'rgba(211, 107, 75, 0.26)',
  edge: 'rgba(74, 54, 32, 0.34)',
  dividerEdge: 'rgba(30, 52, 40, 0.5)',
};

function quadFaces(g, selection) {
  const { L, W, H, t } = g;
  const x0 = -L / 2;
  const x1 = L / 2;
  const y0 = -W / 2;
  const y1 = W / 2;
  const xo0 = x0 - t;
  const xo1 = x1 + t;
  const yo0 = y0 - t;
  const yo1 = y1 + t;
  const zBottom = -t;
  const faces = [];
  let group = 'shell';
  let ordinal = 0;
  const LEFT = { x: -1, y: 0, z: 0 };
  const RIGHT = { x: 1, y: 0, z: 0 };
  const FRONT = { x: 0, y: -1, z: 0 };
  const BACK = { x: 0, y: 1, z: 0 };
  const push = (points, fill, stroke = COLORS.edge, label = '', cull = null) => {
    if (!points.length) return;
    faces.push({ points, fill, stroke, label, cull, key: `${group}:${ordinal++}` });
  };

  push([[xo0, yo0, zBottom], [xo0, yo1, zBottom], [xo0, yo1, H], [xo0, yo0, H]], COLORS.boxOuter[0], COLORS.edge, '', LEFT);
  push([[xo1, yo0, zBottom], [xo1, yo1, zBottom], [xo1, yo1, H], [xo1, yo0, H]], COLORS.boxOuter[1], COLORS.edge, '', RIGHT);
  push([[xo0, yo0, zBottom], [xo1, yo0, zBottom], [xo1, yo0, H], [xo0, yo0, H]], COLORS.boxOuter[2], COLORS.edge, '', FRONT);
  push([[xo0, yo1, zBottom], [xo1, yo1, zBottom], [xo1, yo1, H], [xo0, yo1, H]], COLORS.boxOuter[3], COLORS.edge, '', BACK);

  push([[x0, y0, zBottom], [x0, y1, zBottom], [x0, y1, H], [x0, y0, H]], COLORS.boxInner[0], COLORS.edge, '', LEFT);
  push([[x1, y0, zBottom], [x1, y1, zBottom], [x1, y1, H], [x1, y0, H]], COLORS.boxInner[1], COLORS.edge, '', RIGHT);
  push([[x0, y0, zBottom], [x1, y0, zBottom], [x1, y0, H], [x0, y0, H]], COLORS.boxInner[2], COLORS.edge, '', FRONT);
  push([[x0, y1, zBottom], [x1, y1, zBottom], [x1, y1, H], [x0, y1, H]], COLORS.boxInner[3], COLORS.edge, '', BACK);

  push([[xo0, yo0, H], [x0, yo0, H], [x0, yo1, H], [xo0, yo1, H]], COLORS.rim, COLORS.edge, '', LEFT);
  push([[x1, yo0, H], [xo1, yo0, H], [xo1, yo1, H], [x1, yo1, H]], COLORS.rim, COLORS.edge, '', RIGHT);
  push([[xo0, yo0, H], [xo1, yo0, H], [xo1, y0, H], [xo0, y0, H]], COLORS.rim, COLORS.edge, '', FRONT);
  push([[xo0, y1, H], [xo1, y1, H], [xo1, yo1, H], [xo0, yo1, H]], COLORS.rim, COLORS.edge, '', BACK);

  push([[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]], COLORS.floor, 'rgba(128, 99, 62, 0.22)');

  const slots = g.dividers.map((divider) => {
    group = `slot-${divider.index}`;
    ordinal = 0;
    const cx = x0 + divider.center;
    const half = g.slotWidth / 2;
    const z0 = H - g.slotDepth;
    push([[cx - half, y0 + 0.4, z0], [cx + half, y0 + 0.4, z0], [cx + half, y0 + 0.4, H], [cx - half, y0 + 0.4, H]], COLORS.slot, 'rgba(60, 42, 24, 0.35)', '', FRONT);
    push([[cx - half, y1 - 0.4, z0], [cx + half, y1 - 0.4, z0], [cx + half, y1 - 0.4, H], [cx - half, y1 - 0.4, H]], COLORS.slot, 'rgba(60, 42, 24, 0.35)', '', BACK);
    return { cx, half, z0 };
  });

  if (selection?.type === 'cell') {
    group = 'selection';
    ordinal = 0;
    const index = selection.index - 1;
    if (index >= 0 && index < g.cells) {
      const sx = x0 + g.cellStarts[index];
      const ex = sx + g.cellLengths[index];
      push([[sx, y0, 0.6], [ex, y0, 0.6], [ex, y1, 0.6], [sx, y1, 0.6]], COLORS.cellSelected, 'rgba(190, 89, 58, 0.55)');
    }
  }

  for (const divider of g.dividers) {
    group = `divider-${divider.index}`;
    ordinal = 0;
    const dx0 = x0 + divider.start;
    const dx1 = x0 + divider.end;
    const dy0 = -g.pieceLength / 2;
    const dy1 = g.pieceLength / 2;
    const dz = g.pieceHeight;
    const selected = selection?.type === 'divider' && selection.index === divider.index;
    const palette = selected ? COLORS.dividerSelected : COLORS.divider;
    push([[dx0, dy0, 0], [dx0, dy1, 0], [dx0, dy1, dz], [dx0, dy0, dz]], palette.side, COLORS.dividerEdge);
    push([[dx1, dy0, 0], [dx1, dy1, 0], [dx1, dy1, dz], [dx1, dy0, dz]], palette.side2, COLORS.dividerEdge);
    push([[dx0, dy0, 0], [dx1, dy0, 0], [dx1, dy0, dz], [dx0, dy0, dz]], palette.end, COLORS.dividerEdge);
    push([[dx0, dy1, 0], [dx1, dy1, 0], [dx1, dy1, dz], [dx0, dy1, dz]], palette.end, COLORS.dividerEdge);
    push([[dx0, dy0, dz], [dx1, dy0, dz], [dx1, dy1, dz], [dx0, dy1, dz]], palette.top, COLORS.dividerEdge);
  }

  return { faces, slots };
}

export function render3DPreview(canvas, project, { selection = null, view = {} } = {}) {
  const context = canvas?.getContext?.('2d');
  if (!context) {
    return { destroy() {}, reset() {} };
  }
  const motionPreference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let reduceMotion = Boolean(motionPreference?.matches);

  let g = deriveGeometry(project);
  let { faces, slots } = quadFaces(g, selection);
  let currentSelectionKey = selectionKey(selection);
  const meshState = view.mesh ||= {};
  let motion = createMeshMotion(meshState, reduceMotion);
  let maxDim = Math.max(g.L + g.t * 2, g.W + g.t * 2, g.H + g.t, 80);
  let centerZ = g.H / 2;
  const camera = { yaw: view.yaw ?? -0.62, pitch: view.pitch ?? 0.52, zoom: view.zoom ?? 1 };
  const target = { ...camera };
  const start = { yaw: -0.62, pitch: 0.52, zoom: 1 };
  let width = 1;
  let height = 1;
  let scale = 1;
  let targetScale = null;
  let frame = 0;
  let lastFrameAt = 0;
  let dragging = false;
  let last = null;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return false;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    width = rect.width;
    height = rect.height;
    if (canvas.width !== Math.round(width * dpr)) canvas.width = Math.round(width * dpr);
    if (canvas.height !== Math.round(height * dpr)) canvas.height = Math.round(height * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    const nextScale = Math.min(width / (maxDim * 1.55), height / (maxDim * 1.35));
    if (targetScale === null) scale = nextScale;
    targetScale = nextScale;
    return true;
  }

  function projectPoint(x, y, z) {
    const cosYaw = Math.cos(camera.yaw);
    const sinYaw = Math.sin(camera.yaw);
    const cosPitch = Math.cos(camera.pitch);
    const sinPitch = Math.sin(camera.pitch);
    const rx = x * cosYaw - y * sinYaw;
    const ry = x * sinYaw + y * cosYaw;
    const rz = z - centerZ;
    return {
      x: width / 2 + rx * scale * camera.zoom,
      y: height * 0.52 - (rz * cosPitch + ry * sinPitch) * scale * camera.zoom,
      depth: -ry * cosPitch + rz * sinPitch,
    };
  }

  function drawContactShadow() {
    if (camera.pitch < 0.02) return;
    const pad = Math.max(6, g.t * 3);
    const x0 = -g.L / 2 - g.t - pad;
    const x1 = g.L / 2 + g.t + pad;
    const y0 = -g.W / 2 - g.t - pad;
    const y1 = g.W / 2 + g.t + pad;
    const z = -g.t - 1;
    const corners = [
      projectPoint(x0, y0, z),
      projectPoint(x1, y0, z),
      projectPoint(x1, y1, z),
      projectPoint(x0, y1, z),
    ];
    const trace = () => {
      context.beginPath();
      context.moveTo(corners[0].x, corners[0].y);
      for (let i = 1; i < corners.length; i += 1) context.lineTo(corners[i].x, corners[i].y);
      context.closePath();
    };
    context.save();
    context.shadowColor = 'rgba(74, 55, 33, 0.2)';
    context.shadowBlur = Math.max(14, Math.min(46, width * 0.04));
    context.shadowOffsetY = Math.max(6, height * 0.012);
    context.fillStyle = 'rgba(74, 55, 33, 0.06)';
    trace();
    context.fill();
    context.restore();
  }

  function draw() {
    if (width < 20 || height < 20) return;
    context.clearRect(0, 0, width, height);
    drawContactShadow();

    const camDir = {
      x: -Math.sin(camera.yaw) * Math.cos(camera.pitch),
      y: -Math.cos(camera.yaw) * Math.cos(camera.pitch),
      z: Math.sin(camera.pitch),
    };
    const projected = motion.sample(faces)
      .filter((face) => !face.cull || face.cull.x * camDir.x + face.cull.y * camDir.y + face.cull.z * camDir.z <= 0.02)
      .map((face) => {
        const points = face.points.map(([x, y, z]) => projectPoint(x, y, z));
        return {
          points,
          fill: face.fill,
          stroke: face.stroke,
          opacity: face.opacity,
          emphasis: face.emphasis,
          depth: points.reduce((sum, point) => sum + point.depth, 0) / points.length,
        };
      })
      .sort((a, b) => a.depth - b.depth);

    for (const face of projected) {
      context.globalAlpha = face.opacity;
      context.beginPath();
      context.moveTo(face.points[0].x, face.points[0].y);
      for (let i = 1; i < face.points.length; i += 1) {
        context.lineTo(face.points[i].x, face.points[i].y);
      }
      context.closePath();
      context.fillStyle = face.fill;
      context.fill();
      if (face.stroke) {
        context.strokeStyle = face.emphasis > .1 ? `rgba(47,93,74,${.3 + face.emphasis * .45})` : face.stroke;
        context.lineWidth = 1 + (face.emphasis || 0);
        context.stroke();
      }
    }
    context.globalAlpha = 1;

    context.save();
    context.font = '600 11px "Inter", "PingFang SC", sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    for (let i = 0; i < g.cells; i += 1) {
      const cx = -g.L / 2 + g.cellStarts[i] + g.cellLengths[i] / 2;
      const point = projectPoint(cx, 0, 1.2);
      const label = String(i + 1);
      const w = context.measureText(label).width + 12;
      context.fillStyle = 'rgba(251, 248, 240, 0.86)';
      context.beginPath();
      context.roundRect(point.x - w / 2, point.y - 8, w, 16, 8);
      context.fill();
      context.fillStyle = '#4b5f53';
      context.fillText(label, point.x, point.y + 0.5);
    }
    context.restore();

    context.save();
    context.strokeStyle = 'rgba(75, 95, 83, 0.5)';
    context.lineWidth = 1;
    for (const slot of slots) {
      const top = projectPoint(slot.cx, -g.W / 2, g.H);
      if (top.y > 0 && top.y < height) {
        context.beginPath();
        context.moveTo(top.x - 4, top.y + 2);
        context.lineTo(top.x + 4, top.y + 2);
        context.stroke();
      }
    }
    context.restore();
  }

  function requestDraw() {
    if (!frame) frame = requestAnimationFrame(tick);
  }

  function tick(now) {
    frame = 0;
    const dt = lastFrameAt ? Math.min(0.05, (now - lastFrameAt) / 1000) : 1 / 60;
    lastFrameAt = now;
    const ease = reduceMotion ? 1 : 1 - Math.exp(-dt * 16);
    let active = false;
    if (Math.abs(scale - targetScale) > .0001 || Math.abs(centerZ - g.H / 2) > .001) {
      scale += (targetScale - scale) * ease;
      centerZ += (g.H / 2 - centerZ) * ease;
      active = true;
    }
    for (const key of ['yaw', 'pitch', 'zoom']) {
      const delta = target[key] - camera[key];
      if (Math.abs(delta) > 0.00035) {
        camera[key] += delta * ease;
        active = true;
      } else if (delta !== 0) {
        camera[key] = target[key];
      }
    }
    draw();
    Object.assign(view, target);
    active ||= motion.active;
    if (active) {
      requestDraw();
    } else {
      lastFrameAt = 0;
    }
  }

  function reset() {
    target.yaw = start.yaw;
    target.pitch = start.pitch;
    target.zoom = start.zoom;
    requestDraw();
  }

  const onPointerDown = (event) => {
    canvas.focus?.({ preventScroll: true });
    dragging = true;
    last = { x: event.clientX, y: event.clientY };
    canvas.setPointerCapture?.(event.pointerId);
    canvas.classList.add('is-dragging');
    event.preventDefault();
  };
  const onPointerMove = (event) => {
    if (!dragging || !last) return;
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    target.yaw += dx * 0.008;
    target.pitch = clamp(target.pitch + dy * 0.006, -0.65, 1.35);
    last = { x: event.clientX, y: event.clientY };
    requestDraw();
  };
  const endDrag = (event) => {
    if (!dragging) return;
    dragging = false;
    last = null;
    canvas.classList.remove('is-dragging');
    try { canvas.releasePointerCapture?.(event.pointerId); } catch { /* already released */ }
  };
  const onWheel = (event) => {
    event.preventDefault();
    target.zoom = clamp(target.zoom * Math.exp(-event.deltaY * 0.0012), 0.55, 2.4);
    requestDraw();
  };
  const onKey = (event) => {
    const key = event.key;
    if (key === 'ArrowLeft') target.yaw -= 0.15;
    else if (key === 'ArrowRight') target.yaw += 0.15;
    else if (key === 'ArrowUp') target.pitch = clamp(target.pitch + 0.1, -0.65, 1.35);
    else if (key === 'ArrowDown') target.pitch = clamp(target.pitch - 0.1, -0.65, 1.35);
    else if (key === '+' || key === '=') target.zoom = clamp(target.zoom * 1.12, 0.55, 2.4);
    else if (key === '-' || key === '_') target.zoom = clamp(target.zoom / 1.12, 0.55, 2.4);
    else if (key === '0') {
      reset();
      event.preventDefault();
      return;
    } else {
      return;
    }
    event.preventDefault();
    requestDraw();
  };
  const onDoubleClick = (event) => {
    event.preventDefault();
    reset();
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('keydown', onKey);
  canvas.addEventListener('dblclick', onDoubleClick);

  const observer = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => {
      if (resize()) { draw(); requestDraw(); }
    })
    : null;
  observer?.observe(canvas.parentElement || canvas);
  const onMotionPreference = () => {
    reduceMotion = motionPreference.matches;
    motion = createMeshMotion(meshState, reduceMotion);
    requestDraw();
  };
  motionPreference?.addEventListener('change', onMotionPreference);

  if (resize()) requestDraw();

  return {
    reset,
    update(nextProject, options = {}) {
      const geometryChanged = project !== nextProject;
      const nextSelectionKey = selectionKey(options.selection);
      const selectionChanged = nextSelectionKey !== currentSelectionKey;
      if (!geometryChanged && !selectionChanged) return;
      project = nextProject;
      if (geometryChanged) {
        g = deriveGeometry(project);
        maxDim = Math.max(g.L + g.t * 2, g.W + g.t * 2, g.H + g.t, 80);
        motion = createMeshMotion(meshState, reduceMotion);
        resize();
      }
      ({ faces, slots } = quadFaces(g, options.selection));
      currentSelectionKey = nextSelectionKey;
      requestDraw();
    },
    destroy() {
      observer?.disconnect();
      motionPreference?.removeEventListener('change', onMotionPreference);
      if (frame) cancelAnimationFrame(frame);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', endDrag);
      canvas.removeEventListener('pointercancel', endDrag);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('keydown', onKey);
      canvas.removeEventListener('dblclick', onDoubleClick);
    },
  };
}
