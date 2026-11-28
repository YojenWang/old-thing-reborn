import test from 'node:test';
import assert from 'node:assert/strict';
import { createMeshMotion } from '../web/src/mesh-motion.js';

const face = (x, key = 'part:0') => ({ key, points: [[x, 0, 0], [x, 1, 1]], normal: { x: 1, y: 0, z: 0 } });

test('连续改尺寸从当前可见形状接续，最终精确回到目标尺寸', () => {
  const state = {};
  createMeshMotion(state, true, 0).sample([face(0)], 0);
  const first = createMeshMotion(state, false, 0);
  assert.equal(first.sample([face(10)], 0)[0].points[0][0], 0);
  const middle = first.sample([face(10)], 100)[0].points[0][0];
  assert.ok(middle > 0 && middle < 10);
  const second = createMeshMotion(state, false, 100);
  assert.equal(second.sample([face(20)], 100)[0].points[0][0], middle);
  assert.equal(second.sample([face(20)], 500)[0].points[0][0], 20);
  assert.equal(second.active, false);
});

test('新增和移除部件连续过渡；减少动态时立即展示最终结构', () => {
  const state = {};
  createMeshMotion(state, true, 0).sample([face(0, 'old')], 0);
  const motion = createMeshMotion(state, false, 0);
  const start = motion.sample([face(10, 'new')], 0);
  assert.equal(start.find((item) => item.key === 'new').opacity, 0);
  assert.equal(start.find((item) => item.key === 'old').opacity, 1);
  const end = motion.sample([face(10, 'new')], 400);
  assert.equal(end.length, 1);
  assert.equal(end[0].opacity, 1);
  const immediate = createMeshMotion(state, true, 300).sample([face(30)], 300);
  assert.equal(immediate.length, 1);
  assert.equal(immediate[0].points[0][0], 30);
});
