export const LIMITS = {
  length: { min: 120, max: 600, step: 1, unit: 'mm' },
  width: { min: 60, max: 400, step: 1, unit: 'mm' },
  height: { min: 40, max: 300, step: 1, unit: 'mm' },
  thickness: { min: 1, max: 5, step: 0.5, unit: 'mm' },
  cells: { min: 2, max: 6, step: 1, unit: '格' },
};

export const PARAM_LABELS = {
  length: '内长',
  width: '内宽',
  height: '内高',
  thickness: '纸板厚度',
  cells: '格子数量',
};

export const SPEC = {
  dividerSideClearance: 1,
  dividerTopClearance: 2,
  minCell: 30,
  minDividerHeight: 25,
  minPieceLength: 20,
  slotDepthRatio: 0.15,
  slotDepthMin: 5,
  slotDepthMax: 8,
  slotWidthExtra: 0.5,
  cuttingKerf: 2,
  tapePerDivider: 60,
};

export const DEFAULT_DIMS = { length: 220, width: 150, height: 90, thickness: 3, cells: 3 };

export const MATERIAL_LABELS = {
  carton: '纸盒',
  bottle: '塑料瓶',
  can: '易拉罐',
  jar: '玻璃罐',
  tube: '纸筒',
  bag: '袋子',
  wood: '木料',
  other: '其他 / 不确定',
};

const SLOT_LABELS = {
  carton: '旧纸盒',
  bottle: '空塑料瓶',
  can: '空易拉罐',
  jar: '玻璃罐',
  tube: '纸筒',
  bag: '旧袋子',
  wood: '木块木板',
  other: '其他材料',
};

export const SAMPLE_MATERIALS = {
  carton: { present: true, condition: 'good', confirmed: true, label: '旧纸盒', note: '内尺寸已量好' },
  bottle: { present: false, condition: 'unknown', confirmed: false, label: '空塑料瓶', note: '' },
  tube: { present: false, condition: 'unknown', confirmed: false, label: '纸筒', note: '' },
  other: { present: false, condition: 'unknown', confirmed: false, label: '其他材料', note: '' },
  tape: { present: false },
  extraBoard: { present: false },
};

const now = () => Date.now();
const clone = (value) => JSON.parse(JSON.stringify(value));
const num = (value) => (typeof value === 'number' ? value : Number(value));
const clampRange = (value, min, max) => Math.min(max, Math.max(min, value));

export function cleanSize(size) {
  if (!size || typeof size !== 'object') return null;
  const L = num(size.L);
  const W = num(size.W);
  const H = num(size.H);
  if (![L, W, H].every((value) => Number.isFinite(value) && value >= 10 && value <= 1200)) return null;
  return { L: Math.round(L), W: Math.round(W), H: Math.round(H) };
}

export const MATERIAL_TYPES = ['carton', 'bottle', 'can', 'jar', 'tube', 'bag', 'wood', 'other'];

export function presentMaterialType(project) {
  return MATERIAL_TYPES.find((key) => project?.material?.[key]?.present) || '';
}

export function round1(value) {
  return Math.round(value * 10) / 10;
}

export function fmt(value) {
  const rounded = round1(value);
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function equalRatios(cells) {
  return Array.from({ length: cells }, () => 1 / cells);
}

export function normalizeRatios(ratios, cells) {
  if (!Array.isArray(ratios) || ratios.length !== cells) return equalRatios(cells);
  const values = ratios.map(num);
  if (values.some((v) => !Number.isFinite(v) || v <= 0)) return equalRatios(cells);
  const sum = values.reduce((a, b) => a + b, 0);
  return values.map((v) => v / sum);
}

export function createSampleProject(at = now(), type = 'bottle') {
  if (type === 'carton') {
    return {
      schema: 1,
      title: '纸盒分隔收纳盒',
      templateId: 'carton-divider',
      mode: 'sample',
      source: { origin: 'sample', photo: null, ai: null },
      material: { ...clone(SAMPLE_MATERIALS), carton: { ...SAMPLE_MATERIALS.carton, present: true } },
      params: { ...DEFAULT_DIMS },
      layout: { ratios: equalRatios(DEFAULT_DIMS.cells) },
      dimensionsConfirmed: true,
      modelConfirmed: true,
      progress: {},
      revision: 1,
      createdAt: at,
      updatedAt: at,
    };
  }
  return {
    schema: 1,
    title: '饮料瓶 · 示例材料',
    mode: 'sample',
    source: { origin: 'sample', photo: null, ai: null },
    material: {
      bottle: {
        present: true,
        condition: 'good',
        confirmed: true,
        label: '饮料瓶',
        note: '示例材料：常见 500 ml 饮料瓶。拖动旋转 3D；改尺寸实时更新，改结构规格可让 AI 重建。',
        size: { L: 66, W: 66, H: 225 },
        attrs: [{ k: '瓶口', v: '约 28 mm' }, { k: '瓶盖', v: '有盖' }],
      },
    },
    params: { ...DEFAULT_DIMS },
    layout: { ratios: equalRatios(DEFAULT_DIMS.cells) },
    dimensionsConfirmed: true,
    modelConfirmed: true,
    progress: {},
    revision: 1,
    createdAt: at,
    updatedAt: at,
  };
}

export function createPhotoProject({ photo, materialType = 'carton', ai = null } = {}, at = now()) {
  const material = {
    carton: { present: false, condition: 'unknown', confirmed: false, label: '旧纸盒', note: '', size: null },
    bottle: { present: false, condition: 'unknown', confirmed: false, label: '空塑料瓶', note: '', size: null },
    tube: { present: false, condition: 'unknown', confirmed: false, label: '纸筒', note: '', size: null },
    other: { present: false, condition: 'unknown', confirmed: false, label: '其他材料', note: '', size: null },
    tape: { present: false },
    extraBoard: { present: false },
  };
  if (material[materialType]) {
    const size = cleanSize(ai?.size);
    material[materialType].present = true;
    material[materialType].confirmed = false;
    material[materialType].condition = ai?.condition || 'unknown';
    material[materialType].label = ai?.label || material[materialType].label;
    material[materialType].note = ai?.note || '来自照片，等待你确认';
    material[materialType].size = size;
    material[materialType].attrs = cleanAttrs(ai?.attrs);
  }
  return {
    schema: 1,
    title: material[materialType]?.label || '待建模材料',
    templateId: 'carton-divider',
    mode: 'photo',
    source: { origin: 'photo', photo: photo || null, ai: ai || null },
    material,
    params: { ...DEFAULT_DIMS },
    layout: { ratios: equalRatios(DEFAULT_DIMS.cells) },
    dimensionsConfirmed: false,
    modelConfirmed: false,
    progress: {},
    revision: 1,
    createdAt: at,
    updatedAt: at,
  };
}

export function createTextProject({ brief = '', materialType = 'other', ai = null } = {}, at = now()) {
  const material = {
    carton: { present: false, condition: 'unknown', confirmed: false, label: '旧纸盒', note: '', size: null },
    bottle: { present: false, condition: 'unknown', confirmed: false, label: '空塑料瓶', note: '', size: null },
    tube: { present: false, condition: 'unknown', confirmed: false, label: '纸筒', note: '', size: null },
    other: { present: false, condition: 'unknown', confirmed: false, label: '其他材料', note: '', size: null },
    tape: { present: false },
    extraBoard: { present: false },
  };
  if (material[materialType]) {
    const size = cleanSize(ai?.size);
    material[materialType].present = true;
    material[materialType].confirmed = false;
    material[materialType].note = ai?.note || brief.slice(0, 160);
    material[materialType].condition = ai?.condition || 'unknown';
    material[materialType].label = ai?.label || material[materialType].label;
    material[materialType].size = size;
    material[materialType].attrs = cleanAttrs(ai?.attrs);
  }
  const params = { ...DEFAULT_DIMS };
  const size = cleanSize(ai?.size);
  if (materialType === 'carton' && size) {
    params.length = clampRange(size.L, LIMITS.length.min, LIMITS.length.max);
    params.width = clampRange(size.W, LIMITS.width.min, LIMITS.width.max);
    params.height = clampRange(size.H, LIMITS.height.min, LIMITS.height.max);
  }
  return {
    schema: 1,
    title: ai?.label || '自由建模',
    templateId: 'carton-divider',
    mode: 'text',
    source: { origin: 'text', photo: null, ai: ai || null, brief },
    material,
    params,
    layout: { ratios: equalRatios(params.cells) },
    dimensionsConfirmed: false,
    modelConfirmed: false,
    progress: {},
    revision: 1,
    createdAt: at,
    updatedAt: at,
  };
}

export function normalizeProject(raw) {
  if (!raw || typeof raw !== 'object' || raw.schema !== 1) {
    throw new Error('项目数据无法识别');
  }
  const project = clone(raw);
  project.material = clone(project.material || {});
  for (const key of MATERIAL_TYPES) {
    project.material[key] = {
      present: false,
      condition: 'unknown',
      confirmed: false,
      label: SLOT_LABELS[key] || '其他材料',
      note: '',
      size: null,
      ...(project.material[key] || {}),
    };
  }
  project.material.tape = { present: false, ...(project.material.tape || {}) };
  project.material.extraBoard = { present: false, ...(project.material.extraBoard || {}) };
  project.params = { ...DEFAULT_DIMS, ...(project.params || {}) };
  project.params.cells = Math.round(num(project.params.cells) || DEFAULT_DIMS.cells);
  project.layout = project.layout || {};
  project.layout.ratios = normalizeRatios(project.layout.ratios, project.params.cells);
  project.dimensionsConfirmed = Boolean(project.dimensionsConfirmed);
  project.modelConfirmed = typeof project.modelConfirmed === 'boolean'
    ? project.modelConfirmed
    : Boolean(project.mode === 'sample');
  project.progress = project.progress && typeof project.progress === 'object' ? project.progress : {};
  project.revision = Number.isFinite(num(project.revision)) ? num(project.revision) : 1;
  project.createdAt = project.createdAt || now();
  project.updatedAt = project.updatedAt || project.createdAt;
  project.source = { origin: 'sample', photo: null, ai: null, ...(project.source || {}) };
  return project;
}

export function deriveGeometry(project) {
  const p = project.params;
  const L = num(p.length);
  const W = num(p.width);
  const H = num(p.height);
  const t = num(p.thickness);
  const cells = Math.max(1, Math.round(num(p.cells) || 1));
  const d = Math.max(0, cells - 1);
  const ratios = normalizeRatios(project.layout?.ratios, cells);
  const usableLength = L - d * t;
  const cellLengths = ratios.map((ratio) => ratio * usableLength);

  const cellStarts = [];
  const dividers = [];
  let cursor = 0;
  for (let i = 0; i < cells; i += 1) {
    cellStarts.push(cursor);
    cursor += cellLengths[i];
    if (i < d) {
      dividers.push({
        index: i + 1,
        start: cursor,
        center: cursor + t / 2,
        end: cursor + t,
      });
      cursor += t;
    }
  }

  const pieceLength = W - SPEC.dividerSideClearance;
  const pieceHeight = H - SPEC.dividerTopClearance;
  const slotDepth = Math.max(
    SPEC.slotDepthMin,
    Math.min(SPEC.slotDepthMax, Math.round(H * SPEC.slotDepthRatio)),
  );
  const slotWidth = round1(t + SPEC.slotWidthExtra);
  const fitPerLid = pieceHeight > 0 ? Math.floor(L / (pieceHeight + SPEC.cuttingKerf)) : 0;
  const lidPieces = Math.max(0, Math.min(d, fitPerLid));
  const extraNeeded = Math.max(0, d - lidPieces);
  const tapeLength = d * SPEC.tapePerDivider;

  return {
    L,
    W,
    H,
    t,
    cells,
    d,
    ratios,
    usableLength,
    cellLengths,
    cellStarts,
    dividers,
    pieceLength,
    pieceHeight,
    slotDepth,
    slotWidth,
    fitPerLid,
    lidPieces,
    extraNeeded,
    tapeLength,
    lidArea: L * W,
    pieceArea: pieceLength * pieceHeight,
    dividerArea: d * pieceLength * pieceHeight,
    extraBoard: Boolean(project.material?.extraBoard?.present),
    tape: Boolean(project.material?.tape?.present),
  };
}

export function validateParamValue(key, value) {
  const limit = LIMITS[key];
  const label = PARAM_LABELS[key];
  if (!limit) return '未知参数';
  if (value === '' || value === null || value === undefined) return `${label}不能为空`;
  const v = num(value);
  if (!Number.isFinite(v)) return `${label}必须是数字`;
  if (key === 'cells' && !Number.isInteger(v)) return '格子数量必须是整数';
  if (v < limit.min || v > limit.max) {
    return `${label}需在 ${limit.min}–${limit.max} ${limit.unit} 之间`;
  }
  return null;
}

const isParamIssue = (issue) => issue.code.startsWith('param.') || issue.code.startsWith('geometry.');

export function getChecks(project, geometry = deriveGeometry(project)) {
  const errors = [];
  const warnings = [];
  const passed = [];
  const measured = [];
  const g = geometry;

  for (const key of Object.keys(LIMITS)) {
    const error = validateParamValue(key, project.params[key]);
    if (error) errors.push({ code: `param.${key}`, message: error, key });
  }

  if (!project.material?.carton?.present) {
    errors.push({
      code: 'material.no_carton',
      message: '这个方案需要一只旧纸盒。请加回纸盒，或先把它保留为灵感草稿。',
    });
  }
  if (project.material?.carton?.present && project.material.carton.condition === 'severe') {
    errors.push({
      code: 'material.carton_damaged',
      message: '纸盒标记为严重受损。请换一只完好的纸盒，破损结构不适合继续裁切。',
    });
  }

  if (g.cellLengths.some((length) => !Number.isFinite(length) || length <= 0)) {
    errors.push({
      code: 'geometry.bad_cells',
      message: '当前尺寸无法分出有效格子。请增大内长、减小纸板厚度或减少格子。',
    });
  } else {
    const narrowIndex = g.cellLengths.findIndex((length) => length < SPEC.minCell - 0.01);
    if (narrowIndex >= 0) {
      errors.push({
        code: 'geometry.cell_too_narrow',
        message: `第 ${narrowIndex + 1} 格净长约 ${fmt(g.cellLengths[narrowIndex])} mm，小于 ${SPEC.minCell} mm。请增大内长或减少格子。`,
        cell: narrowIndex + 1,
      });
    }
  }
  if (g.pieceLength < SPEC.minPieceLength) {
    errors.push({
      code: 'geometry.piece_too_small',
      message: `分隔片跨度只有 ${fmt(g.pieceLength)} mm，太短，无法稳定卡在两侧。请增大内宽。`,
    });
  }
  if (g.pieceHeight < SPEC.minDividerHeight) {
    errors.push({
      code: 'geometry.divider_too_short',
      message: `分隔片净高只有 ${fmt(g.pieceHeight)} mm，低于 ${SPEC.minDividerHeight} mm。请增大内高。`,
    });
  }
  if (g.extraNeeded > 0 && !g.extraBoard) {
    errors.push({
      code: 'material.lid_shortage',
      message: `盒盖最多裁 ${g.lidPieces} 片分隔片，当前需要 ${g.d} 片，还缺 ${g.extraNeeded} 片。请确认有备用纸板，或增大内长、减少格子。`,
    });
  }

  if (!project.dimensionsConfirmed) {
    warnings.push({
      code: 'confirm.dimensions',
      message: '内尺寸尚未确认。先用钢尺量内长、内宽、内高，再开始裁切。',
    });
  }
  if (project.material?.carton?.present && !project.material.carton.confirmed) {
    warnings.push({
      code: 'confirm.category',
      message: '材料类别来自照片建议，尚未确认。请先核对它确实是一只可用的纸盒。',
    });
  }
  if (project.material?.carton?.condition === 'slight') {
    warnings.push({
      code: 'material.slight_damage',
      message: '纸盒有轻微变形或折痕。裁切前先压平；若影响插槽，换一只更结实的。',
    });
  }
  if (project.material?.carton?.condition === 'unknown') {
    warnings.push({
      code: 'material.unknown_condition',
      message: '纸盒是否受潮、变形还未确认。制作前检查底部和四壁。',
    });
  }
  if (g.t >= 4.5) {
    warnings.push({
      code: 'material.thick_board',
      message: `纸板约 ${fmt(g.t)} mm，偏厚。插槽宽 ${fmt(g.slotWidth)} mm，先试切一小段，避免撕裂。`,
    });
  }
  if (g.H >= 160) {
    warnings.push({
      code: 'geometry.tall_divider',
      message: '分隔片较高，放入较重物品后更容易倾倒。建议先放轻物，或降低盒高。',
    });
  }
  if (g.cellLengths.length > 1) {
    const max = Math.max(...g.cellLengths);
    const min = Math.min(...g.cellLengths);
    if (max > 0 && min > 0 && max / min > 1.25) {
      warnings.push({
        code: 'layout.uneven',
        message: `格子净长差异较大（${fmt(min)}–${fmt(max)} mm）。确认每个格子都能放下计划收纳的物品。`,
      });
    }
  }
  if (!g.tape) {
    warnings.push({
      code: 'material.no_tape',
      message: '未加入胶带：分隔片只靠插槽摩擦固定，搬动时可能松动。可在材料里加入备用胶带。',
    });
  }

  if (!errors.some((issue) => issue.code.startsWith('param.') || issue.code.startsWith('geometry.'))) {
    passed.push({
      code: 'pass.dimensions',
      message: `内尺寸 ${fmt(g.L)} × ${fmt(g.W)} × ${fmt(g.H)} mm，纸板厚 ${fmt(g.t)} mm。`,
    });
    passed.push({
      code: 'pass.slots',
      message: `分隔片 ${g.d} 片、插槽 ${g.d * 2} 个；插槽宽 ${fmt(g.slotWidth)} mm、深 ${fmt(g.slotDepth)} mm。`,
    });
    passed.push({
      code: 'pass.cells',
      message: `格净长 ${g.cellLengths.map(fmt).join(' / ')} mm，与内长和分隔片厚度相加一致。`,
    });
    if (g.extraNeeded === 0) {
      passed.push({
        code: 'pass.lid',
        message: `盒盖纸板足够裁 ${g.d} 片，每片约 ${fmt(g.pieceLength)} × ${fmt(g.pieceHeight)} mm。`,
      });
    }
  }

  measured.push(
    { code: 'measure.dry', message: '纸盒是否受潮、软塌或严重变形。' },
    { code: 'measure.stable', message: '放入计划收纳的物品后，盒身是否倾倒。' },
    { code: 'measure.friction', message: '分隔片插入插槽后的摩擦是否足够，搬动时会不会掉出。' },
    { code: 'measure.thickness', message: '实测纸板厚度、盒内尺寸是否与填写值一致。' },
  );

  return { errors, warnings, passed, measured };
}

export function statusOf(project, checks) {
  const has = checks || getChecks(project);
  if (has.errors.length > 0) {
    return {
      key: 'blocked',
      label: '待修正',
      tone: 'danger',
      hint: '先处理阻断项，设计仍会保留。',
    };
  }
  if (!project.dimensionsConfirmed || !project.material?.carton?.confirmed) {
    return {
      key: 'unconfirmed',
      label: '待确认设计',
      tone: 'warn',
      hint: '结构已匹配，但还有尺寸或材料条件未确认。',
    };
  }
  return {
    key: 'ready',
    label: '可进入制作',
    tone: 'ok',
    hint: '模板所需的几何与材料检查已通过；实物强度仍需试做验证。',
  };
}

export function getWorkshopMaterials(project, g = deriveGeometry(project)) {
  const list = [];
  list.push({
    id: 'carton',
    name: '旧纸盒',
    qty: 1,
    role: '盒身',
    spec: `内 ${fmt(g.L)} × ${fmt(g.W)} × ${fmt(g.H)} mm`,
    status: project.material.carton.condition === 'severe'
      ? 'blocked'
      : project.material.carton.confirmed ? 'ok' : 'pending',
    note: project.material.carton.condition === 'slight'
      ? '轻微变形，先压平'
      : project.material.carton.condition === 'unknown' ? '状态待确认' : '已确认',
    required: true,
  });
  list.push({
    id: 'dividers',
    name: '分隔片',
    qty: g.d,
    role: '来自盒盖或备用纸板',
    spec: `每片 ${fmt(g.pieceLength)} × ${fmt(g.pieceHeight)} mm`,
    status: g.extraNeeded > 0 && !g.extraBoard ? 'blocked' : 'ok',
    note: g.extraNeeded > 0 && !g.extraBoard
      ? `盒盖只够 ${g.lidPieces} 片，还缺 ${g.extraNeeded} 片`
      : `盒盖可裁 ${g.lidPieces} 片${g.extraNeeded > 0 ? `，备用纸板补 ${g.extraNeeded} 片` : ''}`,
    required: true,
  });
  if (g.extraNeeded > 0 || g.extraBoard) {
    list.push({
      id: 'extraBoard',
      name: '备用纸板',
      qty: Math.max(g.extraNeeded, 0),
      role: '补足分隔片',
      spec: `至少 ${fmt(g.pieceLength)} × ${fmt(g.pieceHeight)} mm / 片`,
      status: g.extraBoard ? 'ok' : 'missing',
      note: g.extraBoard ? '已确认有备用纸板' : `还缺 ${g.extraNeeded} 片`,
      toggle: 'extraBoard',
    });
  }
  list.push({
    id: 'tape',
    name: '美纹纸胶带',
    qty: 1,
    role: '可选的辅助固定',
    spec: g.tape ? `约 ${fmt(g.tapeLength)} mm` : '未加入',
    status: g.tape ? 'ok' : 'optional',
    note: g.tape ? '会出现在制作步骤中' : '加入后步骤会自动增加',
    toggle: 'tape',
  });
  return list;
}

export const TOOLS = ['钢尺', '铅笔', '美工刀', '切割垫', '橡皮'];

export function getSteps(project, g = deriveGeometry(project)) {
  const percent = (ratio) => `${fmt(ratio * 100)}%`;
  const positions = g.dividers.map((divider) => fmt(divider.center)).join('、');
  const cellList = g.cellLengths.map((length, index) => `第 ${index + 1} 格 ${fmt(length)} mm`).join('；');
  const steps = [
    {
      id: 'measure',
      title: '量一遍盒内尺寸',
      body: `用钢尺确认内长 ${fmt(g.L)} mm、内宽 ${fmt(g.W)} mm、内高 ${fmt(g.H)} mm，纸板厚度约 ${fmt(g.t)} mm。与填写值有出入时，先回到参数里修改。`,
      parts: ['carton'],
      partLabel: '盒身',
    },
    {
      id: 'mark',
      title: '标记插槽位置',
      body: `在两条长边内侧，从盒口向下量 ${fmt(g.slotDepth)} mm 画插槽线；沿内长方向，插槽中心分别在距左端 ${positions} mm 处。每个插槽宽 ${fmt(g.slotWidth)} mm。`,
      detail: `格子比例：${g.ratios.map(percent).join(' / ')}。插槽共 ${g.d * 2} 个，左右两侧成对。`,
      parts: ['carton', ...g.dividers.map((divider) => `divider-${divider.index}`)],
      partLabel: '盒身与插槽',
    },
    {
      id: 'cut-slots',
      title: '切开两侧插槽',
      body: `用美工刀沿 ${g.d * 2} 条插槽线切开，深度 ${fmt(g.slotDepth)} mm。先轻划两遍再加深；不要切穿盒壁外侧。`,
      parts: ['carton'],
      partLabel: '盒身',
    },
    {
      id: 'cut-dividers',
      title: '裁分隔片',
      body: g.extraNeeded > 0 && !g.extraBoard
        ? `盒盖最多裁 ${g.lidPieces} 片，还缺 ${g.extraNeeded} 片。先找一块至少 ${fmt(g.pieceLength)} × ${fmt(g.pieceHeight)} mm 的纸板，再继续。`
        : `从盒盖${g.extraNeeded > 0 ? '和备用纸板' : ''}裁 ${g.d} 片，每片约 ${fmt(g.pieceLength)} × ${fmt(g.pieceHeight)} mm；切口顺着纸板纹理会更直。`,
      detail: `分隔片总用料约 ${Math.round(g.dividerArea / 100)} cm²；盒盖面积约 ${Math.round(g.lidArea / 100)} cm²。`,
      parts: ['dividers'],
      partLabel: '分隔片',
      blocked: g.extraNeeded > 0 && !g.extraBoard,
    },
    {
      id: 'insert',
      title: '插入分隔片',
      body: `从一端开始，把 ${g.d} 片分隔片插进成对插槽，形成 ${g.cells} 个格子。当前净格长：${cellList}。`,
      parts: ['dividers', ...g.dividers.map((divider) => `divider-${divider.index}`)],
      partLabel: '分隔片',
    },
  ];
  if (g.tape) {
    steps.push({
      id: 'tape',
      title: '用胶带辅助固定',
      body: `在每片分隔片与盒底接触的两侧各贴约 30 mm 美纹纸胶带，共约 ${fmt(g.tapeLength)} mm。胶带只作辅助，不承担承重。`,
      parts: ['tape', 'dividers'],
      partLabel: '胶带',
    });
  }
  steps.push({
    id: 'test',
    title: '放入物品试一次',
    body: '放入计划收纳的物品，轻推盒身检查是否晃动。纸盒受潮、变形或超重时停止使用；分隔片摩擦不足就补一条胶带。',
    parts: ['carton', 'dividers'],
    partLabel: '整体',
  });
  return steps;
}

export function getStatus(project) {
  const geometry = deriveGeometry(project);
  const checks = getChecks(project, geometry);
  return { geometry, checks, status: statusOf(project, checks), steps: getSteps(project, geometry) };
}

export function setParam(project, key, value) {
  const error = validateParamValue(key, value);
  if (error) return { ok: false, error, project: null };
  const next = clone(project);
  next.params[key] = key === 'cells' ? Math.round(num(value)) : num(value);
  if (key === 'cells') next.layout.ratios = equalRatios(next.params.cells);
  const geometry = deriveGeometry(next);
  const checks = getChecks(next, geometry);
  const blocking = checks.errors.find(isParamIssue);
  if (blocking) return { ok: false, error: blocking.message, checks, project: null };
  return { ok: true, project: next, geometry, checks };
}

export function setRatios(project, ratios) {
  const next = clone(project);
  next.layout.ratios = normalizeRatios(ratios, next.params.cells);
  const geometry = deriveGeometry(next);
  const checks = getChecks(next, geometry);
  const blocking = checks.errors.find(isParamIssue);
  if (blocking) return { ok: false, error: blocking.message, checks, project: null };
  return { ok: true, project: next, geometry, checks };
}

export function setCells(project, value) {
  return setParam(project, 'cells', value);
}

export function equalizeCells(project) {
  return setRatios(project, equalRatios(project.params.cells));
}

export function adjustCell(project, index, deltaMm) {
  const geometry = deriveGeometry(project);
  const cellIndex = Math.round(index) - 1;
  if (cellIndex < 0 || cellIndex >= geometry.cells) {
    return { ok: false, error: '没有这个格子' };
  }
  const delta = num(deltaMm);
  if (!Number.isFinite(delta) || delta === 0) {
    return { ok: false, error: '调整量必须是有效数字' };
  }
  const lengths = [...geometry.cellLengths];
  const target = lengths[cellIndex] + delta;
  if (target < SPEC.minCell) {
    return {
      ok: false,
      error: `第 ${cellIndex + 1} 格会小于 ${SPEC.minCell} mm。先减少其他格子的宽度，或增大内长。`,
    };
  }
  const otherIndexes = lengths.map((_, i) => i).filter((i) => i !== cellIndex);
  const othersTotal = otherIndexes.reduce((sum, i) => sum + lengths[i], 0);
  const othersTarget = geometry.usableLength - target;
  if (othersTarget <= 0 || othersTarget < otherIndexes.length * SPEC.minCell) {
    return {
      ok: false,
      error: `其他格子会小于 ${SPEC.minCell} mm，无法再调整。可以先增大内长，或减少格子。`,
    };
  }
  for (const i of otherIndexes) {
    lengths[i] = lengths[i] * (othersTarget / othersTotal);
  }
  lengths[cellIndex] = target;
  return setRatios(project, lengths.map((length) => length / geometry.usableLength));
}

export function moveDivider(project, dividerIndex, deltaMm) {
  const geometry = deriveGeometry(project);
  const i = Math.round(dividerIndex);
  if (i < 1 || i > geometry.d) return { ok: false, error: '没有这个分隔片' };
  const left = i - 1;
  const right = i;
  const lengths = [...geometry.cellLengths];
  const delta = num(deltaMm);
  if (!Number.isFinite(delta) || delta === 0) return { ok: false, error: '移动量必须是有效数字' };
  if (lengths[left] + delta < SPEC.minCell) {
    return { ok: false, error: `左边的第 ${left + 1} 格会小于 ${SPEC.minCell} mm。` };
  }
  if (lengths[right] - delta < SPEC.minCell) {
    return { ok: false, error: `右边的第 ${right + 1} 格会小于 ${SPEC.minCell} mm。` };
  }
  lengths[left] += delta;
  lengths[right] -= delta;
  return setRatios(project, lengths.map((length) => length / geometry.usableLength));
}

export function setMaterial(project, id, present) {
  const next = clone(project);
  if (!next.material[id]) return { ok: false, error: '未知材料', project: null };
  if (id === 'tape' || id === 'extraBoard') {
    next.material[id].present = Boolean(present);
  } else {
    next.material[id].present = Boolean(present);
    if (present && next.material[id].condition === undefined) next.material[id].condition = 'unknown';
  }
  return { ok: true, project: next, geometry: deriveGeometry(next), checks: getChecks(next) };
}

export function cleanAttrs(raw, limit = 5) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const attrs = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const k = String(item.k ?? item.label ?? '').trim().slice(0, 10);
    const v = String(item.v ?? item.value ?? '').trim().slice(0, 24);
    if (!k || !v || seen.has(k)) continue;
    seen.add(k);
    attrs.push({ k, v });
    if (attrs.length >= limit) break;
  }
  return attrs;
}

export function setMaterialType(project, type, { note = '', condition = 'unknown', label = '', size = null, attrs = null } = {}) {
  const known = [...MATERIAL_TYPES];
  if (!known.includes(type)) {
    return { ok: false, error: '未知的材料类别', project: null };
  }
  const next = clone(project);
  for (const key of known) {
    next.material[key].present = key === type;
    if (key === type) {
      next.material[key].condition = condition;
      next.material[key].confirmed = false;
      if (note) next.material[key].note = note;
      if (label) next.material[key].label = String(label).slice(0, 16);
      if (size) next.material[key].size = size;
      if (attrs !== null) next.material[key].attrs = cleanAttrs(attrs);
    }
  }
  if (type === 'other') next.source.claimedType = 'other';
  else delete next.source.claimedType;
  return { ok: true, project: next, geometry: deriveGeometry(next), checks: getChecks(next) };
}

export function setMaterialAttrs(project, id, attrs) {
  const next = clone(project);
  if (!next.material[id]) return { ok: false, error: '未知材料', project: null };
  next.material[id].attrs = cleanAttrs(attrs);
  next.material[id].preview = null;
  next.modelConfirmed = false;
  return { ok: true, project: next, geometry: deriveGeometry(next), checks: getChecks(next) };
}

export function setMaterialNote(project, id, note) {
  const next = clone(project);
  if (!next.material[id]) return { ok: false, error: '未知材料', project: null };
  next.material[id].note = String(note || '').slice(0, 160);
  return { ok: true, project: next, geometry: deriveGeometry(next), checks: getChecks(next) };
}

export function setMaterialLabel(project, id, label) {
  const next = clone(project);
  if (!next.material[id]) return { ok: false, error: '未知材料', project: null };
  const text = String(label || '').trim().slice(0, 16);
  if (!text) return { ok: false, error: '给这只材料起个名字', project: null };
  next.material[id].label = text;
  return { ok: true, project: next, geometry: deriveGeometry(next), checks: getChecks(next) };
}

export function setMaterialCondition(project, id, condition) {
  const allowed = ['good', 'slight', 'severe', 'unknown'];
  if (!allowed.includes(condition)) return { ok: false, error: '未知的材料状态', project: null };
  const next = clone(project);
  if (!next.material[id]) return { ok: false, error: '未知材料', project: null };
  next.material[id].condition = condition;
  return { ok: true, project: next, geometry: deriveGeometry(next), checks: getChecks(next) };
}

export function setMaterialSize(project, id, size) {
  const next = clone(project);
  if (!next.material[id]) return { ok: false, error: '未知材料', project: null };
  const clean = cleanSize(size);
  if (!clean) return { ok: false, error: '长宽高需在 10–1200 mm 之间', project: null };
  let adjusted = clean;
  if (id === 'carton') {
    adjusted = {
      L: clampRange(clean.L, LIMITS.length.min, LIMITS.length.max),
      W: clampRange(clean.W, LIMITS.width.min, LIMITS.width.max),
      H: clampRange(clean.H, LIMITS.height.min, LIMITS.height.max),
    };
    next.params.length = adjusted.L;
    next.params.width = adjusted.W;
    next.params.height = adjusted.H;
    next.layout.ratios = normalizeRatios(next.layout.ratios, next.params.cells);
  }
  next.material[id].size = adjusted;
  next.modelConfirmed = false;
  return { ok: true, project: next, geometry: deriveGeometry(next), checks: getChecks(next) };
}

export function confirmMaterialModel(project) {
  const type = presentMaterialType(project);
  if (!type) return { ok: false, error: '还没有可确认的材料', project: null };
  const next = clone(project);
  next.material[type].confirmed = true;
  next.modelConfirmed = true;
  if (type === 'carton' && next.material.carton.size) next.dimensionsConfirmed = true;
  return { ok: true, project: next, geometry: deriveGeometry(next), checks: getChecks(next) };
}

export function setCartonCondition(project, condition) {
  const allowed = ['good', 'slight', 'severe', 'unknown'];
  if (!allowed.includes(condition)) return { ok: false, error: '未知的纸盒状态', project: null };
  const next = clone(project);
  next.material.carton.condition = condition;
  return { ok: true, project: next, geometry: deriveGeometry(next), checks: getChecks(next) };
}

export function confirmMaterial(project, id, confirmed = true) {
  const next = clone(project);
  if (!next.material[id]) return { ok: false, error: '未知材料', project: null };
  next.material[id].confirmed = Boolean(confirmed);
  return { ok: true, project: next, geometry: deriveGeometry(next), checks: getChecks(next) };
}

export function setDimensionsConfirmed(project, confirmed) {
  const next = clone(project);
  next.dimensionsConfirmed = Boolean(confirmed);
  return { ok: true, project: next, geometry: deriveGeometry(next), checks: getChecks(next) };
}

export function toggleStep(project, stepId, done = true) {
  const next = clone(project);
  next.progress = next.progress || {};
  if (done) next.progress[stepId] = true;
  else delete next.progress[stepId];
  return next;
}

export function summarizeDiff(before, after) {
  if (!before || !after) return null;
  const bg = deriveGeometry(before);
  const ag = deriveGeometry(after);
  const lines = [];
  const push = (label, b, a, suffix = '') => {
    if (String(b) === String(a)) return;
    lines.push({ label, before: `${b}${suffix}`, after: `${a}${suffix}` });
  };
  for (const key of ['length', 'width', 'height', 'thickness', 'cells']) {
    push(PARAM_LABELS[key], fmt(before.params[key]), fmt(after.params[key]), key === 'cells' ? '' : ' mm');
  }
  push('分隔片', `${bg.d} 片`, `${ag.d} 片`);
  push('分隔片尺寸', `${fmt(bg.pieceLength)}×${fmt(bg.pieceHeight)}`, `${fmt(ag.pieceLength)}×${fmt(ag.pieceHeight)}`, ' mm');
  push('格净长', bg.cellLengths.map(fmt).join('/'), ag.cellLengths.map(fmt).join('/'), ' mm');
  push('盒盖可裁', `${bg.lidPieces} 片`, `${ag.lidPieces} 片`);
  if (bg.extraNeeded !== ag.extraNeeded) {
    push('缺少分隔片', `${bg.extraNeeded} 片`, `${ag.extraNeeded} 片`);
  }
  if (Boolean(before.material.tape?.present) !== Boolean(after.material.tape?.present)) {
    push('胶带', before.material.tape?.present ? '已加入' : '未加入', after.material.tape?.present ? '已加入' : '未加入');
  }
  if (Boolean(before.material.extraBoard?.present) !== Boolean(after.material.extraBoard?.present)) {
    push('备用纸板', before.material.extraBoard?.present ? '已确认' : '未确认', after.material.extraBoard?.present ? '已确认' : '未确认');
  }
  if (before.material.carton?.condition !== after.material.carton?.condition) {
    const names = { good: '完好', slight: '轻微变形', severe: '严重受损', unknown: '待确认' };
    push('纸盒状态', names[before.material.carton?.condition] || '待确认', names[after.material.carton?.condition] || '待确认');
  }
  if (Boolean(before.material.carton?.present) !== Boolean(after.material.carton?.present)) {
    push('旧纸盒', before.material.carton?.present ? '在方案中' : '已移除', after.material.carton?.present ? '在方案中' : '已移除');
  }

  const beforeSteps = getSteps(before, bg);
  const afterSteps = getSteps(after, ag);
  const beforeIds = new Set(beforeSteps.map((step) => step.id));
  const afterIds = new Set(afterSteps.map((step) => step.id));
  const addedSteps = afterSteps.filter((step) => !beforeIds.has(step.id)).map((step) => step.title);
  const removedSteps = beforeSteps.filter((step) => !afterIds.has(step.id)).map((step) => step.title);
  if (beforeSteps.length !== afterSteps.length || addedSteps.length || removedSteps.length) {
    lines.push({ label: '制作步骤', before: `${beforeSteps.length} 步`, after: `${afterSteps.length} 步` });
  }

  const beforeStatus = statusOf(before, getChecks(before, bg));
  const afterStatus = statusOf(after, getChecks(after, ag));
  if (beforeStatus.key !== afterStatus.key) {
    lines.push({ label: '状态', before: beforeStatus.label, after: afterStatus.label });
  }

  return {
    lines,
    addedSteps,
    removedSteps,
    stepCount: { before: beforeSteps.length, after: afterSteps.length },
    status: { before: beforeStatus, after: afterStatus },
    hasChanges: lines.length > 0,
  };
}

export function exportDesignState(project) {
  return {
    title: project.title,
    params: clone(project.params),
    layout: clone(project.layout),
    material: {
      carton: clone(project.material.carton),
      tape: clone(project.material.tape),
      extraBoard: clone(project.material.extraBoard),
    },
    dimensionsConfirmed: project.dimensionsConfirmed,
  };
}

export function exportAiGeometry(project) {
  const g = deriveGeometry(project);
  const r = (value) => Math.round(value * 10) / 10;
  return {
    L: r(g.L),
    W: r(g.W),
    H: r(g.H),
    t: r(g.t),
    cells: g.cells,
    ratios: g.ratios.map((value) => Math.round(value * 1000) / 1000),
    condition: project.material?.carton?.condition || 'unknown',
    tape: g.tape,
    extraBoard: g.extraBoard,
    derived: {
      dividers: g.d,
      usableLength: r(g.usableLength),
      cellLengths: g.cellLengths.map(r),
      pieceLength: r(g.pieceLength),
      pieceHeight: r(g.pieceHeight),
      slotDepth: r(g.slotDepth),
      slotWidth: r(g.slotWidth),
      lidPieces: g.lidPieces,
      extraNeeded: g.extraNeeded,
    },
  };
}

export function mergeDesignState(project, design) {
  const next = clone(project);
  if (!design) return next;
  if (design.params) next.params = { ...next.params, ...clone(design.params) };
  if (design.layout) next.layout = clone(design.layout);
  if (design.material) {
    if (design.material.carton) next.material.carton = { ...next.material.carton, ...clone(design.material.carton) };
    if (design.material.tape) next.material.tape = { ...next.material.tape, ...clone(design.material.tape) };
    if (design.material.extraBoard) next.material.extraBoard = { ...next.material.extraBoard, ...clone(design.material.extraBoard) };
  }
  if (typeof design.dimensionsConfirmed === 'boolean') next.dimensionsConfirmed = design.dimensionsConfirmed;
  next.layout.ratios = normalizeRatios(next.layout.ratios, next.params.cells);
  return next;
}