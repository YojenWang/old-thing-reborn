import { deriveGeometry, fmt } from './model.js';

function partAttrs(id, selected) {
  return `data-part="${id}" tabindex="0" role="button" aria-label="选择${id.startsWith('divider') ? '分隔片' : id.startsWith('cell') ? '格子' : id === 'dividers' ? '分隔片组' : '盒身'}"${selected ? ' class="part is-selected"' : ' class="part"'}`;
}

function dimTop(x1, x2, y, label) {
  return `<g class="dim">
    <path d="M${x1} ${y}H${x2}" />
    <path d="M${x1} ${y - 4}v8M${x2} ${y - 4}v8" />
    <text x="${(x1 + x2) / 2}" y="${y - 7}" text-anchor="middle">${label}</text>
  </g>`;
}

function dimLeft(y1, y2, x, label) {
  const my = (y1 + y2) / 2;
  return `<g class="dim">
    <path d="M${x} ${y1}V${y2}" />
    <path d="M${x - 4} ${y1}h8M${x - 4} ${y2}h8" />
    <text x="${x - 7}" y="${my}" text-anchor="middle" transform="rotate(-90 ${x - 7} ${my})">${label}</text>
  </g>`;
}

export function renderDesignSvg(project, { selection = null } = {}) {
  const g = deriveGeometry(project);
  const sel = selection || { type: 'divider', index: 1 };
  const isSel = (type, index) => sel.type === type && (index === undefined || sel.index === index);

  const area = { x: 34, y: 62, w: 430, h: 300 };
  const scale = Math.min(
    (area.w - 96) / (g.L + g.t * 2),
    (area.h - 82) / (g.W + g.t * 2),
  );
  const outerW = (g.L + g.t * 2) * scale;
  const outerH = (g.W + g.t * 2) * scale;
  const outerX = area.x + (area.w - outerW) / 2;
  const outerY = area.y + (area.h - outerH) / 2 + 4;
  const tPx = Math.max(2, g.t * scale);
  const innerX = outerX + tPx;
  const innerY = outerY + tPx;
  const innerW = g.L * scale;
  const innerH = g.W * scale;
  const divW = Math.max(3, tPx);
  const slotPx = Math.max(2, g.slotWidth * scale);
  const slotDepthPx = Math.max(4, g.slotDepth * scale);

  const cartonSelected = isSel('carton');
  const cells = g.cellLengths.map((length, i) => {
    const x = innerX + g.cellStarts[i] * scale;
    const w = length * scale;
    const selected = isSel('cell', i + 1);
    return `<g ${partAttrs(`cell-${i + 1}`, selected)}>
      <rect class="cell-hit" x="${x}" y="${innerY}" width="${w}" height="${innerH}"/>
      ${selected ? `<rect class="cell-selected" x="${x + 1}" y="${innerY + 1}" width="${Math.max(2, w - 2)}" height="${innerH - 2}"/>` : ''}
      ${w > 26 ? `<text class="cell-num" x="${x + w / 2}" y="${innerY + innerH / 2 - 3}" text-anchor="middle">${i + 1}</text>
        <text class="cell-mm" x="${x + w / 2}" y="${innerY + innerH / 2 + 11}" text-anchor="middle">${fmt(length)}</text>` : `<text class="cell-num" x="${x + w / 2}" y="${innerY + innerH / 2 + 4}" text-anchor="middle">${i + 1}</text>`}
      <title>第 ${i + 1} 格 · 净长 ${fmt(length)} mm</title>
    </g>`;
  }).join('');

  const dividers = g.dividers.map((divider) => {
    const x = innerX + divider.start * scale;
    const selected = isSel('divider', divider.index);
    const hitW = Math.max(divW + 10, 14);
    return `<g ${partAttrs(`divider-${divider.index}`, selected)}>
      <rect class="divider-hit" x="${x + divW / 2 - hitW / 2}" y="${innerY - 2}" width="${hitW}" height="${innerH + 4}"/>
      <rect class="divider-face" x="${x}" y="${innerY}" width="${divW}" height="${innerH}" rx="0.8"/>
      <path class="divider-edge" d="M${x + 0.5} ${innerY + 1}V${innerY + innerH - 1}"/>
      ${selected ? `<rect class="sel-ring" x="${x - 3}" y="${innerY - 3}" width="${divW + 6}" height="${innerH + 6}" rx="3"/>` : ''}
      <title>分隔片 ${divider.index} · 中心距左端 ${fmt(divider.center)} mm</title>
    </g>`;
  }).join('');

  const slots = g.dividers.map((divider) => {
    const cx = innerX + divider.center * scale;
    return `<g class="slots" aria-hidden="true">
      <rect x="${cx - slotPx / 2}" y="${innerY - Math.min(6, tPx + 2)}" width="${slotPx}" height="${Math.min(6, tPx + 2)}" rx="1"/>
      <rect x="${cx - slotPx / 2}" y="${innerY + innerH}" width="${slotPx}" height="${Math.min(6, tPx + 2)}" rx="1"/>
    </g>`;
  }).join('');

  const pieceScale = Math.min(150 / Math.max(1, g.pieceLength), 66 / Math.max(1, g.pieceHeight));
  const pieceW = Math.max(30, g.pieceLength * pieceScale);
  const pieceH = Math.max(24, g.pieceHeight * pieceScale);
  const pieceX = 566;
  const pieceY = 292;
  const wallH = 94;
  const wallScale = wallH / Math.max(1, g.H);
  const wallSlot = Math.max(6, g.slotDepth * wallScale);

  const lidStatus = g.extraNeeded === 0
    ? `<tspan class="ok-text">盒盖够裁 ${g.d} 片</tspan>`
    : `<tspan class="warn-text">还缺 ${g.extraNeeded} 片</tspan>`;

  return `<svg class="design-svg" viewBox="0 0 760 430" role="img" aria-label="纸盒分隔收纳设计预览：俯视图和分隔片尺寸">
    <defs>
      <pattern id="boardHatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <path d="M0 3.5h7" stroke="#b8915f" stroke-width="1" opacity=".30"/>
      </pattern>
      <filter id="softShadow" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="3" stdDeviation="5" flood-color="#5a4530" flood-opacity=".16"/>
      </filter>
    </defs>

    <g class="view-label">
      <text x="34" y="40">俯视图 · 从盒口看</text>
      <text class="view-sub" x="34" y="55">点空格子或分隔片，再改参数</text>
    </g>

    <g ${partAttrs('carton', cartonSelected)}>
      <rect class="carton-shadow" x="${outerX + 3}" y="${outerY + 5}" width="${outerW}" height="${outerH}" rx="3"/>
      <rect class="carton-board" x="${outerX}" y="${outerY}" width="${outerW}" height="${outerH}" rx="3"/>
      <rect class="carton-hatch" x="${outerX}" y="${outerY}" width="${outerW}" height="${outerH}" rx="3"/>
      <rect class="carton-inner" x="${innerX}" y="${innerY}" width="${innerW}" height="${innerH}"/>
      <rect class="carton-hit" x="${outerX}" y="${outerY}" width="${outerW}" height="${outerH}" rx="3"/>
      ${cartonSelected ? `<rect class="sel-ring" x="${outerX - 3}" y="${outerY - 3}" width="${outerW + 6}" height="${outerH + 6}" rx="5"/>` : ''}
      <text class="carton-label" x="${outerX + outerW / 2}" y="${outerY + outerH + Math.min(20, tPx + 15)}" text-anchor="middle">壁厚 ${fmt(g.t)} mm</text>
      <title>盒身 · 内尺寸 ${fmt(g.L)} × ${fmt(g.W)} × ${fmt(g.H)} mm</title>
    </g>

    <g class="slot-group">${slots}</g>
    ${cells}
    ${dividers}

    ${dimTop(innerX, innerX + innerW, outerY - 18, `内长 ${fmt(g.L)} mm`)}
    ${dimLeft(innerY, innerY + innerH, outerX - 18, `内宽 ${fmt(g.W)} mm`)}
    <g class="legend-inline">
      <circle cx="${innerX + 6}" cy="${outerY - 38}" r="3"/>
      <text x="${innerX + 14}" y="${outerY - 35}">${g.cells} 格 · ${g.d} 片分隔</text>
    </g>

    <g class="side-panel">
      <rect class="side-bg" x="496" y="30" width="240" height="370" rx="16"/>
      <text class="side-title" x="516" y="58">分隔片与插槽</text>

      <text class="side-mini" x="516" y="84">侧壁插槽</text>
      <g class="wall-detail">
        <rect class="wall-face" x="548" y="102" width="18" height="${wallH}" rx="2"/>
        <rect class="wall-slot" x="548" y="102" width="18" height="${wallSlot}" rx="2"/>
        <path class="dim-line" d="M584 102v${wallSlot}"/>
        <path class="dim-tick" d="M580 102h8M580 ${102 + wallSlot}h8"/>
        <text class="dim-text" x="592" y="${102 + wallSlot / 2 + 4}">槽深 ${fmt(g.slotDepth)}</text>
        <text class="tiny-note" x="584" y="220">槽宽 ${fmt(g.slotWidth)} mm</text>
      </g>
      <text class="tiny-note" x="516" y="238">长边内侧各 ${g.d} 个，左右成对。</text>

      <line class="side-rule" x1="516" y1="254" x2="716" y2="254"/>

      <g ${partAttrs('dividers', isSel('dividers'))}>
        ${g.d > 1 ? `<rect class="piece-stack" x="${pieceX + 5}" y="${pieceY - 4}" width="${pieceW}" height="${pieceH}" rx="2"/>` : ''}
        <rect class="piece-face" x="${pieceX}" y="${pieceY}" width="${pieceW}" height="${pieceH}" rx="2"/>
        <rect class="piece-hit" x="${pieceX}" y="${pieceY - 16}" width="${Math.max(pieceW, 110)}" height="${pieceH + 28}"/>
        ${isSel('dividers') ? `<rect class="sel-ring" x="${pieceX - 3}" y="${pieceY - 3}" width="${pieceW + 6}" height="${pieceH + 6}" rx="4"/>` : ''}
      </g>
      <text class="side-mini" x="516" y="276">单片分隔片 × ${g.d}</text>
      <text class="piece-dim" x="${pieceX + pieceW / 2}" y="${pieceY + pieceH + 17}" text-anchor="middle">${fmt(g.pieceLength)} mm</text>
      <text class="piece-dim" x="${pieceX - 8}" y="${pieceY + pieceH / 2}" text-anchor="middle" transform="rotate(-90 ${pieceX - 8} ${pieceY + pieceH / 2})">${fmt(g.pieceHeight)} mm</text>
      <text class="tiny-note" x="516" y="386">${lidStatus} · 每片约 ${fmt(g.pieceLength)} × ${fmt(g.pieceHeight)} mm</text>
    </g>
  </svg>`;
}