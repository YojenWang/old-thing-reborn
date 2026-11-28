import { presentMaterialType } from './model.js';

export const MATERIAL_SIZE_DEFAULTS = {
  carton: { L: 220, W: 150, H: 90 },
  bottle: { L: 65, W: 65, H: 220 },
  can: { L: 66, W: 66, H: 115 },
  jar: { L: 90, W: 90, H: 120 },
  tube: { L: 46, W: 46, H: 300 },
  bag: { L: 300, W: 120, H: 350 },
  wood: { L: 400, W: 200, H: 18 },
  other: { L: 180, W: 120, H: 80 },
};

export const MATERIAL_SIZE_RANGES = {
  carton: { L: [120, 600], W: [60, 400], H: [40, 300] },
  bottle: { L: [20, 400], W: [20, 400], H: [40, 800] },
  can: { L: [30, 200], W: [30, 200], H: [40, 300] },
  jar: { L: [40, 250], W: [40, 250], H: [40, 300] },
  tube: { L: [20, 400], W: [20, 400], H: [40, 800] },
  bag: { L: [100, 600], W: [60, 400], H: [100, 600] },
  wood: { L: [50, 1200], W: [50, 800], H: [5, 120] },
  other: { L: [20, 800], W: [20, 800], H: [20, 800] },
};

export function materialFacts(project) {
  const type = presentMaterialType(project);
  const slot = type ? project.material[type] : null;
  const fallback = MATERIAL_SIZE_DEFAULTS[type] || MATERIAL_SIZE_DEFAULTS.other;
  const stored = slot?.size;
  const size = type === 'carton' && !stored
    ? { L: project.params.length, W: project.params.width, H: project.params.height }
    : {
      L: stored?.L || fallback.L,
      W: stored?.W || fallback.W,
      H: stored?.H || fallback.H,
    };
  return {
    type: type || 'other',
    label: slot?.label || (type ? project.title : '未命名材料'),
    condition: slot?.condition || 'unknown',
    note: slot?.note || project.source?.brief || '',
    size,
    attrs: Array.isArray(slot?.attrs) ? slot.attrs : [],
  };
}

function boxPart(id, name, size, at, color) {
  return { id, name, shape: 'box', size, at, color };
}

function openBox(L, W, H, { wall = 3, color = 'kraft', floor = 'inner' } = {}) {
  const height = Math.max(6, H - wall);
  return [
    boxPart('base', '底部', [L, W, wall], [0, 0, 0], floor),
    boxPart('wall-l', '左侧板', [wall, W, height], [-L / 2 + wall / 2, 0, wall], color),
    boxPart('wall-r', '右侧板', [wall, W, height], [L / 2 - wall / 2, 0, wall], color),
    boxPart('wall-f', '前侧板', [Math.max(4, L - wall * 2), wall, height], [0, -W / 2 + wall / 2, wall], color),
    boxPart('wall-b', '后侧板', [Math.max(4, L - wall * 2), wall, height], [0, W / 2 - wall / 2, wall], color),
  ];
}

const SQUARE = /方形|正方|长方|方瓶|方盒|方管|方筒|棱柱|六边|八角|扁方|扁平/;
const NO_CAP = /无盖|没有盖|缺盖|盖已丢|无瓶盖|盖缺失|不带盖/;
const DOUBLE_CAP = /双层|两层|双盖|套盖/;
const SPRAY_CAP = /喷雾|按压|泵头|喷头/;
const FLIP_CAP = /翻盖|运动|吸嘴|饮水/;
const BIG_CAP = /大|宽|加高/;
const SMALL_CAP = /小|矮|薄|迷你/;
const SEALED = /有盖|带盖|封口|密封|未开|完整|拉环/;
const OPENED = /已开|开口|开盖|空罐|无盖/;
const OPAQUE = /磨砂|不透明|实色|彩色|乳白|瓷|金属漆/;

function attrText(facts) {
  return facts.attrs.map((item) => `${item.k}${item.v}`).join(' ');
}

function attrValue(facts, pattern) {
  const hit = facts.attrs.find((item) => pattern.test(item.k));
  return hit ? String(hit.v) : '';
}

function attrNumber(facts, pattern) {
  const hit = facts.attrs.find((item) => pattern.test(item.k));
  if (!hit) return null;
  const match = String(hit.v).match(/\d+(?:\.\d+)?/);
  const value = match ? Number(match[0]) : NaN;
  return Number.isFinite(value) && value > 0 ? value : null;
}

const COLOR_HINTS = [
  [/黑|深灰/, 'black'],
  [/红|橙/, 'red'],
  [/蓝/, 'blue'],
  [/黄/, 'yellow'],
  [/绿/, 'green'],
  [/白/, 'white'],
];

function attrColor(facts, pattern, fallback = '') {
  const value = attrValue(facts, pattern);
  return COLOR_HINTS.find(([words]) => words.test(value))?.[1] || fallback;
}

export function materialPreview(project) {
  const facts = materialFacts(project);
  const saved = project.material?.[facts.type]?.preview;
  if (saved?.parts?.length) {
    return {
      title: `${facts.label} · AI 近似模型`,
      summary: `AI 已按 ${facts.size.L} × ${facts.size.W} × ${facts.size.H} mm 和当前结构规格重建。`,
      parts: saved.parts,
    };
  }
  const { L, W, H } = facts.size;
  const extra = attrText(facts);
  const bottleColors = facts.attrs
    .filter((item) => /瓶身|瓶体|材质|颜色|标签|标贴|瓶盖|盖子/.test(item.k))
    .map((item) => item.v)
    .join(' ');
  const squared = SQUARE.test(`${facts.label} ${facts.note} ${extra}`) && !COLOR_HINTS.some(([words]) => words.test(bottleColors));
  const wall = Math.min(8, Math.max(1, attrNumber(facts, /厚/) || 3));
  let parts;
  if (facts.type === 'bottle' || facts.type === 'jar') {
    const isJar = facts.type === 'jar';
    const capText = attrValue(facts, /瓶盖|盖子|盖/);
    const withoutCap = NO_CAP.test(capText) || NO_CAP.test(extra);
    const bodyH = isJar ? H * 0.82 : H * 0.76;
    const neckH = isJar ? Math.max(4, H * 0.06) : H * 0.18;
    const capH = Math.max(4, H - bodyH - neckH);
    const r = Math.max(8, Math.min(L, W) / 2);
    const neckMm = attrNumber(facts, /瓶口|口径|内径/);
    const neckR = Math.max(5, Math.min(isJar ? r * 0.9 : r * 0.66, r * 0.82, neckMm ? neckMm / 2 : Infinity));
    const bodyColor = attrColor(facts, /瓶身|瓶体|材质|颜色/, OPAQUE.test(`${facts.label} ${extra}`) ? 'soft' : 'clear');
    const liquidColor = attrColor(facts, /饮料|液体|内容物|容量/);
    const capColor = attrColor(facts, /瓶盖|盖子|盖/, isJar ? 'white' : 'green');
    const detailColor = capColor === 'black' || capColor === 'dark' ? 'inner' : 'white';
    const labelColor = attrColor(facts, /标签|标贴/);
    let capR = neckR + 2;
    let capTop = capH;
    if (BIG_CAP.test(capText)) {
      capR = Math.min(r, neckR + 6);
      capTop = capH * 1.3;
    } else if (SMALL_CAP.test(capText)) {
      capR = neckR + 1;
      capTop = Math.max(3, capH * 0.6);
    }
    const capAt = bodyH + neckH;
    let capParts = [];
    if (!withoutCap) {
      if (DOUBLE_CAP.test(capText)) {
        capParts = [
          { id: 'cap', name: '瓶盖下层', shape: 'cylinder', radius: capR, height: capTop * 0.55, at: [0, 0, capAt], color: capColor },
          { id: 'cap-top', name: '瓶盖上层', shape: 'cylinder', radius: capR * 0.72, height: capTop * 0.6, at: [0, 0, capAt + capTop * 0.55], color: detailColor },
        ];
      } else if (SPRAY_CAP.test(capText)) {
        capParts = [
          { id: 'cap', name: '泵头', shape: 'cylinder', radius: capR * 0.8, height: capTop * 0.8, at: [0, 0, capAt], color: capColor },
          boxPart('nozzle', '喷嘴', [capR * 1.7, capR * 0.9, capTop * 0.4], [capR * 0.5, 0, capAt + capTop * 0.8], detailColor),
        ];
      } else if (FLIP_CAP.test(capText)) {
        capParts = [
          { id: 'cap', name: '翻盖', shape: 'cylinder', radius: capR, height: capTop, at: [0, 0, capAt], color: capColor },
          { id: 'spout', name: '吸嘴', shape: 'cylinder', radius: capR * 0.38, height: capTop * 0.55, at: [0, 0, capAt + capTop], color: detailColor },
        ];
      } else {
        capParts = [{ id: 'cap', name: isJar ? '密封盖' : '瓶盖', shape: 'cylinder', radius: capR, height: capTop, at: [0, 0, capAt], color: capColor }];
      }
    }
    const openMouth = withoutCap
      ? [{ id: 'inner', name: '瓶口', shape: 'cylinder', radius: Math.max(3, neckR - 2), height: 2, at: [0, 0, H - 2], color: 'dark' }]
      : [];
    const labelParts = labelColor && !squared
      ? [{ id: 'label', name: '瓶身标签', shape: 'cylinder', radius: r + 0.4, height: Math.max(10, bodyH * 0.32), at: [0, 0, bodyH * 0.36], color: labelColor }]
      : [];
    const liquidParts = liquidColor && !squared && bodyColor === 'clear'
      ? [{ id: 'liquid', name: '瓶内饮料', shape: 'cylinder', radius: Math.max(3, r - 1.2), height: Math.max(10, bodyH * 0.7), at: [0, 0, 1], color: liquidColor }]
      : [];
    const shoulderH = squared || isJar ? 0 : Math.min(48, bodyH * 0.26);
    const bands = 8;
    const bandH = shoulderH / bands;
    const bodyParts = squared
      ? [boxPart('body', '瓶身', [L, W, bodyH], [0, 0, 0], bodyColor)]
      : shoulderH
        ? [
          { id: 'body', name: '瓶身', shape: 'cylinder', radius: r, height: bodyH - shoulderH, at: [0, 0, 0], color: bodyColor },
          ...Array.from({ length: bands }, (_, index) => {
            const t = (index + 0.5) / bands;
            const ease = t * t * (3 - 2 * t);
            return {
              id: `shoulder-${index + 1}`,
              name: '瓶肩',
              shape: 'cylinder',
              radius: Math.max(neckR, r + (neckR - r) * ease),
              height: bandH,
              at: [0, 0, bodyH - shoulderH + bandH * index],
              color: bodyColor,
            };
          }),
        ]
        : [{ id: 'body', name: '瓶身', shape: 'cylinder', radius: r, height: bodyH, at: [0, 0, 0], color: bodyColor }];
    parts = [
      ...bodyParts,
      ...liquidParts,
      ...labelParts,
      { id: 'neck', name: isJar ? '罐口' : '瓶颈', shape: 'cylinder', radius: neckR, height: withoutCap && !isJar ? neckH + capH : neckH, at: [0, 0, bodyH], color: 'white' },
      ...capParts,
      ...openMouth,
    ];
  } else if (facts.type === 'can') {
    const r = Math.max(8, Math.min(L, W) / 2);
    const lidText = attrValue(facts, /盖|口|拉环/);
    const opened = OPENED.test(lidText);
    const lidH = Math.max(4, H * 0.06);
    parts = [
      { id: 'body', name: '罐身', shape: 'cylinder', radius: r, height: H - (opened ? 2 : lidH), at: [0, 0, 0], color: 'accent' },
      ...(opened
        ? [{ id: 'inner', name: '罐口', shape: 'cylinder', radius: Math.max(3, r - 3), height: 2, at: [0, 0, H - 2], color: 'dark' }]
        : [{ id: 'lid', name: '罐盖', shape: 'cylinder', radius: r * 0.94, height: lidH, at: [0, 0, H - lidH], color: 'inner' }]),
    ];
  } else if (facts.type === 'tube') {
    const r = Math.max(8, Math.min(L, W) / 2);
    const innerR = attrNumber(facts, /内径|口径/);
    const capText = attrValue(facts, /盖|封口/);
    const capped = SEALED.test(capText) && !NO_CAP.test(capText);
    const capH = Math.max(4, H * 0.05);
    parts = squared
      ? [
        ...openBox(L, W, H, { wall, color: 'kraft', floor: 'inner' }),
        { id: 'inner', name: '筒口', shape: 'box', size: [Math.max(4, L - wall * 2), Math.max(4, W - wall * 2), 2], at: [0, 0, H - 2], color: 'dark' },
      ]
      : [
        { id: 'tube', name: '筒身', shape: 'cylinder', radius: r, height: H - (capped ? capH : 0), at: [0, 0, 0], color: 'kraft' },
        ...(capped
          ? [{ id: 'cap', name: '筒盖', shape: 'cylinder', radius: r + 1, height: capH, at: [0, 0, H - capH], color: 'soft' }]
          : [{ id: 'inner', name: '筒口', shape: 'cylinder', radius: Math.max(3, Math.min(r - 1, innerR ? innerR / 2 : r - Math.max(2, wall))), height: 2, at: [0, 0, H - 2], color: 'dark' }]),
      ];
  } else if (facts.type === 'wood') {
    parts = [boxPart('board', '板料', [L, W, H], [0, 0, 0], 'board')];
  } else if (facts.type === 'bag') {
    parts = openBox(L, W, H, { wall: 2, color: 'soft', floor: 'board' });
  } else {
    parts = openBox(L, W, H, {
      wall,
      color: facts.type === 'carton' ? 'kraft' : 'soft',
      floor: facts.type === 'carton' ? 'inner' : 'board',
    });
  }
  return {
    title: `${facts.label} · 近似模型`,
    summary: `按 ${L} × ${W} × ${H} mm 重建的近似体块，用于核对方向、比例和开口。`,
    parts,
  };
}