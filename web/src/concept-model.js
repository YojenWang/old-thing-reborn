export const CONCEPT_COLORS = {
  board: '#c9a675',
  kraft: '#b98f5d',
  inner: '#efdfc3',
  green: '#4f715d',
  accent: '#d17351',
  soft: '#e3d2b3',
  dark: '#5a4733',
  soil: '#705a3d',
  clear: '#b8cfd4',
  white: '#f4eee2',
  black: '#343936',
  red: '#b85445',
  blue: '#54778b',
  yellow: '#d2ad54',
};

export const CONCEPT_LIMITS = {
  length: { min: 40, max: 620, step: 5, unit: 'mm', axis: 'L' },
  width: { min: 30, max: 440, step: 5, unit: 'mm', axis: 'W' },
  height: { min: 12, max: 380, step: 5, unit: 'mm', axis: 'H' },
};

const SHAPES = new Set(['box', 'cylinder']);
const MAX_PARTS = 28;
const clone = (value) => JSON.parse(JSON.stringify(value));
const num = (value) => (typeof value === 'number' ? value : Number(value));

export function round1(value) {
  return Math.round(value * 10) / 10;
}

function text(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function finite(value, min, max) {
  const n = num(value);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return round1(n);
}

function point(value) {
  if (!Array.isArray(value) || value.length !== 3) return null;
  const x = finite(value[0], -320, 320);
  const y = finite(value[1], -240, 240);
  const z = finite(value[2], 0, 380);
  return x === null || y === null || z === null ? null : [x, y, z];
}

function normalizePart(raw, index) {
  if (!raw || typeof raw !== 'object' || !SHAPES.has(raw.shape)) return null;
  const name = text(raw.name, 24);
  if (name.length < 2) return null;
  const at = point(raw.at);
  if (!at) return null;
  const color = Object.hasOwn(CONCEPT_COLORS, raw.color) ? raw.color : 'board';
  const id = (text(raw.id, 28).replace(/[^a-zA-Z0-9_-]/g, '') || `p${index + 1}`);
  if (raw.shape === 'box') {
    if (!Array.isArray(raw.size) || raw.size.length !== 3) return null;
    const size = raw.size.map((value) => finite(value, 1, 520));
    if (size.some((value) => value === null)) return null;
    return { id, name, shape: 'box', at, size, color };
  }
  const radius = finite(raw.radius, 2, 240);
  const height = finite(raw.height, 2, 340);
  if (radius === null || height === null) return null;
  return { id, name, shape: 'cylinder', at, radius, height, color };
}

export function conceptBounds(conceptOrParts) {
  const parts = Array.isArray(conceptOrParts) ? conceptOrParts : conceptOrParts?.parts;
  if (!Array.isArray(parts) || !parts.length) {
    return { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0, L: 0, W: 0, H: 0 };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const part of parts) {
    const [x, y, z] = part.at;
    const rx = part.shape === 'box' ? part.size[0] / 2 : part.radius;
    const ry = part.shape === 'box' ? part.size[1] / 2 : part.radius;
    const height = part.shape === 'box' ? part.size[2] : part.height;
    minX = Math.min(minX, x - rx);
    maxX = Math.max(maxX, x + rx);
    minY = Math.min(minY, y - ry);
    maxY = Math.max(maxY, y + ry);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z + height);
  }
  return {
    minX,
    maxX,
    minY,
    maxY,
    minZ,
    maxZ,
    L: round1(maxX - minX),
    W: round1(maxY - minY),
    H: round1(maxZ - minZ),
  };
}

function normalizeSteps(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((step) => step && typeof step === 'object')
    .map((step, index) => ({
      id: `s${index + 1}`,
      title: text(step.title, 40),
      body: text(step.body, 280),
      check: text(step.check, 120),
    }))
    .filter((step) => step.title.length >= 2 && step.body.length >= 6)
    .slice(0, 10);
}

function normalizeMaterials(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      name: text(item.name, 24),
      qty: text(item.qty, 18),
      spec: text(item.spec, 40),
    }))
    .filter((item) => item.name.length >= 1)
    .slice(0, 10);
}

export function normalizeConcept(raw, meta = {}) {
  if (!raw || typeof raw !== 'object') throw new Error('方案数据无法识别。');
  const title = text(raw.title, 40);
  const summary = text(raw.summary, 220);
  if (!title || summary.length < 6) throw new Error('方案缺少标题或说明。');
  if (!Array.isArray(raw.parts) || raw.parts.length < 3) throw new Error('方案部件不足。');
  const seen = new Set();
  const parts = [];
  for (const [index, entry] of raw.parts.slice(0, MAX_PARTS + 4).entries()) {
    const part = normalizePart(entry, index);
    if (!part) continue;
    let id = part.id;
    if (seen.has(id)) id = `${id}-${index + 1}`;
    seen.add(id);
    parts.push({ ...part, id });
  }
  if (parts.length < 3) throw new Error('方案没有足够的有效部件。');
  const rawBounds = conceptBounds(parts);
  if (rawBounds.L < 40 || rawBounds.L > 620 || rawBounds.W < 30 || rawBounds.W > 440 || rawBounds.H < 12 || rawBounds.H > 380) {
    throw new Error('方案尺寸超出可探索范围。');
  }
  const dx = -(rawBounds.minX + rawBounds.maxX) / 2;
  const dy = -(rawBounds.minY + rawBounds.maxY) / 2;
  const dz = -rawBounds.minZ;
  for (const part of parts) {
    part.at = [round1(part.at[0] + dx), round1(part.at[1] + dy), round1(part.at[2] + dz)];
  }
  const bounds = conceptBounds(parts);
  const steps = normalizeSteps(raw.steps);
  if (steps.length < 3) throw new Error('方案缺少制作步骤。');
  const safety = Array.isArray(raw.safety)
    ? raw.safety.map((item) => text(item, 80)).filter(Boolean).slice(0, 5)
    : [];
  const checks = Array.isArray(raw.checks)
    ? raw.checks.map((item) => text(item, 80)).filter(Boolean).slice(0, 5)
    : [];
  const source = {
    ideaKey: text(raw.source?.ideaKey || meta.ideaKey, 180),
    ideaTitle: text(raw.source?.ideaTitle || meta.ideaTitle, 80),
    summary: text(raw.source?.summary || meta.summary, 220),
    materialType: text(raw.source?.materialType || meta.materialType, 20),
    model: text(raw.source?.model || meta.model, 60),
    createdAt: Number(raw.source?.createdAt || meta.createdAt || Date.now()),
  };
  return {
    schema: 1,
    title,
    summary,
    parts,
    materials: normalizeMaterials(raw.materials),
    checks,
    steps,
    safety,
    envelope: { L: bounds.L, W: bounds.W, H: bounds.H },
    stepsStale: raw.stepsStale === true,
    source,
    updatedAt: Date.now(),
  };
}

export function partSizeLabel(part) {
  if (part.shape === 'box') {
    return `${round1(part.size[0])} × ${round1(part.size[1])} × ${round1(part.size[2])} mm`;
  }
  return `直径 ${round1(part.radius * 2)} × 高 ${round1(part.height)} mm`;
}

export function partAxisValue(part, axis) {
  if (part.shape === 'cylinder') {
    if (axis === 'x' || axis === 'y') return round1(part.radius * 2);
    return round1(part.height);
  }
  return round1(part.size[axis === 'x' ? 0 : axis === 'y' ? 1 : 2]);
}

function replacePart(concept, id, updater) {
  const next = clone(concept);
  const part = next.parts.find((item) => item.id === id);
  if (!part) throw new Error('没有选中这个部件。');
  updater(part);
  return next;
}

export function resizeConcept(concept, key, value) {
  const limit = CONCEPT_LIMITS[key];
  if (!limit) throw new Error('未知的尺寸。');
  const target = finite(value, limit.min, limit.max);
  if (target === null) {
    throw new Error(`${key === 'length' ? '总长' : key === 'width' ? '总宽' : '总高'}需在 ${limit.min}–${limit.max} mm 之间。`);
  }
  const bounds = conceptBounds(concept);
  const factors = { length: 1, width: 1, height: 1 };
  factors[key] = target / Math.max(1, bounds[limit.axis]);
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;
  const next = clone(concept);
  for (const part of next.parts) {
    part.at = [
      round1(centerX + (part.at[0] - centerX) * factors.length),
      round1(centerY + (part.at[1] - centerY) * factors.width),
      round1(bounds.minZ + (part.at[2] - bounds.minZ) * factors.height),
    ];
    if (part.shape === 'box') {
      part.size = [
        Math.max(1, round1(part.size[0] * factors.length)),
        Math.max(1, round1(part.size[1] * factors.width)),
        Math.max(1, round1(part.size[2] * factors.height)),
      ];
    } else {
      const radiusFactor = key === 'height' ? 1 : Math.max(factors.length, factors.width);
      part.radius = Math.max(2, round1(part.radius * radiusFactor));
      part.height = Math.max(2, round1(part.height * factors.height));
    }
  }
  next.stepsStale = true;
  return normalizeConcept(next, concept.source);
}

export function nudgeConceptPart(concept, id, { axis, sizeDelta = 0, moveDelta = 0 }) {
  if (!['x', 'y', 'z'].includes(axis)) throw new Error('未知的调整方向。');
  const next = replacePart(concept, id, (part) => {
    if (moveDelta) {
      const index = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
      const value = part.at[index] + moveDelta;
      if (index === 2 && value < 0) throw new Error('部件不能降到桌面以下。');
      part.at[index] = round1(value);
    }
    if (sizeDelta) {
      if (part.shape === 'box') {
        const index = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
        part.size[index] = Math.max(1, round1(part.size[index] + sizeDelta));
      } else if (axis === 'z') {
        part.height = Math.max(2, round1(part.height + sizeDelta));
      } else {
        part.radius = Math.max(2, round1(part.radius + sizeDelta / 2));
      }
    }
  });
  next.stepsStale = true;
  return normalizeConcept(next, concept.source);
}

export function renameConceptPart(concept, id, name) {
  const clean = text(name, 24);
  if (clean.length < 2) throw new Error('部件名至少两个字。');
  const next = replacePart(concept, id, (part) => {
    part.name = clean;
  });
  return normalizeConcept(next, concept.source);
}

export function conceptDiff(before, after) {
  if (!before || !after) return { lines: [], hasChanges: false };
  const lines = [];
  const push = (label, a, b) => {
    if (String(a) === String(b)) return;
    lines.push({ label, before: String(a), after: String(b) });
  };
  push('方案名', before.title, after.title);
  const a = conceptBounds(before);
  const b = conceptBounds(after);
  push('总长', `${round1(a.L)} mm`, `${round1(b.L)} mm`);
  push('总宽', `${round1(a.W)} mm`, `${round1(b.W)} mm`);
  push('总高', `${round1(a.H)} mm`, `${round1(b.H)} mm`);
  push('部件', `${before.parts.length} 个`, `${after.parts.length} 个`);
  push('步骤', `${before.steps.length} 步`, `${after.steps.length} 步`);
  const changed = after.parts.filter((part) => {
    const old = before.parts.find((item) => item.id === part.id);
    if (!old) return true;
    return JSON.stringify(old) !== JSON.stringify(part);
  }).length;
  if (changed) {
    lines.push({ label: '改动部件', before: '—', after: `${changed} 个` });
  }
  return { lines, hasChanges: lines.length > 0 };
}

export function conceptSummary(concept) {
  const bounds = conceptBounds(concept);
  return `${concept.parts.length} 个部件 · ${round1(bounds.L)} × ${round1(bounds.W)} × ${round1(bounds.H)} mm`;
}