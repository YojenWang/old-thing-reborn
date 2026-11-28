import { exportDesignState, exportAiGeometry } from './model.js';
import { normalizeConcept } from './concept-model.js';

const BASE = '/functions/v1/app';
const CATEGORIES = ['carton', 'bottle', 'can', 'jar', 'tube', 'bag', 'wood', 'other', 'unclear'];
const CONDITIONS = ['good', 'slight', 'severe', 'unknown'];
const OP_TYPES = ['setParam', 'setCells', 'adjustCell', 'moveDivider', 'setMaterial', 'equalize'];
const IDEA_GOALS = ['storage', 'plant', 'fun'];
const STEP_IDS = ['measure', 'mark', 'cut-slots', 'cut-dividers', 'insert', 'tape', 'test'];

export class AiError extends Error {
  constructor(message, code = 'unavailable', status = 0) {
    super(message);
    this.name = 'AiError';
    this.code = code;
    this.status = status;
  }
}

async function requestJson(path, options = {}) {
  let response;
  let text;
  let timedOut = false;
  const { timeoutMs = path === '/health' ? 8000 : 120000, signal, ...requestOptions } = options;
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  try {
    response = await fetch(`${BASE}${path}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...requestOptions,
      signal: controller.signal,
      headers: { accept: 'application/json', ...(options.headers || {}) },
    });
    text = await response.text();
  } catch {
    if (timedOut) throw new AiError('请求等待超时，原有内容已保留，请重试。', 'timeout');
    if (controller.signal.aborted) throw new AiError('本次请求已停止，原有内容已保留。', 'cancelled');
    throw new AiError('在线服务暂时连不上，网络恢复后可重试。', 'network');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }

  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      throw new AiError(
        response.status === 404
          ? '当前预览没有接通在线 AI 服务，仍可使用本地识别与修改指令。'
          : '在线服务返回了无法识别的内容。',
        response.status === 404 ? 'unavailable' : 'bad_response',
        response.status,
      );
    }
  }

  if (!response.ok || !data || data.ok !== true) {
    const code = data?.code || `http_${response.status}`;
    const message = typeof data?.message === 'string'
      ? data.message
      : response.status === 413
        ? '照片太大，请换一张小一点的照片。'
        : response.status === 429
          ? '请求有点频繁，请稍后再试。'
          : response.status === 401 || response.status === 403
            ? '当前站点的访问受限，无法调用在线服务。'
            : '在线 AI 暂时不可用，本地功能不受影响。';
    throw new AiError(message, code, response.status);
  }
  return data;
}

let serviceCache = { at: 0, value: null };

export async function checkService({ force = false } = {}) {
  if (!force && serviceCache.value && Date.now() - serviceCache.at < 30_000) {
    return serviceCache.value;
  }
  try {
    const data = await requestJson('/health');
    const value = {
      online: true,
      vision: data.capabilities?.vision === true,
      text: data.capabilities?.text === true,
      ideas: data.capabilities?.ideas === true,
      steps: data.capabilities?.steps === true,
      advice: data.capabilities?.advice === true,
      concept: data.capabilities?.concept === true,
      materialText: data.capabilities?.materialText === true,
      materialModel: data.capabilities?.materialModel === true,
    };
    serviceCache = { at: Date.now(), value };
    return value;
  } catch (error) {
    const value = {
      online: false,
      vision: false,
      text: false,
      ideas: false,
      steps: false,
      advice: false,
      concept: false,
      materialText: false,
      materialModel: false,
      reason: error instanceof AiError ? error.message : '在线服务不可用',
    };
    serviceCache = { at: Date.now(), value };
    return value;
  }
}

function cleanText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function normalizeIdeas(raw, requestedGoal) {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new AiError('在线创意没有返回可展示的内容，请再试一次。', 'empty_ideas');
  }
  const items = raw
    .filter((idea) => idea && typeof idea === 'object')
    .map((idea, index) => {
      const title = cleanText(idea.title, 40);
      const summary = cleanText(idea.summary, 180);
      if (!title || summary.length < 8) return null;
      const goal = requestedGoal !== 'all' && IDEA_GOALS.includes(requestedGoal)
        ? requestedGoal
        : IDEA_GOALS.includes(idea.goal) ? idea.goal : 'storage';
      return {
        id: `ai-${index}`,
        source: 'ai',
        status: 'draft',
        title,
        desc: summary,
        goal,
        needs: Array.isArray(idea.needs)
          ? idea.needs.map((item) => cleanText(item, 24)).filter(Boolean).slice(0, 4)
          : [],
        confirmations: Array.isArray(idea.confirmations)
          ? idea.confirmations.map((item) => cleanText(item, 28)).filter(Boolean).slice(0, 3)
          : [],
        why: cleanText(idea.whyNot, 160)
          || '这个方向可以继续扩展成 3D 概念，但动手前仍需按实物核对尺寸和连接方式。',
      };
    })
    .filter(Boolean)
    .slice(0, 4);
  if (!items.length) {
    throw new AiError('在线创意没有返回可用内容，请再试一次。', 'empty_ideas');
  }
  return items;
}

export async function generateIdeas({ material, goal = 'all', style = 'mix', exclude = [] } = {}) {
  if (!material || typeof material.type !== 'string') {
    throw new AiError('还没有可用的材料信息。', 'invalid_material');
  }
  const data = await requestJson('/ideas', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      material,
      goal,
      style,
      exclude: Array.isArray(exclude) ? exclude.slice(0, 8) : [],
    }),
  });
  return {
    ideas: normalizeIdeas(data.ideas, goal),
    model: cleanText(data.model, 60),
  };
}

function conceptOrThrow(raw, meta) {
  try {
    return normalizeConcept(raw, meta);
  } catch (error) {
    throw new AiError(error?.message || 'AI 方案没有通过结构检查，请再试一次。', 'invalid_concept');
  }
}

export async function generateConcept({ idea, material, ideaKey = '', brief = '' } = {}) {
  const free = cleanText(brief, 400);
  if (!free && (!idea?.title || !material?.type)) {
    throw new AiError('这条灵感缺少可扩展的信息。', 'invalid_idea');
  }
  if (free && !material?.type) {
    throw new AiError('还没有可用的材料事实。', 'invalid_material');
  }
  if (free && free.length < 6) {
    throw new AiError('再具体一点：想用这只材料做什么。', 'invalid_brief');
  }
  const data = await requestJson('/concept', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      ...(free
        ? { brief: free }
        : {
          idea: {
            title: idea.title,
            summary: idea.desc || idea.summary || '',
            needs: idea.needs || [],
            confirmations: idea.confirmations || [],
            whyNot: idea.why || '',
          },
        }),
      material,
    }),
  });
  const ideaTitle = free ? '自由建模' : idea.title;
  const summary = free || idea.desc || idea.summary || '';
  return {
    concept: conceptOrThrow(data.concept, {
      ideaKey,
      ideaTitle,
      summary,
      materialType: cleanText(material.type, 20),
      model: cleanText(data.model, 60),
    }),
    model: cleanText(data.model, 60),
  };
}

export async function editConcept({ concept, instruction, focus = 'concept' } = {}) {
  const text = cleanText(instruction, 300);
  if (!text) throw new AiError('先写下想改什么。', 'empty_instruction');
  if (!concept || !Array.isArray(concept.parts)) {
    throw new AiError('还没有可修改的 AI 方案。', 'invalid_concept');
  }
  const data = await requestJson('/concept-edit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      concept,
      instruction: text,
      focus: focus === 'steps' ? 'steps' : 'concept',
    }),
  });
  return {
    concept: conceptOrThrow(data.concept, concept.source),
    explanation: cleanText(data.explanation, 220) || '已按你的描述调整方案。',
    model: cleanText(data.model, 60),
  };
}

function normalizeSteps(raw) {
  if (!Array.isArray(raw) || raw.length < 5) {
    throw new AiError('在线步骤没有返回完整内容，已切回本地步骤。', 'empty_steps');
  }
  const items = raw
    .filter((step) => step && typeof step === 'object' && STEP_IDS.includes(step.id))
    .map((step) => ({
      id: step.id,
      title: cleanText(step.title, 24),
      body: cleanText(step.body, 140),
      check: cleanText(step.check, 48),
      tip: cleanText(step.tip, 64),
      facts: Array.isArray(step.facts)
        ? step.facts.map((fact) => cleanText(fact, 48)).filter(Boolean).slice(0, 8)
        : [],
      parts: Array.isArray(step.parts)
        ? step.parts.map((part) => cleanText(part, 24)).filter(Boolean).slice(0, 8)
        : [],
      blocked: step.blocked === true,
    }))
    .filter((step) => step.title && step.body.length >= 8);
  if (items.length < 5) {
    throw new AiError('在线步骤没有通过完整性检查，已切回本地步骤。', 'empty_steps');
  }
  return items;
}

export async function generateSteps({ design, seed = 0 } = {}) {
  if (!design || typeof design !== 'object') {
    throw new AiError('还没有可写的设计参数。', 'invalid_design');
  }
  const data = await requestJson('/steps', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ design, seed }),
  });
  return {
    steps: normalizeSteps(data.steps),
    model: cleanText(data.model, 60),
  };
}

function normalizeCellAdvice(raw) {
  if (!Array.isArray(raw) || raw.length < 2) {
    throw new AiError('在线收纳建议没有返回可用内容，请再试一次。', 'empty_advice');
  }
  const seen = new Set();
  const cells = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const index = Number(entry.index);
    if (!Number.isInteger(index) || index < 1 || seen.has(index)) continue;
    const items = Array.isArray(entry.items)
      ? entry.items.map((item) => cleanText(item, 20)).filter(Boolean).slice(0, 3)
      : [];
    if (items.length < 2) continue;
    seen.add(index);
    cells.push({ index, items, note: cleanText(entry.note, 32) });
  }
  cells.sort((a, b) => a.index - b.index);
  if (cells.length < 2) {
    throw new AiError('在线收纳建议没有通过检查，请再试一次。', 'empty_advice');
  }
  return {
    cells,
    summary: cleanText(raw.summary, 70) || '按当前格位分配小物，取用前先量一下实物。',
  };
}

export async function generateAdvice({ design, seed = 0 } = {}) {
  if (!design || typeof design !== 'object') {
    throw new AiError('还没有可分析的设计参数。', 'invalid_design');
  }
  const data = await requestJson('/advice', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ design, seed }),
  });
  const advice = normalizeCellAdvice(data.cells);
  return {
    cells: advice.cells,
    summary: cleanText(data.summary, 70) || advice.summary,
    model: cleanText(data.model, 60),
  };
}

function normalizeSize(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const L = Number(raw.L);
  const W = Number(raw.W);
  const H = Number(raw.H);
  if (![L, W, H].every((value) => Number.isFinite(value) && value >= 10 && value <= 1200)) return null;
  return { L: Math.round(L), W: Math.round(W), H: Math.round(H) };
}

function normalizeAttrs(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const attrs = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const k = cleanText(item.k ?? item.label, 10);
    const v = cleanText(item.v ?? item.value, 24);
    if (!k || !v || seen.has(k)) continue;
    seen.add(k);
    attrs.push({ k, v });
    if (attrs.length >= 5) break;
  }
  return attrs;
}

const PREVIEW_COLORS = new Set([
  'board', 'kraft', 'inner', 'green', 'accent', 'soft', 'dark',
  'soil', 'clear', 'white', 'black', 'red', 'blue', 'yellow',
]);

function previewNumber(value, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) return null;
  return Math.round(number * 10) / 10;
}

function normalizeMaterialParts(rawParts, size) {
  if (!Array.isArray(rawParts) || rawParts.length < 1 || rawParts.length > 16) {
    throw new AiError('AI 重建几何不完整，请再试一次。', 'invalid_material_parts');
  }
  const maxDim = Math.max(100, size.L, size.W, size.H);
  const maxX = Math.max(320, maxDim * 1.25);
  const maxY = Math.max(260, maxDim * 1.25);
  const maxZ = Math.max(380, size.H * 1.5);
  const maxPart = Math.max(520, maxDim * 1.5);
  const seen = new Set();
  const parts = [];
  for (const [index, raw] of rawParts.entries()) {
    if (!raw || typeof raw !== 'object' || !['box', 'cylinder'].includes(raw.shape)) continue;
    const name = cleanText(raw.name, 24);
    if (!Array.isArray(raw.at) || raw.at.length !== 3 || name.length < 2) continue;
    const at = raw.at.map((value) => previewNumber(value, -maxX, maxX));
    if (at.some((value) => value === null) || at[2] < 0 || at[2] > maxZ) continue;
    const color = PREVIEW_COLORS.has(raw.color) ? raw.color : 'board';
    const baseId = cleanText(raw.id, 24).replace(/[^a-zA-Z0-9_-]/g, '') || `p${index + 1}`;
    const id = seen.has(baseId) ? `${baseId}-${index + 1}` : baseId;
    if (raw.shape === 'box') {
      if (!Array.isArray(raw.size) || raw.size.length !== 3) continue;
      const partSize = raw.size.map((value) => previewNumber(value, 1, maxPart));
      if (partSize.some((value) => value === null)) continue;
      parts.push({ id, name, shape: 'box', at, size: partSize, color });
    } else {
      const radius = previewNumber(raw.radius, 2, Math.max(240, maxDim * 0.75));
      const height = previewNumber(raw.height, 2, maxZ);
      if (radius === null || height === null) continue;
      parts.push({ id, name, shape: 'cylinder', at, radius, height, color });
    }
    seen.add(baseId);
  }
  if (!parts.length) throw new AiError('AI 重建几何没有通过检查，请再试一次。', 'invalid_material_parts');
  let minX = Infinity;
  let maxXBound = -Infinity;
  let minY = Infinity;
  let maxYBound = -Infinity;
  let minZ = Infinity;
  let maxZBound = -Infinity;
  for (const part of parts) {
    const rx = part.shape === 'box' ? part.size[0] / 2 : part.radius;
    const ry = part.shape === 'box' ? part.size[1] / 2 : part.radius;
    const height = part.shape === 'box' ? part.size[2] : part.height;
    minX = Math.min(minX, part.at[0] - rx);
    maxXBound = Math.max(maxXBound, part.at[0] + rx);
    minY = Math.min(minY, part.at[1] - ry);
    maxYBound = Math.max(maxYBound, part.at[1] + ry);
    minZ = Math.min(minZ, part.at[2]);
    maxZBound = Math.max(maxZBound, part.at[2] + height);
  }
  if (maxXBound - minX > Math.max(size.L * 1.6, size.L + 80)
    || maxYBound - minY > Math.max(size.W * 1.6, size.W + 80)
    || maxZBound - minZ > Math.max(size.H * 1.6, size.H + 80)) {
    throw new AiError('AI 重建尺寸与当前材料不符，请再试一次。', 'invalid_material_bounds');
  }
  return parts;
}

export function normalizeAnalysis(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new AiError('识别结果格式不完整，请手动选择材料。', 'invalid_ai_result');
  }
  const category = CATEGORIES.includes(raw.category) ? raw.category : 'unclear';
  const condition = CONDITIONS.includes(raw.condition) ? raw.condition : 'unknown';
  const confidence = Number(raw.confidence);
  return {
    category,
    condition,
    openTop: raw.openTop === true,
    label: cleanText(raw.label, 18),
    size: normalizeSize(raw.size),
    attrs: normalizeAttrs(raw.attrs),
    sizeSource: raw.sizeSource === 'stated' ? 'stated' : 'estimated',
    confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : 0,
    note: cleanText(raw.note, 220) || '已完成识别，请手动核对材料类别和状态。',
    evidence: Array.isArray(raw.evidence)
      ? raw.evidence.map((item) => cleanText(item, 60)).filter(Boolean).slice(0, 4)
      : [],
    questions: Array.isArray(raw.questions)
      ? raw.questions.map((item) => cleanText(item, 80)).filter(Boolean).slice(0, 3)
      : [],
  };
}

function materialResult(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new AiError('材料整理结果不完整，请手动填写。', 'invalid_ai_result');
  }
  const category = ['carton', 'bottle', 'can', 'jar', 'tube', 'bag', 'wood', 'other'].includes(raw.category) ? raw.category : 'other';
  const condition = CONDITIONS.includes(raw.condition) ? raw.condition : 'unknown';
  const size = normalizeSize(raw.size);
  if (!size) {
    throw new AiError('材料整理没有给出可用尺寸，请手动填写。', 'invalid_size');
  }
  const confidence = Number(raw.confidence);
  return {
    category,
    label: cleanText(raw.label, 18) || '待命名材料',
    condition,
    note: cleanText(raw.note, 200) || '尺寸为近似值，请按实物微调。',
    size,
    attrs: normalizeAttrs(raw.attrs),
    sizeSource: raw.sizeSource === 'stated' ? 'stated' : 'estimated',
    confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : 0.5,
    evidence: Array.isArray(raw.evidence)
      ? raw.evidence.map((item) => cleanText(item, 60)).filter(Boolean).slice(0, 3)
      : [],
    questions: Array.isArray(raw.questions)
      ? raw.questions.map((item) => cleanText(item, 80)).filter(Boolean).slice(0, 2)
      : [],
  };
}

export async function parseMaterialText(text) {
  const brief = cleanText(text, 400);
  if (brief.length < 4) {
    throw new AiError('用一句完整的话描述材料。', 'invalid_text');
  }
  const data = await requestJson('/material-text', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: brief }),
  });
  return { result: materialResult(data.result), model: cleanText(data.model, 60) };
}

export async function refineMaterialModel({ material, instruction } = {}) {
  const text = cleanText(instruction, 220);
  if (text.length < 2) throw new AiError('写下要修正的地方。', 'empty_instruction');
  if (!material?.type) throw new AiError('还没有可修正的材料。', 'invalid_material');
  const data = await requestJson('/material-model', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ material, instruction: text }),
  });
  const result = materialResult(data.material);
  return {
    material: result,
    parts: normalizeMaterialParts(data.parts, result.size),
    explanation: cleanText(data.explanation, 90) || '已按当前尺寸和结构规格重建近似模型。',
    model: cleanText(data.model, 60),
  };
}

export async function analyzePhoto(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    throw new AiError('没有可识别的照片。', 'invalid_photo');
  }
  const data = await requestJson('/analyze', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ image: dataUrl }),
  });
  return { result: normalizeAnalysis(data.result), model: cleanText(data.model, 60) };
}

function normalizeOperations(raw) {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new AiError('AI 没有给出可执行的修改。', 'empty_operations');
  }
  if (raw.length > 6) {
    throw new AiError('一次修改的步骤太多，请拆成两句。', 'too_many_operations');
  }
  return raw.map((op) => {
    if (!op || typeof op !== 'object' || !OP_TYPES.includes(op.type)) {
      throw new AiError('AI 返回了不支持的修改类型，已拦截。', 'invalid_operation');
    }
    return op;
  });
}

export async function requestRevision({ project, instruction, selection = null }) {
  const text = cleanText(instruction, 300);
  if (!text) throw new AiError('先写下想改什么。', 'empty_instruction');
  const data = await requestJson('/revise', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      instruction: text,
      baseRevision: project.revision,
      design: exportDesignState(project),
      geometry: exportAiGeometry(project),
      selection,
    }),
  });
  if (!Array.isArray(data.operations) || data.operations.length === 0) {
    throw new AiError(
      cleanText(data.explanation, 160) || 'AI 没有给出可执行的修改，请换一种说法。',
      'empty_operations',
    );
  }
  return {
    operations: normalizeOperations(data.operations),
    explanation: cleanText(data.explanation, 320) || '已按你的描述生成修改。',
    requiredConfirmations: Array.isArray(data.requiredConfirmations)
      ? data.requiredConfirmations.map((item) => cleanText(item, 80)).filter(Boolean).slice(0, 3)
      : [],
    model: cleanText(data.model, 60),
  };
}
