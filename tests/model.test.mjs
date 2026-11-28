import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adjustCell,
  createPhotoProject,
  createSampleProject,
  deriveGeometry,
  fmt,
  getChecks,
  getSteps,
  getWorkshopMaterials,
  moveDivider,
  setCartonCondition,
  setDimensionsConfirmed,
  setMaterial,
  setParam,
  statusOf,
  summarizeDiff,
  confirmMaterial,
  setMaterialAttrs,
} from '../web/src/model.js';
import { materialPreview } from '../web/src/material-model.js';
import { parseCommand } from '../web/src/nlp.js';
import { ProjectStore } from '../web/src/store.js';

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) { this.map.set(key, String(value)); }
  removeItem(key) { this.map.delete(key); }
}

const near = (a, b, eps = 0.15) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

test('示例项目：几何、材料与步骤由同一状态生成', () => {
  const project = createSampleProject(1000, 'carton');
  const g = deriveGeometry(project);
  assert.equal(g.cells, 3);
  assert.equal(g.d, 2);
  near(g.cellLengths[0], 214 / 3);
  near(g.pieceLength, 149);
  near(g.pieceHeight, 88);
  near(g.slotWidth, 3.5);
  assert.equal(g.slotDepth, 8);
  assert.equal(g.fitPerLid, 2);
  assert.equal(g.extraNeeded, 0);
  const checks = getChecks(project, g);
  assert.equal(checks.errors.length, 0);
  assert.ok(checks.warnings.some((item) => item.code === 'material.no_tape'));
  assert.equal(statusOf(project, checks).key, 'ready');
  const steps = getSteps(project, g);
  assert.equal(steps.length, 6);
  assert.ok(steps[4].body.includes('形成 3 个格子'));
  assert.ok(steps[0].body.includes('220'));
  const materials = getWorkshopMaterials(project, g);
  assert.equal(materials.find((item) => item.id === 'dividers').qty, 2);
});

test('有效参数：修改内长后视图、材料、步骤同步', () => {
  const project = createSampleProject(undefined, 'carton');
  const result = setParam(project, 'length', 240);
  assert.equal(result.ok, true);
  const g = deriveGeometry(result.project);
  near(g.cellLengths[0], 234 / 3);
  const steps = getSteps(result.project, g);
  assert.ok(steps[0].body.includes('240'));
  assert.ok(steps[4].body.includes('78'));
  assert.ok(getChecks(result.project, g).passed.some((item) => item.message.includes('78')));
  const materials = getWorkshopMaterials(result.project, g);
  assert.equal(materials.find((item) => item.id === 'dividers').qty, 2);
});

test('无效尺寸被拦截，项目保持不变', () => {
  const project = createSampleProject(undefined, 'carton');
  for (const [key, value] of [['length', 60], ['width', 30], ['height', 20], ['thickness', 0.5], ['cells', 7], ['cells', 2.5], ['length', 'abc']]) {
    const result = setParam(project, key, value);
    assert.equal(result.ok, false, `${key}=${value} 应被拒绝`);
    assert.ok(result.error);
    assert.equal(result.project, null);
  }
  assert.equal(project.params.length, 220);
  assert.equal(project.params.cells, 3);
});

test('几何越界被拦截：格子太窄 / 盒子太小', () => {
  const project = createSampleProject(undefined, 'carton');
  const fiveCells = setParam(project, 'cells', 5);
  assert.equal(fiveCells.ok, true);
  let result = setParam(fiveCells.project, 'length', 130);
  assert.equal(result.ok, false);
  assert.match(result.error, /小于 30 mm/);

  result = setParam(project, 'cells', 6);
  assert.equal(result.ok, true);
  assert.ok(result.checks.errors.some((item) => item.code === 'material.lid_shortage'));

  const small = { ...project, params: { ...project.params, length: 120, thickness: 5, cells: 2 } };
  result = setParam(small, 'cells', 6);
  assert.equal(result.ok, false);
  assert.match(result.error, /小于 30 mm/);
});

test('分隔片拖动与格子加宽的边界', () => {
  const project = createSampleProject(undefined, 'carton');
  let result = moveDivider(project, 1, 5);
  assert.equal(result.ok, true);
  let g = deriveGeometry(result.project);
  near(g.cellLengths[0], 214 / 3 + 5);
  near(g.cellLengths[1], 214 / 3 - 5);
  near(g.cellLengths.reduce((a, b) => a + b, 0), 214);

  result = moveDivider(project, 1, 1000);
  assert.equal(result.ok, false);

  result = adjustCell(project, 1, 10);
  assert.equal(result.ok, true);
  g = deriveGeometry(result.project);
  near(g.cellLengths[0], 214 / 3 + 10);
  near(g.cellLengths.reduce((a, b) => a + b, 0), 214);

  result = adjustCell(project, 1, 500);
  assert.equal(result.ok, false);
});

test('移除胶带后粘贴步骤消失，加入后重新出现', () => {
  const project = createSampleProject(undefined, 'carton');
  const withTape = setMaterial(project, 'tape', true);
  assert.equal(withTape.ok, true);
  let steps = getSteps(withTape.project);
  assert.ok(steps.some((step) => step.id === 'tape'));
  const diffAdd = summarizeDiff(project, withTape.project);
  assert.ok(diffAdd.lines.some((line) => line.label === '制作步骤'));
  assert.ok(diffAdd.addedSteps.includes('用胶带辅助固定'));

  const withoutTape = setMaterial(withTape.project, 'tape', false);
  steps = getSteps(withoutTape.project);
  assert.ok(!steps.some((step) => step.id === 'tape'));
  const diffRemove = summarizeDiff(withTape.project, withoutTape.project);
  assert.ok(diffRemove.removedSteps.includes('用胶带辅助固定'));
  assert.ok(!diffRemove.lines.some((line) => line.after.includes('已加入')));
});

test('材料不足：盒盖不够时阻断，备用纸板确认后解除', () => {
  const project = createSampleProject(undefined, 'carton');
  let result = setParam(project, 'cells', 4);
  assert.equal(result.ok, true);
  let checks = result.checks;
  assert.ok(checks.errors.some((item) => item.code === 'material.lid_shortage'));
  assert.equal(statusOf(result.project, checks).key, 'blocked');

  const withBoard = setMaterial(result.project, 'extraBoard', true);
  checks = withBoard.checks;
  assert.ok(!checks.errors.some((item) => item.code === 'material.lid_shortage'));
  const steps = getSteps(withBoard.project);
  assert.equal(steps.find((step) => step.id === 'cut-dividers').blocked, false);
  assert.ok(getWorkshopMaterials(withBoard.project).some((item) => item.id === 'extraBoard'));

  const withoutBoard = setMaterial(withBoard.project, 'extraBoard', false);
  assert.ok(withoutBoard.checks.errors.some((item) => item.code === 'material.lid_shortage'));
  assert.equal(getSteps(withoutBoard.project).find((step) => step.id === 'cut-dividers').blocked, true);
});

test('移除必需纸盒 / 严重受损纸盒会阻断', () => {
  const project = createSampleProject(undefined, 'carton');
  const removed = setMaterial(project, 'carton', false);
  assert.ok(removed.checks.errors.some((item) => item.code === 'material.no_carton'));
  assert.equal(statusOf(removed.project, removed.checks).key, 'blocked');

  const damaged = setCartonCondition(project, 'severe');
  assert.ok(damaged.checks.errors.some((item) => item.code === 'material.carton_damaged'));
  assert.equal(statusOf(damaged.project, damaged.checks).key, 'blocked');
});

test('材料预览优先使用 AI 几何，修改结构规格后立即失效', () => {
  let project = createSampleProject(1000);
  project.material.bottle.preview = {
    model: 'deepseek-chat',
    parts: [{ id: 'cap', name: '黑色瓶盖', shape: 'cylinder', radius: 16, height: 10, at: [0, 0, 210], color: 'black' }],
  };
  assert.equal(materialPreview(project).parts[0].color, 'black');
  project = setMaterialAttrs(project, 'bottle', [{ k: '瓶盖', v: '白色翻盖' }]).project;
  assert.equal(project.material.bottle.preview, null);
  assert.equal(project.modelConfirmed, false);
});

test('照片项目先待确认，确认后进入可制作', () => {
  const project = createPhotoProject({ photo: 'data:image/png;base64,abc', materialType: 'carton' });
  let checks = getChecks(project);
  assert.ok(checks.warnings.some((item) => item.code === 'confirm.dimensions'));
  assert.ok(checks.warnings.some((item) => item.code === 'confirm.category'));
  assert.equal(statusOf(project, checks).key, 'unconfirmed');

  const confirmedCategory = confirmMaterial(project, 'carton', true);
  const confirmedDims = setDimensionsConfirmed(confirmedCategory.project, true);
  checks = confirmedDims.checks;
  assert.equal(checks.errors.length, 0);
  assert.equal(statusOf(confirmedDims.project, checks).key, 'ready');
});

test('五组有效参数保持视图、材料、步骤一致', () => {
  const groups = [
    { L: 220, W: 150, H: 90, t: 3, c: 3 },
    { L: 300, W: 200, H: 120, t: 2.5, c: 4 },
    { L: 180, W: 120, H: 70, t: 2, c: 3 },
    { L: 400, W: 250, H: 150, t: 4, c: 5 },
    { L: 260, W: 180, H: 100, t: 3.5, c: 2 },
  ];
  for (const item of groups) {
    let project = createSampleProject(undefined, 'carton');
    for (const [key, value] of [['length', item.L], ['width', item.W], ['height', item.H], ['thickness', item.t], ['cells', item.c]]) {
      const result = setParam(project, key, value);
      assert.equal(result.ok, true, `${key}=${value} 应有效: ${result.error || ''}`);
      project = result.project;
    }
    project = setMaterial(project, 'extraBoard', true).project;
    const g = deriveGeometry(project);
    assert.equal(g.d, g.cells - 1);
    near(g.cellLengths.reduce((a, b) => a + b, 0) + g.d * g.t, g.L);
    assert.equal(getWorkshopMaterials(project, g).find((m) => m.id === 'dividers').qty, g.d);
    const steps = getSteps(project, g);
    assert.ok(steps.find((step) => step.id === 'insert').body.includes(`形成 ${g.cells} 个格子`));
    assert.ok(steps.find((step) => step.id === 'mark').detail.includes(`${g.d * 2} 个`));
    assert.equal(getChecks(project, g).errors.length, 0);
  }
});

test('自然语言：分成三个格子生成可应用提案', () => {
  const project = setParam(createSampleProject(undefined, 'carton'), 'cells', 2).project;
  const proposal = parseCommand('分成三个格子', project);
  assert.equal(proposal.kind, 'proposal');
  assert.equal(proposal.error, null);
  assert.equal(proposal.previewProject.params.cells, 3);
  assert.ok(proposal.diff.lines.some((line) => line.label === '格子数量'));
  assert.ok(proposal.checks.errors.length === 0);
});

test('自然语言：非法格子数不产生可应用项目', () => {
  const proposal = parseCommand('分成九个格子', createSampleProject(undefined, 'carton'));
  assert.equal(proposal.kind, 'proposal');
  assert.ok(proposal.error);
  assert.equal(proposal.previewProject, null);
});

test('自然语言：格子加宽、单位换算、胶带移除', () => {
  const project = createSampleProject(undefined, 'carton');
  const first = parseCommand('这个格子宽一点', project, { cell: 2 });
  assert.equal(first.error, null);
  const g1 = deriveGeometry(first.previewProject);
  near(g1.cellLengths[1], 214 / 3 + 10);

  const explicit = parseCommand('第2格加宽10mm', project);
  assert.equal(explicit.error, null);
  near(deriveGeometry(explicit.previewProject).cellLengths[1], 214 / 3 + 10);

  const cm = parseCommand('内长改成 25cm', project);
  assert.equal(cm.previewProject.params.length, 250);

  const withTape = setMaterial(project, 'tape', true).project;
  const removeTape = parseCommand('不要胶带', withTape);
  assert.equal(removeTape.previewProject.material.tape.present, false);
  assert.ok(removeTape.diff.removedSteps.includes('用胶带辅助固定'));

  const high = parseCommand('盒子高一点', project);
  assert.equal(high.previewProject.params.height, 100);

  const undo = parseCommand('撤销', project);
  assert.equal(undo.kind, 'action');
  assert.equal(undo.action, 'undo');
});

test('自然语言：拒绝瓶子方向，不覆盖当前设计', () => {
  const proposal = parseCommand('把瓶子切开做花盆', createSampleProject(undefined, 'carton'));
  assert.equal(proposal.kind, 'help');
  assert.match(proposal.message, /纸盒分隔收纳/);
});

test('撤销恢复、刷新持久化与版本快照', () => {
  const storage = new MemoryStorage();
  const store = new ProjectStore(storage);
  store.start(createSampleProject(undefined, 'carton'));

  const changed = setParam(store.project, 'length', 240).project;
  store.commit(changed, { label: '内长改为 240' });
  assert.equal(store.project.params.length, 240);
  assert.equal(store.project.revision, 2);
  assert.equal(store.canUndo(), true);

  const snapshot = store.saveSnapshot('长盒版本');
  assert.ok(snapshot);
  const changedAgain = setParam(store.project, 'cells', 4).project;
  store.commit(changedAgain, { label: '加到四格' });
  assert.equal(store.project.params.cells, 4);

  assert.equal(store.restoreSnapshot(snapshot.id), true);
  assert.equal(store.project.params.length, 240);
  assert.equal(store.project.params.cells, 3);

  assert.equal(store.undo(), true);
  assert.equal(store.project.params.cells, 4);

  const reloaded = new ProjectStore(storage);
  assert.equal(reloaded.project.params.cells, 4);
  assert.equal(reloaded.project.params.length, 240);
  assert.ok(reloaded.savedAt);

  reloaded.updateProgress('measure', true);
  const reloaded2 = new ProjectStore(storage);
  assert.equal(reloaded2.project.progress.measure, true);
});

test('本地存储损坏时不伪造项目', () => {
  const storage = new MemoryStorage();
  storage.setItem('bzjt:v1:project', '{not json');
  const store = new ProjectStore(storage);
  assert.equal(store.project, null);
  assert.match(store.storageError, /无法读取/);
});

test('差异摘要包含参数、步骤与状态变化', () => {
  const project = createSampleProject(undefined, 'carton');
  const fourCells = setParam(project, 'cells', 4).project;
  const diff = summarizeDiff(project, fourCells);
  assert.ok(diff.lines.some((line) => line.label === '格子数量'));
  assert.ok(diff.lines.some((line) => line.label === '缺少分隔片'));
  assert.equal(diff.status.before.key, 'ready');
  assert.equal(diff.status.after.key, 'blocked');
  assert.ok(diff.hasChanges);
  assert.equal(fmt(214 / 3), '71.3');
});