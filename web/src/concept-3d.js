import { CONCEPT_COLORS, conceptBounds } from './concept-model.js';
import { createMeshMotion } from './mesh-motion.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const EDGE = 'rgba(57, 40, 23, 0.24)';
const SELECT = '#c46345';
const LIGHT = { x: -0.38, y: -0.52, z: 0.76 };

function rgb(hex) {
  if (String(hex).startsWith('rgb')) return String(hex).match(/[\d.]+/g).slice(0, 3).map(Number);
  const value = String(hex).replace('#', '');
  const n = value.length === 3
    ? value.split('').map((ch) => parseInt(ch + ch, 16))
    : [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16));
  return n;
}

function shade(hex, factor) {
  const [r, g, b] = rgb(hex);
  const mix = (value) => Math.max(0, Math.min(255, Math.round(value * factor)));
  return `rgb(${mix(r)},${mix(g)},${mix(b)})`;
}

function tint(hex, other, amount) {
  const a = rgb(hex);
  const b = rgb(other);
  return `rgb(${a.map((value, index) => Math.round(value + (b[index] - value) * amount)).join(',')})`;
}

function faceColor(part, normal, selected, hover = 0) {
  const base = CONCEPT_COLORS[part.color] || CONCEPT_COLORS.board;
  const light = 0.78 + Math.max(-0.45, Math.min(0.55, normal.x * LIGHT.x + normal.y * LIGHT.y + normal.z * LIGHT.z)) * 0.38;
  let color = shade(base, light);
  if (hover > 0.01) color = tint(color, '#f7dcb6', 0.2 * hover);
  return selected ? tint(color, SELECT, 0.24) : color;
}

function pushBox(faces, part, selected, hover = 0) {
  const [x, y, z] = part.at;
  const [sx, sy, sz] = part.size;
  const x0 = x - sx / 2;
  const x1 = x + sx / 2;
  const y0 = y - sy / 2;
  const y1 = y + sy / 2;
  const z0 = z;
  const z1 = z + sz;
  const face = (points, normal) => {
    faces.push({
      partId: part.id,
      points,
      fill: faceColor(part, normal, selected, hover),
      stroke: selected ? SELECT : EDGE,
      width: selected ? 1.8 : 0.8,
      normal,
    });
  };
  face([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], { x: -1, y: 0, z: 0 });
  face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], { x: 1, y: 0, z: 0 });
  face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], { x: 0, y: -1, z: 0 });
  face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], { x: 0, y: 1, z: 0 });
  face([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], { x: 0, y: 0, z: -1 });
  face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], { x: 0, y: 0, z: 1 });
}

function pushCylinder(faces, part, selected, hover = 0, sides = 28) {
  const [cx, cy, z0] = part.at;
  const { radius, height } = part;
  const z1 = z0 + height;
  const ring = (z) => Array.from({ length: sides }, (_, index) => {
    const angle = (index / sides) * Math.PI * 2;
    return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius, z];
  });
  const bottom = ring(z0);
  const top = ring(z1);
  for (let index = 0; index < sides; index += 1) {
    const next = (index + 1) % sides;
    const angle = ((index + 0.5) / sides) * Math.PI * 2;
    const normal = { x: Math.cos(angle), y: Math.sin(angle), z: 0 };
    const fill = faceColor(part, normal, selected, hover);
    faces.push({
      partId: part.id,
      points: [bottom[index], bottom[next], top[next], top[index]],
      fill,
      stroke: selected ? SELECT : fill,
      width: selected ? 1.8 : 1,
      normal,
    });
  }
  faces.push({
    partId: part.id,
    points: top,
    fill: faceColor(part, { x: 0, y: 0, z: 1 }, selected, hover),
    stroke: selected ? SELECT : EDGE,
    width: selected ? 1.8 : 0.8,
    normal: { x: 0, y: 0, z: 1 },
  });
  faces.push({
    partId: part.id,
    points: bottom,
    fill: faceColor(part, { x: 0, y: 0, z: -1 }, selected, hover),
    stroke: selected ? SELECT : EDGE,
    width: selected ? 1.8 : 0.8,
    normal: { x: 0, y: 0, z: -1 },
  });
}

function buildFaces(concept, selectedId, hoverId, hoverT, spread = 0, studio = false) {
  const faces = [];
  for (const [index, original] of concept.parts.entries()) {
    const part = spread ? { ...original, at: [
      original.at[0] + Math.sign(original.at[0]) * spread * 7,
      original.at[1],
      original.at[2] + (original.at[2] > 0 ? spread * (13 + index * 2.5) : 0),
    ] } : original;
    const selected = part.id === selectedId;
    const hover = part.id === hoverId ? hoverT : 0;
    if (part.shape === 'cylinder') pushCylinder(faces, part, selected, hover, studio ? 48 : 28);
    else pushBox(faces, part, selected, hover);
  }
  return faces;
}

function pointInPolygon(point, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const xi = points[i].x;
    const yi = points[i].y;
    const xj = points[j].x;
    const yj = points[j].y;
    const intersect = (yi > point.y) !== (yj > point.y)
      && point.x < ((xj - xi) * (point.y - yi)) / (yj - yi || 1e-6) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function renderConcept3D(canvas, concept, {
  selectedId = null,
  onSelect = null,
  interactive = true,
  view = null,
  wheel = true,
  autoSpin = 0,
  studio = false,
} = {}) {
  const context = canvas?.getContext?.('2d');
  if (!context || !concept?.parts?.length) {
    return { destroy() {}, reset() {} };
  }
  const motionPreference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let reduceMotion = Boolean(motionPreference?.matches);
  let spin = reduceMotion ? 0 : autoSpin;
  const meshState = view ? (view.mesh ||= {}) : {};
  let motion = createMeshMotion(meshState, reduceMotion);
  let userControlled = false;
  const presentation = { spread: 0, wire: 0 };
  const presentationTarget = { ...presentation };

  let bounds = conceptBounds(concept);
  let maxDim = Math.max(bounds.L, bounds.W, bounds.H, 70);
  let centerZ = bounds.H / 2;
  const camera = {
    yaw: Number.isFinite(view?.yaw) ? view.yaw : -0.66,
    pitch: Number.isFinite(view?.pitch) ? clamp(view.pitch, -0.65, 1.35) : 0.5,
    zoom: Number.isFinite(view?.zoom) ? view.zoom : 1,
  };
  const target = { ...camera };
  const start = { yaw: -0.66, pitch: 0.5, zoom: 1 };
  const syncView = () => {
    if (!view) return;
    view.yaw = target.yaw;
    view.pitch = target.pitch;
    view.zoom = target.zoom;
  };
  let width = 1;
  let height = 1;
  let scale = 1;
  let targetScale = null;
  let frame = 0;
  let lastFrameAt = 0;
  let dragging = false;
  let inView = true;
  let last = null;
  let moved = 0;
  let projectedFaces = [];
  let hoverId = null;
  let hoverT = 0;
  let labelAt = performance.now();

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return false;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    width = rect.width;
    height = rect.height;
    if (canvas.width !== Math.round(width * dpr)) canvas.width = Math.round(width * dpr);
    if (canvas.height !== Math.round(height * dpr)) canvas.height = Math.round(height * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    const nextScale = Math.min(width / (maxDim * 1.58), height / (maxDim * 1.34));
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
      y: height * 0.55 - (rz * cosPitch + ry * sinPitch) * scale * camera.zoom,
      depth: -ry * cosPitch + rz * sinPitch,
    };
  }

  function drawGround() {
    if (camera.pitch < 0.02) return;
    if (studio) {
      for (const part of concept.parts.filter((item) => item.at[2] < 1)) {
        const point = projectPoint(part.at[0], part.at[1], 0);
        const radius = (part.radius || Math.max(...part.size.slice(0, 2)) / 2) * scale * camera.zoom * 1.65;
        context.save();
        context.translate(point.x, point.y + 5);
        context.scale(1, .22 + camera.pitch * .25);
        const gradient = context.createRadialGradient(0, 0, 0, 0, 0, radius);
        gradient.addColorStop(0, 'rgba(50,60,43,.22)');
        gradient.addColorStop(.4, 'rgba(50,60,43,.1)');
        gradient.addColorStop(1, 'rgba(50,60,43,0)');
        context.fillStyle = gradient;
        context.beginPath();
        context.arc(0, 0, radius, 0, Math.PI * 2);
        context.fill();
        context.restore();
      }
      return;
    }
    const inset = 4;
    const y0 = bounds.minY - inset;
    const y1 = bounds.maxY + inset;
    const x0 = bounds.minX - inset;
    const x1 = bounds.maxX + inset;
    const corners = [
      projectPoint(x0, y0, 0),
      projectPoint(x1, y0, 0),
      projectPoint(x1, y1, 0),
      projectPoint(x0, y1, 0),
    ];
    const trace = () => {
      context.beginPath();
      context.moveTo(corners[0].x, corners[0].y);
      for (let i = 1; i < corners.length; i += 1) context.lineTo(corners[i].x, corners[i].y);
      context.closePath();
    };
    context.save();
    context.shadowColor = 'rgba(74, 55, 33, 0.2)';
    context.shadowBlur = Math.max(16, Math.min(52, width * 0.045));
    context.shadowOffsetY = Math.max(6, height * 0.012);
    context.fillStyle = 'rgba(93, 70, 43, 0.07)';
    trace();
    context.fill();
    context.restore();
    context.strokeStyle = 'rgba(93, 70, 43, 0.12)';
    context.lineWidth = 1;
    trace();
    context.stroke();
  }

  function draw() {
    if (width < 20 || height < 20) return;
    context.clearRect(0, 0, width, height);
    drawGround();

    const camDir = {
      x: -Math.sin(camera.yaw) * Math.cos(camera.pitch),
      y: -Math.cos(camera.yaw) * Math.cos(camera.pitch),
      z: Math.sin(camera.pitch),
    };
    const faces = motion.sample(buildFaces(concept, selectedId, hoverId, hoverT, presentation.spread, studio));
    projectedFaces = faces
      .filter((face) => face.normal.x * camDir.x + face.normal.y * camDir.y + face.normal.z * camDir.z > 0.015)
      .map((face) => {
        const points = face.points.map(([x, y, z]) => projectPoint(x, y, z));
        return {
          ...face,
          points,
          depth: points.reduce((sum, point) => sum + point.depth, 0) / points.length,
        };
      })
      .sort((a, b) => a.depth - b.depth);

    for (const face of projectedFaces) {
      context.globalAlpha = face.opacity * (1 - presentation.wire * .58);
      context.beginPath();
      context.moveTo(face.points[0].x, face.points[0].y);
      for (let i = 1; i < face.points.length; i += 1) {
        context.lineTo(face.points[i].x, face.points[i].y);
      }
      context.closePath();
      context.fillStyle = face.fill;
      context.fill();
      context.globalAlpha = face.opacity;
      context.strokeStyle = face.emphasis > .1 ? `rgba(47,93,74,${.3 + face.emphasis * .45})` : face.stroke;
      context.lineWidth = face.width + (face.emphasis || 0) + presentation.wire * .5;
      if (studio && presentation.wire > .1) {
        context.strokeStyle = 'rgba(47,93,74,.22)';
        context.lineWidth = .7;
      }
      context.stroke();
    }
    context.globalAlpha = 1;

    const selected = concept.parts.find((part) => part.id === selectedId);
    if (selected) {
      const progress = reduceMotion ? 1 : clamp((performance.now() - labelAt) / 240, 0, 1);
      const ease = 1 - (1 - progress) ** 3;
      if (progress < 1) requestDraw();
      const lift = (1 - ease) * 5;
      const boundsZ = selected.shape === 'box' ? selected.size[2] : selected.height;
      const point = projectPoint(selected.at[0], selected.at[1], selected.at[2] + boundsZ / 2);
      context.save();
      context.globalAlpha = ease;
      context.font = '600 11px "Inter", "PingFang SC", sans-serif';
      const label = selected.name;
      const textWidth = context.measureText(label).width;
      const w = textWidth + 18;
      context.fillStyle = 'rgba(251, 247, 238, 0.96)';
      context.strokeStyle = 'rgba(196, 99, 69, 0.35)';
      context.lineWidth = 1;
      context.beginPath();
      context.roundRect(point.x - w / 2, point.y - 9 + lift, w, 18, 9);
      context.fill();
      context.stroke();
      context.fillStyle = '#9d4f36';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(label, point.x, point.y + 0.5 + lift);
      context.restore();
    }
  }

  function hitTest(event) {
    const rect = canvas.getBoundingClientRect();
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    for (let index = projectedFaces.length - 1; index >= 0; index -= 1) {
      if (pointInPolygon(point, projectedFaces[index].points)) return projectedFaces[index].partId;
    }
    return null;
  }

  function pick(event) {
    if (!onSelect) return;
    onSelect(hitTest(event));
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
    for (const key of ['spread', 'wire']) {
      const delta = presentationTarget[key] - presentation[key];
      if (Math.abs(delta) > .0005) {
        presentation[key] += delta * (reduceMotion ? 1 : 1 - Math.exp(-dt * 6));
        active = true;
      } else presentation[key] = presentationTarget[key];
    }
    if (Math.abs(scale - targetScale) > .0001 || Math.abs(centerZ - bounds.H / 2) > .001) {
      scale += (targetScale - scale) * ease;
      centerZ += (bounds.H / 2 - centerZ) * ease;
      active = true;
    }
    if (spin && inView && !userControlled && !document.hidden) {
      active = true;
      if (!dragging) {
        const step = spin * dt;
        target.yaw += step;
        camera.yaw += step;
        // 两个角度同步回绕，保持追赶差值不变，也避免长时间累计大数值丢精度。
        if (target.yaw > Math.PI) { target.yaw -= Math.PI * 2; camera.yaw -= Math.PI * 2; }
        else if (target.yaw < -Math.PI) { target.yaw += Math.PI * 2; camera.yaw += Math.PI * 2; }
      }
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
    const wantHover = hoverId ? 1 : 0;
    if (Math.abs(wantHover - hoverT) > 0.004) {
      hoverT += (wantHover - hoverT) * ease;
      active = true;
    } else {
      hoverT = wantHover;
    }
    syncView();
    draw();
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
    syncView();
    requestDraw();
  }

  const setHover = (id) => {
    if (id === hoverId) return;
    hoverId = id;
    canvas.classList.toggle('is-hovering', Boolean(id));
    requestDraw();
  };

  const onPointerDown = (event) => {
    if (!interactive) return;
    canvas.focus?.({ preventScroll: true });
    dragging = true;
    userControlled = true;
    moved = 0;
    last = { x: event.clientX, y: event.clientY };
    setHover(null);
    canvas.setPointerCapture?.(event.pointerId);
    canvas.classList.add('is-dragging');
    event.preventDefault();
  };
  const onPointerMove = (event) => {
    if (!interactive) return;
    if (!dragging || !last) {
      if (event.pointerType !== 'touch') setHover(hitTest(event));
      return;
    }
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    moved += Math.abs(dx) + Math.abs(dy);
    target.yaw += dx * 0.008;
    target.pitch = clamp(target.pitch + dy * 0.006, -0.65, 1.35);
    last = { x: event.clientX, y: event.clientY };
    requestDraw();
  };
  const endDrag = (event) => {
    if (!dragging) return;
    const shouldPick = moved < 5;
    dragging = false;
    last = null;
    canvas.classList.remove('is-dragging');
    try { canvas.releasePointerCapture?.(event.pointerId); } catch { /* already released */ }
    if (shouldPick) {
      pick(event);
    } else if (event.pointerType !== 'touch') {
      setHover(hitTest(event));
    }
  };
  const onPointerLeave = () => {
    if (!dragging) setHover(null);
  };
  const onWheel = (event) => {
    userControlled = true;
    // 滚轮用来缩放模型，不能同时把页面滚走。
    event.preventDefault();
    target.zoom = clamp(target.zoom * Math.exp(-event.deltaY * 0.0012), 0.55, 2.4);
    requestDraw();
  };
  const onKey = (event) => {
    if (!interactive) return;
    userControlled = true;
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
    syncView();
    requestDraw();
  };
  const onDoubleClick = (event) => {
    if (!interactive) return;
    event.preventDefault();
    reset();
  };

  if (interactive) {
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('pointerleave', onPointerLeave);
    if (wheel) canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('keydown', onKey);
    canvas.addEventListener('dblclick', onDoubleClick);
  }

  const observer = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => {
      if (resize()) { draw(); requestDraw(); }
    })
    : null;
  observer?.observe(canvas.parentElement || canvas);
  // 滚出视口就停掉自转，避免长页面里持续重绘看不见的画布。
  const viewWatcher = spin && typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      if (inView) requestDraw();
    }, { threshold: 0.01 })
    : null;
  viewWatcher?.observe(canvas);
  const onVisibility = () => { if (!document.hidden) requestDraw(); };
  document.addEventListener('visibilitychange', onVisibility);
  const onMotionPreference = () => {
    reduceMotion = motionPreference.matches;
    spin = reduceMotion ? 0 : autoSpin;
    motion = createMeshMotion(meshState, reduceMotion);
    requestDraw();
  };
  motionPreference?.addEventListener('change', onMotionPreference);
  if (resize()) requestDraw();

  return {
    reset,
    present(pose) {
      presentationTarget.spread = pose.spread ?? 0;
      presentationTarget.wire = pose.wire ?? 0;
      if (!userControlled && !dragging) {
        for (const key of ['yaw', 'pitch', 'zoom']) {
          if (Number.isFinite(pose[key])) target[key] = pose[key];
        }
      }
      requestDraw();
    },
    update(nextConcept, options = {}) {
      const geometryChanged = concept !== nextConcept;
      const oldSelection = selectedId;
      const nextSelection = options.selectedId ?? null;
      const selectionChanged = oldSelection !== nextSelection;
      if (!geometryChanged && !selectionChanged && !options.reset) return;
      concept = nextConcept;
      selectedId = nextSelection;
      if (selectionChanged) labelAt = performance.now();
      if (geometryChanged) {
        bounds = conceptBounds(concept);
        maxDim = Math.max(bounds.L, bounds.W, bounds.H, 70);
        motion = createMeshMotion(meshState, reduceMotion);
        resize();
      }
      if (options.reset) reset();
      requestDraw();
    },
    destroy() {
      observer?.disconnect();
      viewWatcher?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      motionPreference?.removeEventListener('change', onMotionPreference);
      if (frame) cancelAnimationFrame(frame);
      if (interactive) {
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerup', endDrag);
        canvas.removeEventListener('pointercancel', endDrag);
        canvas.removeEventListener('pointerleave', onPointerLeave);
        canvas.removeEventListener('wheel', onWheel);
        canvas.removeEventListener('keydown', onKey);
        canvas.removeEventListener('dblclick', onDoubleClick);
      }
    },
  };
}
