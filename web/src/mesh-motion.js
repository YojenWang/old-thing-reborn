const easeOut = (t) => 1 - (1 - t) ** 3;

// 保留当前画面作为下一次编辑的起点，连续输入时也能自然接续。
export function createMeshMotion(state, reduced = false, now = performance.now()) {
  const previous = new Map((state.faces || []).map((face) => [face.key, face]));
  let started = now;
  let targets = null;
  let sources = null;
  let removed = [];
  let duration = previous.size ? 340 : 650;
  let active = false;
  return {
    get active() { return active; },
    sample(faces, time = performance.now()) {
      if (!targets) {
        targets = faces;
        const counts = new Map();
        sources = faces.map((face, index) => {
          const group = face.partId || face.key || 'face';
          const ordinal = counts.get(group) || 0;
          counts.set(group, ordinal + 1);
          face.key = face.key || `${group}:${face.partId ? ordinal : index}`;
          const old = previous.get(face.key);
          if (old?.points.length === face.points.length) return { ...old, opacity: old.opacity ?? 1 };
          return {
            ...face,
            opacity: 0,
            points: face.points.map(([x, y, z]) => [x, y, previous.size ? z + 24 : z * 0.65]),
          };
        });
        const keys = new Set(targets.map((face) => face.key));
        removed = [...previous.values()].filter((face) => !keys.has(face.key));
        if (reduced) duration = 0;
        started = now;
      }
      const progress = duration ? Math.min(1, Math.max(0, (time - started) / duration)) : 1;
      const t = easeOut(progress);
      active = progress < 1 && (removed.length > 0 || sources.some((source, i) => source.opacity !== 1
        || source.points.some((point, j) => point.some((v, axis) => Math.abs(v - targets[i].points[j][axis]) > 0.001))));
      const current = faces.map((face, i) => ({
        ...face,
        key: targets[i].key,
        opacity: (sources[i].opacity ?? 1) + (1 - (sources[i].opacity ?? 1)) * t,
        emphasis: progress < 1 && sources[i].points.some((point, j) => point.some((v, axis) => Math.abs(v - face.points[j][axis]) > .01))
          ? Math.sin(progress * Math.PI) * .8 : 0,
        points: face.points.map((point, j) => point.map((v, axis) => sources[i].points[j][axis] + (v - sources[i].points[j][axis]) * t)),
      }));
      if (progress < 1) current.push(...removed.map((face) => ({
        ...face,
        opacity: (face.opacity ?? 1) * (1 - t),
        points: face.points.map(([x, y, z]) => [x, y, z + t * 12]),
      })));
      state.faces = current;
      return current;
    },
  };
}
