import {
  adjustCell,
  deriveGeometry,
  equalizeCells,
  getChecks,
  getSteps,
  moveDivider,
  setMaterial,
  setParam,
  summarizeDiff,
} from './model.js';

const CN = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };

function parseLooseInt(token) {
  if (token == null) return NaN;
  if (/^\d+$/.test(token)) return Number(token);
  if (token === '十') return 10;
  if (token.includes('十')) {
    const [left, right] = token.split('十');
    return (left ? CN[left] ?? NaN : 1) * 10 + (right ? CN[right] ?? NaN : 0);
  }
  return CN[token] ?? NaN;
}

function parseLength(token, unit) {
  const value = Number(token);
  if (!Number.isFinite(value)) return NaN;
  if (unit === 'cm' || unit === '厘米') return value * 10;
  return value;
}

function findUnit(text, fallback = 'mm') {
  const match = text.match(/(cm|厘米|mm|毫米)/);
  return match ? match[1] : fallback;
}

export function applyOperations(project, operations) {
  let current = project;
  for (let i = 0; i < operations.length; i += 1) {
    const op = operations[i];
    let result;
    switch (op.type) {
      case 'setParam':
        result = setParam(current, op.key, op.value);
        break;
      case 'setCells':
        result = setParam(current, 'cells', op.value);
        break;
      case 'adjustCell':
        result = adjustCell(current, op.index, op.deltaMm);
        break;
      case 'moveDivider':
        result = moveDivider(current, op.index, op.deltaMm);
        break;
      case 'setMaterial':
        result = setMaterial(current, op.id, op.present);
        break;
      case 'equalize':
        result = equalizeCells(current);
        break;
      default:
        return { ok: false, error: `不支持的修改类型：${op.type || '未知'}`, failedAt: op };
    }
    if (!result.ok) {
      return { ok: false, error: result.error, failedAt: op, checks: result.checks };
    }
    current = result.project;
  }
  const geometry = deriveGeometry(current);
  return {
    ok: true,
    project: current,
    geometry,
    checks: getChecks(current, geometry),
    steps: getSteps(current, geometry),
  };
}

const HELP = [
  '我可以处理这些修改：',
  '· 分成三个格子 / 多加一格 / 少一格',
  '· 这个格子宽一点 / 第 2 格加宽 10 mm',
  '· 内长改成 240 mm / 盒子高一点 / 薄一点',
  '· 不要胶带 / 加上胶带 / 平均分配',
].join('\n');

export function parseCommand(rawText, project, selection = {}) {
  const text = String(rawText || '').trim().slice(0, 300);
  if (!text) return { kind: 'help', message: HELP };
  if (!project) return { kind: 'help', message: '还没有打开的项目。先从示例或照片建立材料卡。' };

  if (/^(撤销|回退|退一步|undo)$/i.test(text) || /^撤销(一步|刚才)/.test(text)) {
    return { kind: 'action', action: 'undo', message: '已撤销上一步修改。' };
  }
  if (/^(重置|恢复默认|重新开始)$/.test(text)) {
    return { kind: 'action', action: 'reset', message: '把方案恢复到示例默认参数。' };
  }
  if (/瓶子|瓶身|切瓶|塑料瓶/.test(text)) {
    return {
      kind: 'help',
      message: '当前工作台只支持「纸盒分隔收纳」，瓶子方案仍是灵感草稿，我不会把它假装成可制作修改。可以回到用途页查看瓶子方向。',
    };
  }
  if (/(换一个|再来一个|另一个方案|重新想)/.test(text)) {
    return {
      kind: 'help',
      message: '首版工作台只维护一个纸盒结构。要换方向，请回到「用途」页；当前设计会保留，不会覆盖。',
    };
  }

  const operations = [];
  const notes = [];

  const cellsIncrement = /(?:多|加|添)\s*(?:一)?\s*个?\s*格/.test(text);
  const cellsDecrement = /(?:少|减|去)\s*(?:一)?\s*个?\s*格/.test(text);
  const cellsExplicit = text.match(/(?:分成|切成|做成|改为|改成|变成|需要|要)\s*([0-9一二三四五六七八九十两]+)\s*个?\s*格/);
  const cellsCount = text.match(/格子(?:数量|数)?\s*(?:改成|改为|设为|调到|为|是|:|：)?\s*([0-9一二三四五六七八九十两]+)/);

  if (cellsIncrement || cellsDecrement) {
    const delta = cellsIncrement ? 1 : -1;
    const value = project.params.cells + delta;
    operations.push({ type: 'setParam', key: 'cells', value });
    notes.push(`格子数${delta > 0 ? '增加' : '减少'}到 ${value} 格`);
  } else if (cellsExplicit || cellsCount) {
    const value = parseLooseInt((cellsExplicit || cellsCount)[1]);
    if (Number.isFinite(value)) {
      operations.push({ type: 'setParam', key: 'cells', value });
      notes.push(`格子数改为 ${value} 格`);
    }
  }

  const cellRef = text.match(/第\s*([0-9一二三四五六七八九十两]+)\s*个?\s*格/);
  const widen = /(?:加宽|宽一点|宽一些|变宽|拓宽|留宽)/.test(text);
  const narrow = /(?:收窄|窄一点|窄一些|变窄|留窄)/.test(text);
  if ((widen || narrow) && (/格/.test(text) || cellRef)) {
    const index = cellRef ? parseLooseInt(cellRef[1]) : Number(selection.cell) || 1;
    const amountMatch = text.match(/(?:加宽|收窄|宽一点|窄一点|宽一些|窄一些|变宽|变窄|拓宽|留宽|留窄)\s*([0-9]+(?:\.[0-9]+)?)\s*(cm|厘米|mm|毫米)?/);
    const amount = amountMatch ? parseLength(amountMatch[1], amountMatch[2] || 'mm') : 10;
    const delta = widen ? amount : -amount;
    operations.push({ type: 'adjustCell', index, deltaMm: delta });
    notes.push(`第 ${index} 格${widen ? '加宽' : '收窄'} ${amount} mm`);
  }

  const dimensionPatterns = [
    ['length', /(?:内长|盒内长|内部长度|长度)\s*(?:改成|改为|设为|调到|调成|到|为|是|:|：)?\s*([0-9]+(?:\.[0-9]+)?)\s*(cm|厘米|mm|毫米)?/],
    ['width', /(?:内宽|盒内宽|内部宽度|宽度)\s*(?:改成|改为|设为|调到|调成|到|为|是|:|：)?\s*([0-9]+(?:\.[0-9]+)?)\s*(cm|厘米|mm|毫米)?/],
    ['height', /(?:内高|盒内高|内部高度|高度)\s*(?:改成|改为|设为|调到|调成|到|为|是|:|：)?\s*([0-9]+(?:\.[0-9]+)?)\s*(cm|厘米|mm|毫米)?/],
    ['thickness', /(?:纸板厚度|板厚|厚度|纸板厚)\s*(?:改成|改为|设为|调到|调成|到|为|是|:|：)?\s*([0-9]+(?:\.[0-9]+)?)\s*(cm|厘米|mm|毫米)?/],
  ];
  for (const [key, pattern] of dimensionPatterns) {
    const match = text.match(pattern);
    if (!match) continue;
    const value = parseLength(match[1], match[2] || 'mm');
    operations.push({ type: 'setParam', key, value });
    notes.push(`${key === 'length' ? '内长' : key === 'width' ? '内宽' : key === 'height' ? '内高' : '纸板厚度'}改为 ${value} mm`);
  }

  const relative = [
    ['length', /(?:盒子|内长|整体)?\s*长一点/, 10],
    ['length', /(?:盒子|内长|整体)?\s*短一点/, -10],
    ['width', /(?:盒子|内宽|整体)\s*宽一点/, 10],
    ['width', /(?:盒子|内宽|整体)\s*窄一点/, -10],
    ['height', /(?:盒子|内高|整体)?\s*高一点/, 10],
    ['height', /(?:盒子|内高|整体)?\s*矮一点/, -10],
    ['thickness', /厚一点/, 0.5],
    ['thickness', /薄一点/, -0.5],
  ];
  for (const [key, pattern, delta] of relative) {
    if (pattern.test(text) && !operations.some((op) => op.type === 'setParam' && op.key === key)) {
      operations.push({ type: 'setParam', key, value: Number((project.params[key] + delta).toFixed(1)) });
      notes.push(`${key === 'length' ? '内长' : key === 'width' ? '内宽' : key === 'height' ? '内高' : '纸板厚度'}${delta > 0 ? '增加' : '减少'} ${Math.abs(delta)} mm`);
    }
  }

  if (/(?:不要|不用|去掉|移除|拿掉|省掉|取消)\s*(?:美纹纸)?\s*胶带/.test(text)) {
    operations.push({ type: 'setMaterial', id: 'tape', present: false });
    notes.push('移除胶带，粘贴步骤会一并消失');
  } else if (/(?:加上?|加入|需要|用|贴)\s*(?:美纹纸)?\s*胶带/.test(text)) {
    operations.push({ type: 'setMaterial', id: 'tape', present: true });
    notes.push('加入胶带，步骤会补上辅助固定');
  }

  if (/(?:没有|不要|不用|去掉|移除|取消)\s*备用纸板/.test(text)) {
    operations.push({ type: 'setMaterial', id: 'extraBoard', present: false });
    notes.push('备用纸板标记为没有');
  } else if (/(?:有|加|需要|准备|确认)\s*(?:一块|一些)?\s*备用纸板/.test(text)) {
    operations.push({ type: 'setMaterial', id: 'extraBoard', present: true });
    notes.push('确认有备用纸板');
  }

  if (/(?:平均|等宽|均分|一样宽)/.test(text)) {
    operations.push({ type: 'equalize' });
    notes.push('所有格子恢复等宽');
  }

  const dividerMove = text.match(/第\s*([0-9一二三四五六七八九十两]+)\s*个?\s*分隔片\s*(向左|往左|左移|向右|往右|右移)\s*([0-9]+(?:\.[0-9]+)?)?\s*(cm|厘米|mm|毫米)?/);
  if (dividerMove) {
    const index = parseLooseInt(dividerMove[1]);
    const amount = dividerMove[3] ? parseLength(dividerMove[3], dividerMove[4] || 'mm') : 5;
    const delta = /左/.test(dividerMove[2]) ? -amount : amount;
    operations.push({ type: 'moveDivider', index, deltaMm: delta });
    notes.push(`第 ${index} 片分隔片向${delta > 0 ? '右' : '左'}移动 ${amount} mm`);
  }

  if (operations.length === 0) {
    return { kind: 'unknown', message: '本地规则没有理解这句话。可以换一种说法，或点下面的示例。' };
  }

  const result = applyOperations(project, operations);
  if (!result.ok) {
    return {
      kind: 'proposal',
      baseRevision: project.revision,
      source: 'local',
      operations,
      explanation: notes.join('；'),
      error: result.error,
      checks: result.checks || null,
      previewProject: null,
      diff: null,
      steps: null,
    };
  }

  return {
    kind: 'proposal',
    baseRevision: project.revision,
    source: 'local',
    operations,
    explanation: notes.join('；'),
    error: null,
    checks: result.checks,
    previewProject: result.project,
    diff: summarizeDiff(project, result.project),
    steps: result.steps,
  };
}

export { HELP };