import { createBindings } from '../live-dom.js';
import { bindScene } from '../live-scene.js';
import { requestStatus } from '../request-status.js';
import {
  icon, siteHeader, siteFooter, flowRail, esc, mm, toast,
  confirmDialog,
} from '../ui.js';
import {
  createPhotoProject, createTextProject, setMaterial, setMaterialType,
  setMaterialNote, setCartonCondition, confirmMaterial, getStatus, fmt,
  setMaterialLabel, setMaterialCondition, setMaterialSize, confirmMaterialModel,
  setMaterialAttrs, getChecks, MATERIAL_TYPES, cleanAttrs,
} from '../model.js';
import { readPhotoFile, readImageUrl } from '../image.js';
import {
  analyzePhoto, checkService, parseMaterialText, refineMaterialModel,
} from '../api.js';
import { GOALS } from '../ideas-data.js';
import {
  materialFacts, materialPreview, MATERIAL_SIZE_RANGES,
} from '../material-model.js';
import { renderConcept3D } from '../concept-3d.js';

const CONDITION_LABELS = {
  good: '完好',
  slight: '轻微变形',
  severe: '严重受损',
  unknown: '还没检查',
};

const TYPE_OPTIONS = [
  ['carton', '纸盒 / 纸箱'],
  ['bottle', '塑料瓶 / 饮料瓶'],
  ['can', '易拉罐 / 金属罐'],
  ['jar', '玻璃罐 / 广口罐'],
  ['tube', '纸筒 / 管 / 纸芯'],
  ['bag', '布袋 / 塑料袋'],
  ['wood', '木块 / 木板'],
  ['other', '其他材料'],
];

function sampleArt() {
  return `<svg viewBox="0 0 120 96" aria-hidden="true" class="sample-carton-art">
    <ellipse cx="42" cy="90" rx="26" ry="5" fill="#3d3327" opacity=".10"/>
    <rect x="29" y="30" width="26" height="58" rx="8" fill="#b8cfd4"/>
    <rect x="29" y="46" width="26" height="16" fill="#f7f1e4"/>
    <path d="M34 50h16M34 56h10" stroke="#c8ad86" stroke-width="2" stroke-linecap="round"/>
    <path d="M35 30c0-5 2-7 2-10h10c0 3 2 5 2 10Z" fill="#dfe9ea"/>
    <rect x="36" y="12" width="12" height="7" rx="3" fill="#4f715d"/>
    <path d="M24 66h36" stroke="#9d4f36" stroke-width="2" stroke-dasharray="4 4"/>
    <path d="M66 70c5-3 9-3 13 0" stroke="#8d7b61" stroke-width="2" fill="none"/>
    <path d="M76 66l6 4-6 4" stroke="#8d7b61" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M84 62h24v26H84Z" fill="#c9a675"/>
    <path d="M96 62c0-9-5-13-11-15 8-2 11 2 11 7 0-5 3-9 11-7-6 2-11 6-11 15Z" fill="#4f715d"/>
  </svg>`;
}

function cartonArt() {
  return `<svg viewBox="0 0 120 96" aria-hidden="true" class="sample-carton-art">
    <ellipse cx="60" cy="88" rx="34" ry="5" fill="#3d3327" opacity=".10"/>
    <path d="M30 40h60v44H30Z" fill="#c9a675"/>
    <path d="M30 40h60v8H30Z" fill="#b78f60"/>
    <path d="M30 40 22 26h20l6 14Z" fill="#d8b98c"/>
    <path d="M90 40l8-14H78l-6 14Z" fill="#d8b98c"/>
    <path d="M52 48v36M68 48v36" stroke="#a9825a" stroke-width="2" stroke-dasharray="4 4"/>
    <path d="M44 62h10M70 62h10" stroke="#8d7b61" stroke-width="2" stroke-linecap="round"/>
  </svg>`;
}

function modelGuideArt() {
  return `<svg class="model-guide-art" viewBox="0 0 220 130" role="img" aria-label="近似 3D 模型预览示意">
    <defs>
      <linearGradient id="guideBottle" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#8ba9ae"/><stop offset=".42" stop-color="#e8f1ee"/><stop offset="1" stop-color="#91afb4"/>
      </linearGradient>
      <linearGradient id="guideBase" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#fbfdfb"/><stop offset="1" stop-color="#dce7e0"/>
      </linearGradient>
    </defs>
    <ellipse cx="110" cy="113" rx="65" ry="11" fill="#2f5d4a" opacity=".10"/>
    <ellipse cx="110" cy="108" rx="56" ry="11" fill="none" stroke="#2f5d4a" stroke-width="1.2" stroke-dasharray="5 6" opacity=".35"/>
    <path d="M61 106v5c0 6 22 11 49 11s49-5 49-11v-5" fill="#cbd9d0"/>
    <ellipse cx="110" cy="106" rx="49" ry="11" fill="url(#guideBase)"/>
    <path d="M94 35q0-7 7-9 3-7 3-12h12q0 5 3 12 7 2 7 9v57q0 9-8 10h-16q-8-1-8-10Z" fill="url(#guideBottle)"/>
    <rect x="99" y="9" width="22" height="10" rx="3" fill="#4f715d"/>
    <path d="M101 48v43" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".4"/>
    <rect x="94" y="59" width="32" height="19" rx="1" fill="#f8f2e6" opacity=".9"/>
    <path d="M100 65h20M100 71h12" stroke="#c8ad86" stroke-width="2" stroke-linecap="round"/>
    <path d="M76 58V38M144 58V38" stroke="#a9804f" stroke-width="1"/>
    <path d="M72 40h8M140 40h8M72 56h8M140 56h8" stroke="#a9804f" stroke-width="1"/>
    <circle cx="110" cy="76" r="6" fill="none" stroke="#2f5d4a" stroke-width="1.2" opacity=".35"/>
    <circle cx="110" cy="76" r="2.5" fill="#2f5d4a"/>
  </svg>`;
}

function serviceLine(id = 'ai-service') {
  return `<p class="ai-service" id="${id}" data-tone="pending">
    <span class="ai-dot"></span><span>正在检查在线 AI 服务…</span>
  </p>`;
}

function confidenceLabel(value) {
  if (value >= 0.7) return '模型把握较高';
  if (value >= 0.4) return '模型把握一般';
  return '模型把握较低';
}

function aiHead(ai, ctx) {
  if (ai && !ai.error) {
    return `<div class="ai-note">
      <div class="ai-note-head">
        <span class="ai-badge">${icon('eye', 15)} AI 识别 · 类别与近似尺寸</span>
        <span class="ai-confidence">${esc(confidenceLabel(ai.confidence))}</span>
      </div>
      <p>${esc(ai.note || '已完成识别。')}</p>
      ${ai.evidence?.length ? `<div class="chip-row">${ai.evidence.map((item) => `<span class="chip">${esc(item)}</span>`).join('')}</div>` : ''}
    </div>`;
  }
  return `<div class="ai-note ai-note-muted">
    <div class="ai-note-head"><span class="ai-badge">${icon('info', 15)} ${ctx.state.analysis?.status === 'error' ? '识别未完成' : '可以先手动核对'}</span></div>
    <p>${esc(ctx.state.analysis?.message || '可以直接改下面的名称和尺寸，近似模型会马上跟着变。')}</p>
  </div>`;
}

function aiAsk(ai) {
  return ai?.questions?.length
    ? `<ul class="ai-questions">${ai.questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>`
    : '';
}

function sizeField(facts, axis, label) {
  const range = MATERIAL_SIZE_RANGES[facts.type][axis] || [20, 800];
  return `<label class="field model-size-field">
    <span class="field-label">${label} <em>mm</em></span>
    <input type="number" inputmode="numeric" min="${range[0]}" max="${range[1]}" step="1" value="${esc(facts.size[axis])}" data-model-size="${axis}">
  </label>`;
}

function modelStage(project, ctx) {
  const facts = materialFacts(project);
  const ai = project.source?.ai;
  const refine = ctx.state.materialRefine;
  const confirmed = Boolean(project.modelConfirmed);
  const sourceText = ai?.sizeSource === 'stated' || ai?.category
    ? '尺寸来自你的描述或识别估计，请按实物微调'
    : '尺寸是近似值，请按实物微调';
  return `<div class="material-model">
    <div class="model-preview">
      <div class="model-canvas-wrap">
        <canvas data-material-canvas aria-label="${esc(facts.label)} 的近似 3D 模型"></canvas>
        <button class="model-fs" type="button" data-fs-toggle aria-pressed="false" aria-label="全屏查看 3D" title="全屏查看 3D">${icon('expand', 15)}</button>
        <span class="model-badge">${icon('layers', 14)} 近似 3D 重建</span>
      </div>
      <div class="model-caption">
        <strong>${esc(facts.label)}</strong>
        <span>${esc(facts.size.L)} × ${esc(facts.size.W)} × ${esc(facts.size.H)} mm · 拖动旋转，滚轮缩放</span>
        <small>${esc(sourceText)}</small>
      </div>
    </div>
    <div class="model-controls">
      <div class="model-controls-head">
        <span class="panel-kicker">先核对模型</span>
        <h3>不像实物就改这里。</h3>
        <p>尺寸会实时更新；瓶口、瓶盖等结构规格需要点击下方按钮重建。确认后才进入创意。</p>
      </div>
      <div class="field-grid">
        <label class="field">
          <span class="field-label">材料名称</span>
          <input type="text" maxlength="16" value="${esc(facts.label)}" data-model-field="label" placeholder="例如：旧木抽屉">
        </label>
        <label class="field">
          <span class="field-label">材料类别</span>
          <select data-field="category">
            ${TYPE_OPTIONS.map(([value, label]) => `<option value="${value}"${facts.type === value ? ' selected' : ''}>${label}</option>`).join('')}
          </select>
        </label>
        <label class="field">
          <span class="field-label">材料状态</span>
          <select data-field="condition">
            ${Object.entries(CONDITION_LABELS).map(([value, label]) => `<option value="${value}"${facts.condition === value ? ' selected' : ''}>${label}</option>`).join('')}
          </select>
        </label>
      </div>
      <div class="model-size-grid">
        ${sizeField(facts, 'L', '长')}
        ${sizeField(facts, 'W', '宽')}
        ${sizeField(facts, 'H', '高')}
      </div>
      <div class="model-attrs">
        <div class="ws-subhead"><span>结构规格</span><span>AI 重建</span></div>
        ${facts.attrs.length
          ? `<div class="model-attr-grid">${facts.attrs.map((attr, index) => `<label class="field model-attr-field">
              <span class="field-label">${esc(attr.k)}</span>
              <input type="text" maxlength="24" value="${esc(attr.v)}" data-model-attr="${index}" data-attr-key="${esc(attr.k)}">
            </label>`).join('')}</div>`
          : `<div class="model-attr-empty"><span>暂无结构规格；重建时 AI 会按材料补充。</span></div>`}
      </div>
      <div class="model-rebuild">
        <button class="btn btn-small btn-outline" type="button" data-action="refine-model" aria-busy="${refine?.status === 'working' ? 'true' : 'false'}"${refine?.status === 'working' ? ' disabled' : ''}>
          ${refine?.status === 'working' ? '正在重建…' : `${icon('refresh', 15)} ${project.material?.[facts.type]?.preview?.parts?.length ? '重新生成 3D' : '按规格重建 3D'}`}
        </button>
        <span>${refine?.status === 'stale' ? '结构规格已修改，点击重建更新 3D。' : '长宽高实时更新；瓶口、瓶盖等结构规格由 AI 重建。'}</span>
      </div>
      ${refine?.status === 'working' ? requestStatus({title:'正在按规格重建结构',detail:'保留当前模型，返回后检查新结构。',startedAt:refine.startedAt}) : ''}
      ${refine?.status === 'error' ? `<p class="inline-error" role="alert">${icon('alert', 15)} ${esc(refine.message)}</p>` : ''}
      ${refine?.status === 'done' ? `<p class="model-rebuild-note">${icon('check', 15)} ${esc(refine.explanation)} ${refine.model ? `<span>· ${esc(refine.model)}</span>` : ''}</p>` : ''}
      <label class="field">
        <span class="field-label">材料备注 <em>可选</em></span>
        <textarea data-model-field="note" rows="2" maxlength="160" placeholder="例如：盒盖完整，左下角有一点压痕">${esc(facts.note)}</textarea>
      </label>
      <div class="model-confirm">
        <button class="btn ${confirmed ? 'btn-soft' : 'btn-primary'}" type="button" data-action="confirm-model">
          ${confirmed ? `${icon('check', 16)} 模型已确认 · 去看创意` : `确认模型，去看创意 ${icon('arrow', 16)}`}
        </button>
        ${!confirmed ? '<span class="field-help">微调完成后确认，才会生成创意。</span>' : '<span class="field-help">之后的灵感会以这份模型为基础。</span>'}
      </div>
    </div>
  </div>`;
}

function photoResultPanel(project, ctx) {
  const ai = project.source?.ai;
  return `<div class="photo-result">
    <div class="photo-frame">
      ${project.source?.photo
        ? `<img src="${esc(project.source.photo)}" alt="你上传的旧物照片">`
        : '<div class="photo-missing">照片未保存</div>'}
      <button class="btn btn-small photo-replace" type="button" data-action="replace">${icon('camera', 16)} 换一张</button>
    </div>
    <div class="photo-fields">
      ${aiHead(ai, ctx)}
      ${aiAsk(ai)}
      ${project.source?.photo ? `<button class="btn btn-small btn-quiet" type="button" data-action="redetect">${icon('refresh', 15)} ${ctx.state.analysis?.status === 'error' ? '用这张照片重试识别' : '重新识别这张照片'}</button>` : ''}
      ${modelStage(project, ctx)}
    </div>
  </div>`;
}

function uploadZone(ctx) {
  const error = ctx.state.analysis?.status === 'error' ? ctx.state.analysis.message : '';
  return `<div class="upload-wrap">
    <div class="upload-entry">
      <label class="dropzone" for="photo-input" data-dropzone>
        <span class="dropzone-icon">${icon('camera', 32)}</span>
        <strong>上传一张旧物照片</strong>
        <span>拍照或从相册选择，支持 JPG / PNG / WebP</span>
        <span class="dropzone-action">选择照片</span>
        <input class="visually-hidden" id="photo-input" type="file" accept="image/*" data-photo-input>
      </label>
      <aside class="upload-guide" aria-label="上传后的流程">
        <span class="tag tag-green">上传后先得到</span>
        <strong>一个可核对的近似 3D</strong>
        ${modelGuideArt()}
        <ol>
          <li><b>1</b> 核对类别与尺寸</li>
          <li><b>2</b> 微调或重建结构</li>
          <li><b>3</b> 确认后进入创意</li>
        </ol>
      </aside>
    </div>
    ${error ? `<p class="inline-error" role="alert">${icon('alert', 16)} ${esc(error)}</p>` : ''}
    ${serviceLine()}
    <div class="privacy-line">${icon('info', 15)} 照片先保存在这台设备，识别由服务端完成；密钥不会进入页面，结果也可以手动修改。</div>
    <div class="upload-foot">
      <span>不想拍照？</span>
      <button class="text-link" type="button" data-action="sample-text">用文字描述 ${icon('arrow', 14)}</button>
      <button class="text-link" type="button" data-action="use-sample">看饮料瓶演示</button>
    </div>
  </div>`;
}

function analyzingBlock(ctx) {
  const photo = ctx.state.analysis?.phase === 'prepare' ? null : ctx.store.project?.source?.photo;
  return `<div class="upload-wrap">
    <div class="dropzone is-working" aria-live="polite">
      ${photo ? `<img class="analyzing-photo" src="${esc(photo)}" alt="正在识别的照片">` : ''}
      <span class="dropzone-icon spinner">${icon('eye', 30)}</span>
      ${requestStatus({title: ctx.state.analysis?.phase === 'prepare' ? '正在准备照片' : '正在识别材料', detail: ctx.state.analysis?.phase === 'prepare' ? '整理图片大小，随后发送识别。' : '等待视觉模型返回类别、状态与近似尺寸，之后由你核对。', startedAt:ctx.state.analysis?.startedAt})}
    </div>
    <div class="privacy-line">${icon('info', 15)} 如果识别服务不可用，照片会留在本机，你可以直接手动填写。</div>
  </div>`;
}

function textForm(ctx) {
  const examples = [
    '喝完的 500 毫升饮料瓶，瓶身完整，还有盖',
    '空可乐易拉罐，直径约 6.6 厘米，高 12 厘米，拉环完整',
    '玻璃酱菜罐，口径约 8 厘米，高 12 厘米，盖子密封',
    '帆布手提袋，高约 35 厘米，底部是方的',
  ];
  return `<div class="text-model-entry">
    ${ctx.state.analysis?.status === 'error' ? `<div class="request-error" role="alert"><strong>这次没有完成材料整理</strong><p>${esc(ctx.state.analysis.message)}</p><span>描述已保留，可以修改后再次点击“让 AI 整理并建模”。</span></div>` : ''}
    <div class="text-intro">
      <span class="tag tag-green">${icon('chat', 14)} 文字建模</span>
      <h2>没有照片？把材料说清楚也行。</h2>
      <p>AI 会先整理材料名称、类别和近似尺寸，生成可旋转的 3D 体块；不准的地方随后微调，确认后才进入创意。</p>
    </div>
    <label class="field">
      <span class="field-label">材料描述 <em>建议带上尺寸</em></span>
      <textarea data-text-brief rows="4" maxlength="400" placeholder="例如：喝完的 500 毫升饮料瓶，瓶身直径约 6.6 厘米，含盖高 22 厘米，盖子还在。">${esc(ctx.state.textBrief || '')}</textarea>
    </label>
    <div class="text-examples" aria-label="描述示例">
      ${examples.map((text) => `<button class="chip chip-button" type="button" data-text-example="${esc(text)}">${esc(text)}</button>`).join('')}
    </div>
    <div class="inline-actions">
      <button class="btn btn-primary" type="button" data-action="parse-text">让 AI 整理并建模 ${icon('arrow', 16)}</button>
      <button class="btn btn-quiet" type="button" data-action="use-sample">用照片演示识别</button>
    </div>
    <p class="privacy-line">${icon('info', 15)} 文字由服务端整理；尺寸是近似值，确认前请按实物核对。</p>
    ${serviceLine('material-service')}
  </div>`;
}

function textResultPanel(project, ctx) {
  const ai = project.source?.ai;
  return `<div class="text-result">
    <div class="ai-note">
      <div class="ai-note-head">
        <span class="ai-badge">${icon('chat', 15)} AI 材料整理 · 近似尺寸</span>
        <span class="ai-confidence">${esc(ctx.state.analysis?.status === 'error' ? '需要手动核对' : '已生成近似模型')}</span>
      </div>
      <p>${esc(ai?.note || project.source?.brief || '已按你的描述建立近似模型。')}</p>
      ${ai?.evidence?.length ? `<div class="chip-row">${ai.evidence.map((item) => `<span class="chip">${esc(item)}</span>`).join('')}</div>` : ''}
    </div>
    ${aiAsk(ai)}
    ${modelStage(project, ctx)}
    <button class="btn btn-small btn-quiet" type="button" data-action="retext">${icon('chat', 15)} 重新描述材料</button>
  </div>`;
}

function analyzingTextBlock(ctx) {
  return `<div class="upload-wrap">
    <div class="dropzone is-working" aria-live="polite">
      <span class="dropzone-icon spinner">${icon('chat', 30)}</span>
      ${requestStatus({title:'正在整理材料并建模', detail:'根据你的描述提取名称、类别和近似尺寸，返回后可以继续微调。', startedAt:ctx.state.analysis?.startedAt})}
    </div>
    <div class="request-context"><span>这次的材料描述</span><p>${esc(ctx.state.textBrief || '')}</p></div>
  </div>`;
}
function sampleBlock(project, ctx) {
  const g = project.material.carton.present ? getStatus(project).geometry : null;
  const tape = project.material.tape?.present;
  const extra = project.material.extraBoard?.present;
  const carton = project.material.carton;
  return `<div class="sample-block">
    <div class="sample-head">
      <div class="sample-art">${cartonArt()}</div>
      <div>
        <span class="tag tag-green">示例材料包</span>
        <h2>一只开口纸盒</h2>
        <p>内 ${g ? `${mm(g.L)} × ${mm(g.W)} × ${mm(g.H)}` : '220 × 150 × 90 mm'}，纸板厚约 ${g ? fmt(g.t) : 3} mm。盒盖完整，可以裁成两片分隔。</p>
        <p class="muted">这是为了让你马上体验流程的示例，不是从你身边拍来的材料。</p>
      </div>
    </div>
    <div class="inventory">
      <div class="material-row">
        <span class="material-icon">${icon('box', 20)}</span>
        <div class="material-main"><strong>旧纸盒</strong><span>盒身 + 盒盖分隔片</span></div>
        <span class="material-spec">${g ? `${mm(g.L)} × ${mm(g.W)} × ${mm(g.H)}` : '220 × 150 × 90'}</span>
        <span class="tag">必用</span>
      </div>
      <div class="material-row is-muted">
        <span class="material-icon">${icon('box', 20)}</span>
        <div class="material-main"><strong>空塑料瓶</strong><span>500 ml，瓶身完整</span></div>
        <span class="material-spec">探索用</span>
        <button class="text-link" type="button" data-action="explore-bottle">看瓶子灵感</button>
      </div>
      <div class="material-row is-muted">
        <span class="material-icon">${icon('box', 20)}</span>
        <div class="material-main"><strong>纸筒</strong><span>直径约 45 mm</span></div>
        <span class="material-spec">探索用</span>
        <button class="text-link" type="button" data-action="explore-tube">看纸筒灵感</button>
      </div>
      <label class="material-row is-toggle">
        <span class="material-icon">${icon('tape', 20)}</span>
        <div class="material-main"><strong>美纹纸胶带</strong><span>可选；加入后制作步骤会自动 +1</span></div>
        <input type="checkbox" data-toggle="tape"${tape ? ' checked' : ''}>
        <span class="switch" aria-hidden="true"></span>
      </label>
      <label class="material-row is-toggle">
        <span class="material-icon">${icon('layers', 20)}</span>
        <div class="material-main"><strong>备用纸板</strong><span>格子多时补足分隔片</span></div>
        <input type="checkbox" data-toggle="extraBoard"${extra ? ' checked' : ''}>
        <span class="switch" aria-hidden="true"></span>
      </label>
    </div>
    <div class="sample-actions">
      <button class="btn btn-primary" type="button" data-action="sample-ideas">用这个示例，去选用途 ${icon('arrow', 17)}</button>
      <button class="btn btn-quiet" type="button" data-action="sample-workshop">直接打开工作台</button>
      <button class="btn btn-quiet" type="button" data-action="sample-photo">换成我的照片</button>
    </div>
    ${carton.condition === 'severe' ? `<p class="inline-error">${icon('alert', 16)} 示例纸盒不会严重受损。如果你手里的盒子已经软塌，请换一只。</p>` : ''}
  </div>`;
}

function goalPanel(ctx) {
  const project = ctx.store.project;
  const modelReady = Boolean(project?.modelConfirmed);
  return `<aside class="goal-panel">
    <div class="goal-head">
      <p class="eyebrow">模型之后</p>
      <h2>先做模型，再选方向。</h2>
      <p>用途选择只影响候选排序；确认材料模型后，下一步会自动解锁。</p>
    </div>
    <div class="goal-chips" role="group" aria-label="改造目标">
      ${GOALS.map((goal) => `<button type="button" class="goal-chip${ctx.state.goal === goal.id ? ' is-active' : ''}" data-goal="${goal.id}">${goal.label}</button>`).join('')}
    </div>
    <button class="btn btn-outline btn-block" type="button" data-action="to-ideas"${project && modelReady ? '' : ' disabled'}>
      下一步：看用途候选 ${icon('arrow', 17)}
    </button>
    <p class="goal-help">${!project
      ? '先选照片、文字或示例，才会有材料模型。'
      : !modelReady
        ? '先在 3D 近似模型里核对并确认尺寸，再进入创意。'
        : '会结合你确认的材料模型，标出缺少的东西。'}</p>
  </aside>`;
}

export function renderMaterials(ctx) {
  const project = ctx.store.project;
  const flow = ctx.state.flow || (project?.mode === 'text' ? 'text' : project?.mode === 'sample' ? 'sample' : 'photo');
  const isSampleProject = project?.mode === 'sample';
  const photoMode = flow === 'photo';
  const textMode = flow === 'text';
  const working = ctx.state.analysis?.status === 'working';
  const hasPhotoProject = project?.mode === 'photo';
  const hasTextProject = project?.mode === 'text';
  const journeyStep = hasPhotoProject || hasTextProject ? (project.modelConfirmed ? 3 : 2) : 1;

  let mainPanel;
  if (textMode) {
    mainPanel = working ? analyzingTextBlock(ctx) : hasTextProject && !ctx.state.textEditing ? textResultPanel(project, ctx) : textForm(ctx);
  } else if (!photoMode) {
    if (!project) {
      mainPanel = `<div class="sample-block">
        <div class="sample-intro">
          <div class="sample-art">${sampleArt()}</div>
          <div>
            <span class="tag tag-green">现场识别演示</span>
            <h2>用一张真实照片，现场走一遍。</h2>
            <p>智谱视觉模型会识别这张饮料瓶照片的类别、状态和近似尺寸，再重建 3D；和正式上传照片走同一条流程。</p>
            <div class="inline-actions">
              <button class="btn btn-primary btn-small" type="button" data-action="use-sample">开始识别这张照片</button>
              <button class="btn btn-quiet btn-small" type="button" data-action="sample-photo">拍我的旧物</button>
              <button class="btn btn-quiet btn-small" type="button" data-action="sample-text">用文字描述</button>
            </div>
          </div>
        </div>
      </div>`;
    } else if (isSampleProject) {
      mainPanel = project.material.carton.present ? sampleBlock(project, ctx) : modelStage(project, ctx);
    } else {
      mainPanel = `<div class="sample-block">
        <div class="sample-intro">
          <div class="sample-art">${sampleArt()}</div>
          <div>
            <span class="tag tag-green">现场识别演示</span>
            <h2>用真实照片重新演示识别？</h2>
            <p>当前保存的是一份照片或文字项目。开始演示会替换当前材料，但不会删除你保存过的版本快照。</p>
            <button class="btn btn-primary btn-small" type="button" data-action="use-sample">开始识别演示照片</button>
          </div>
        </div>
      </div>`;
    }
  } else if (working) {
    mainPanel = analyzingBlock(ctx);
  } else if (hasPhotoProject) {
    mainPanel = photoResultPanel(project, ctx);
  } else {
    mainPanel = uploadZone(ctx);
  }

  const panelTitle = textMode ? '描述你的材料' : photoMode ? (hasPhotoProject ? '核对你的材料' : '上传旧物照片') : '示例材料';
  const panelHint = textMode
    ? 'AI 先整理并建近似模型，你微调确认后才进入创意。'
    : photoMode
      ? (hasPhotoProject ? '先核对近似 3D，再确认进入创意。' : '上传后自动识别材料，并生成近似 3D。')
      : project?.material?.carton?.present
        ? '纸盒示例已放进项目，分隔与插槽可以直接改。'
        : '这张演示照片会真实调用视觉模型，识别后由你核对 3D。';

  return `${siteHeader({ current: 'materials' })}
  <main class="page materials-page">
    ${flowRail(1)}
    <div class="page-heading">
      <p class="eyebrow">第 1 步 · 材料</p>
      <h1>从一件旧物开始。</h1>
      <p class="page-lede">上传照片或用文字描述，AI 会先给出一个近似 3D。核对尺寸和结构后，再生成用途与制作方案。</p>
    </div>
    <ol class="materials-journey" aria-label="材料页流程">
      <li${journeyStep === 1 ? ' class="is-current"' : ''}><b>1</b><span>上传或描述旧物</span></li>
      <li${journeyStep === 2 ? ' class="is-current"' : ''}><b>2</b><span>核对近似 3D</span></li>
      <li${journeyStep === 3 ? ' class="is-current"' : ''}><b>3</b><span>确认并选创意</span></li>
    </ol>
    <div class="materials-layout">
      <section class="panel material-panel" aria-labelledby="material-title">
        <div class="panel-heading">
          <div>
            <h2 id="material-title">${panelTitle}</h2>
            <p>${panelHint}</p>
          </div>
          <div class="panel-tools">
            <button class="segmented${photoMode ? ' is-active' : ''}" type="button" data-mode="photo">照片</button>
            <button class="segmented${textMode ? ' is-active' : ''}" type="button" data-mode="text">文字</button>
            <button class="segmented${!photoMode && !textMode ? ' is-active' : ''}" type="button" data-mode="sample">示例</button>
          </div>
        </div>
        ${mainPanel}
      </section>
      ${goalPanel(ctx)}
    </div>
    <div class="page-foot">
      <a class="text-link" href="#/">${icon('arrow', 15)} 回到首页</a>
      ${project ? `<span class="save-state">${icon('save', 14)} 已自动保存在这台设备</span>` : ''}
    </div>
  </main>
  ${siteFooter()}`;
}

async function beginPhotoFlow(ctx) {
  ctx.state.flow = 'photo';
  ctx.state.analysis = null;
  ctx.refresh();
}

async function startSample(ctx) {
  await ctx.startSample();
}

function currentAnalysis(ctx, pending) {
  if (ctx.state.analysis !== pending) return false;
  if ('project' in pending && ctx.store.project !== pending.project) {
    ctx.state.analysis = { status: 'error', message: '材料已发生变化，本次返回未应用。当前内容已保留，可重新提交。' };
    if (window.location.hash.startsWith('#/materials')) ctx.refresh();
    return false;
  }
  return true;
}

export async function startBottleDemo(ctx) {
  if (ctx.state.analysis?.status === 'working') return;
  const sameDemo = ctx.store.project?.mode === 'photo'
    && ctx.store.project.source?.origin === 'sample'
    && Boolean(ctx.store.project.source?.photo);
  if (ctx.store.project && !sameDemo) {
    const ok = await confirmDialog({
      title: '用饮料瓶照片开始演示？',
      body: '这张照片会真实调用视觉模型识别，并替换当前材料项目。保存过的版本快照仍会保留。',
      confirmLabel: '开始识别',
    });
    if (!ok) return;
  }
  ctx.state.flow = 'photo';
  const pending = { status: 'working', demo: true, phase: 'prepare', startedAt: Date.now(), project: ctx.store.project };
  ctx.state.analysis = pending;
  ctx.state.textEditing = false;
  ctx.state.materialRefine = null;
  ctx.state.ideaMaterial = null;
  ctx.navigate('#/materials');
  let photo;
  try {
    photo = await readImageUrl('assets/sample-bottle.jpg');
    if (!currentAnalysis(ctx, pending)) return;
  } catch (error) {
    if (!currentAnalysis(ctx, pending)) return;
    ctx.state.analysis = { status: 'error', message: error.message };
    ctx.refresh();
    toast(error.message, 'error');
    return;
  }
  const initial = createPhotoProject({ photo, materialType: 'other' });
  initial.source.origin = 'sample';
  ctx.store.start(initial);
  pending.project = ctx.store.project;
  pending.phase = 'recognize';
  ctx.refresh();
  try {
    const { result, model } = await analyzePhoto(photo);
    if (!currentAnalysis(ctx, pending)) return;
    applyAnalysis(ctx, result, model);
    toast('识别完成：请核对模型，再进入创意。', 'info');
    requestAnimationFrame(() => {
      document.querySelector('.model-controls')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  } catch (error) {
    if (!currentAnalysis(ctx, pending)) return;
    ctx.state.analysis = {
      status: 'error',
      message: error.message || '在线识别失败，请手动选择材料类别。',
    };
    ctx.refresh();
  }
}

function applyMaterialResult(ctx, result, model, label = '识别材料') {
  const project = ctx.store.project;
  if (!project) return;
  const type = MATERIAL_TYPES.includes(result.category) ? result.category : 'other';
  const updated = setMaterialType(project, type, {
    note: result.note,
    condition: result.condition,
    label: result.label || '',
    size: result.size || null,
    attrs: result.attrs || [],
  });
  if (!updated.ok) {
    ctx.state.analysis = { status: 'error', message: updated.error };
    ctx.refresh();
    return;
  }
  let next = updated.project;
  if (result.size) {
    const sized = setMaterialSize(next, type, result.size);
    if (sized.ok) next = sized.project;
  }
  next.title = result.label || next.title;
  next.source.ai = { ...next.source.ai, ...result, model, at: Date.now() };
  next.modelConfirmed = false;
  ctx.store.commit(next, { label });
  ctx.state.analysis = { status: 'done' };
  ctx.state.materialRefine = null;
  ctx.refresh();
}

function applyAnalysis(ctx, result, model) {
  applyMaterialResult(ctx, result, model, '识别材料');
}

async function handlePhoto(file, ctx) {
  if (!file || ctx.state.analysis?.status === 'working') return;
  if (ctx.store.project?.mode === 'sample') {
    const ok = await confirmDialog({
      title: '用照片替换示例？',
      body: '当前示例设计会被新的照片项目替换。保存过的版本快照仍会保留。',
      confirmLabel: '继续',
    });
    if (!ok) return;
  }
  const pending = { status: 'working', phase: 'prepare', startedAt: Date.now(), project: ctx.store.project };
  ctx.state.analysis = pending;
  ctx.state.flow = 'photo';
  ctx.refresh();
  let photo;
  try {
    photo = await readPhotoFile(file);
    if (!currentAnalysis(ctx, pending)) return;
  } catch (error) {
    if (!currentAnalysis(ctx, pending)) return;
    ctx.state.analysis = { status: 'error', message: error.message };
    ctx.refresh();
    toast(error.message, 'error');
    return;
  }
  const initial = createPhotoProject({ photo: photo.dataUrl, materialType: 'other' });
  ctx.store.start(initial);
  pending.project = ctx.store.project;
  pending.phase = 'recognize';
  ctx.refresh();
  try {
    const { result, model } = await analyzePhoto(photo.dataUrl);
    if (!currentAnalysis(ctx, pending)) return;
    applyAnalysis(ctx, result, model);
    toast('识别建议已填入，请核对材料类别。', 'info');
    requestAnimationFrame(() => {
      document.querySelector('.model-controls')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  } catch (error) {
    if (!currentAnalysis(ctx, pending)) return;
    ctx.state.analysis = {
      status: 'error',
      message: error.message || '在线识别失败，请手动选择材料类别。',
    };
    ctx.refresh();
  }
}

async function redetect(ctx) {
  const project = ctx.store.project;
  const photo = project?.source?.photo;
  if (!photo || ctx.state.analysis?.status === 'working') return;
  const pending = { status: 'working', phase: 'recognize', startedAt: Date.now(), project };
  ctx.state.analysis = pending;
  ctx.refresh();
  try {
    const { result, model } = await analyzePhoto(photo);
    if (!currentAnalysis(ctx, pending)) return;
    applyAnalysis(ctx, result, model);
    toast('已更新识别建议。', 'info');
  } catch (error) {
    if (!currentAnalysis(ctx, pending)) return;
    ctx.state.analysis = {
      status: 'error',
      message: error.message || '在线识别失败，原有材料信息已保留。',
    };
    ctx.refresh();
  }
}

async function handleTextParse(ctx) {
  const brief = String(ctx.state.textBrief || '').trim();
  if (brief.length < 4) {
    toast('再用一句完整的话描述材料，最好带上尺寸。', 'error');
    return;
  }
  if (ctx.state.analysis?.status === 'working') return;
  if (ctx.store.project?.mode === 'sample') {
    const ok = await confirmDialog({
      title: '用文字项目替换示例？',
      body: '当前示例设计会被新的文字材料替换。保存过的版本快照仍会保留。',
      confirmLabel: '继续建模',
    });
    if (!ok) return;
  }
  ctx.state.flow = 'text';
  const pending = { status: 'working', mode: 'text', startedAt: Date.now(), project: ctx.store.project };
  ctx.state.analysis = pending;
  ctx.state.materialRefine = null;
  ctx.refresh();
  try {
    const { result, model } = await parseMaterialText(brief);
    if (!currentAnalysis(ctx, pending)) return;
    const initial = createTextProject({
      brief,
      materialType: result.category,
      ai: { ...result, model },
    });
    ctx.store.start(initial);
    ctx.state.analysis = { status: 'done' };
    ctx.state.textEditing = false;
    ctx.refresh();
    toast('近似模型已建好，先核对尺寸再进去创意。', 'success');
  } catch (error) {
    if (!currentAnalysis(ctx, pending)) return;
    ctx.state.analysis = {
      status: 'error',
      message: error.message || '材料整理暂时不可用。可以继续手填，或换一种说法。',
    };
    ctx.refresh();
  }
}

function commitModelEdit(ctx, next, label, refineState = null) {
  if (!next) return;
  next.modelConfirmed = false;
  if (refineState) ctx.state.materialRefine = refineState;
  ctx.store.commit(next, { label });
  ctx.refresh();
}

function updateModelField(ctx, field, value) {
  const project = ctx.store.project;
  if (!project) return;
  const facts = materialFacts(project);
  if (field === 'label') {
    const result = setMaterialLabel(project, facts.type, value);
    if (!result.ok) {
      toast(result.error, 'error');
      return;
    }
    const next = result.project;
    next.title = value.trim().slice(0, 16);
    commitModelEdit(ctx, next, '修改材料名称');
    return;
  }
  if (field === 'note') {
    const result = setMaterialNote(project, facts.type, value);
    if (result.ok) {
      result.project.modelConfirmed = false;
      ctx.store.commit(result.project, { label: '更新材料备注' });
      ctx.refresh();
    }
    return;
  }
  if (field === 'condition') {
    const result = setMaterialCondition(project, facts.type, value);
    if (result.ok) {
      result.project.modelConfirmed = false;
      ctx.store.commit(result.project, { label: `材料状态：${CONDITION_LABELS[value] || value}` });
      ctx.refresh();
    }
    return;
  }
  if (field === 'category') {
    const result = setMaterialType(project, value, {
      note: facts.note,
      condition: facts.condition,
      label: facts.label,
      size: facts.size,
      attrs: facts.attrs,
    });
    if (!result.ok) {
      toast(result.error, 'error');
      return;
    }
    let next = result.project;
    const sized = setMaterialSize(next, value, facts.size);
    if (sized.ok) next = sized.project;
    next.title = facts.label;
    next.source.ai = { ...(next.source.ai || {}), category: value };
    commitModelEdit(ctx, next, '修改材料类别', { status: 'stale' });
  }
}

function updateModelSize(ctx, root) {
  const project = ctx.store.project;
  if (!project) return;
  const facts = materialFacts(project);
  const type = facts.type;
  const read = (axis) => Number(root.querySelector(`[data-model-size="${axis}"]`)?.value);
  const L = read('L');
  const W = read('W');
  const H = read('H');
  if (L === facts.size.L && W === facts.size.W && H === facts.size.H) return;
  const result = setMaterialSize(project, type, { L, W, H });
  if (!result.ok) {
    toast(result.error, 'error');
    ctx.refresh();
    return;
  }
  const next = result.project;
  next.source.ai = {
    ...(next.source.ai || {}),
    size: next.material[type].size,
    sizeSource: 'stated',
  };
  const preview = next.material[type].preview;
  if (preview?.parts) {
    const scale = [L, W, H].map((value, index) => value / facts.size[['L', 'W', 'H'][index]]);
    preview.parts = preview.parts.map((part) => {
      const boxHeight = part.shape === 'box' ? part.size[2] : part.height;
      return {
        ...part,
        at: [part.at[0] * scale[0], part.at[1] * scale[1], part.at[2] * scale[2]],
        ...(part.shape === 'box'
          ? { size: [part.size[0] * scale[0], part.size[1] * scale[1], part.size[2] * scale[2]] }
          : { radius: part.radius * Math.min(scale[0], scale[1]), height: boxHeight * scale[2] }),
      };
    });
    next.material[type].preview = preview;
    commitModelEdit(ctx, next, '调整材料尺寸', { status: 'done', explanation: '尺寸已实时更新，3D 部件已按比例调整。', model: preview.model });
  } else {
    commitModelEdit(ctx, next, '调整材料尺寸', { status: 'stale' });
  }
}

async function refineModel(ctx) {
  const project = ctx.store.project;
  if (!project || ctx.state.materialRefine?.status === 'working') return;
  const facts = materialFacts(project);
  const material = {
    type: facts.type,
    label: facts.label,
    condition: facts.condition,
    note: facts.note,
    size: facts.size,
    attrs: facts.attrs,
    sizeSource: project.source?.ai?.sizeSource || 'estimated',
    confidence: project.source?.ai?.confidence,
  };
  const instruction = '请只按当前材料事实重建近似 3D 几何，不要改变材料类别、名称、状态、尺寸或 attrs 中用户填写的数值；parts 的包围盒必须贴合当前 size。重点让瓶口、瓶盖、标签等结构规格真实反映到几何中，颜色必须匹配用户填写。若没有结构规格，按材料类别补充 2–4 条。explanation 只说明几何变化，10–60字。';
  ctx.state.materialRefine = { status: 'working', startedAt: Date.now() };
  ctx.refresh();
  try {
    const { material: result, parts, explanation, model } = await refineMaterialModel({ material, instruction });
    const next = structuredClone(project);
    const addedAttrs = cleanAttrs([
      ...facts.attrs,
      ...(Array.isArray(result.attrs) ? result.attrs : []).filter((attr) => !facts.attrs.some((item) => item.k === attr.k)),
    ]);
    const merged = setMaterialAttrs(next, facts.type, addedAttrs);
    if (!merged.ok) throw new Error(merged.error);
    merged.project.material[facts.type].preview = parts.length
      ? { parts, model, at: Date.now() }
      : null;
    merged.project.source.ai = { ...(merged.project.source.ai || {}), model, at: Date.now() };
    merged.project.modelConfirmed = false;
    next.material = merged.project.material;
    next.source = merged.project.source;
    next.modelConfirmed = false;
    ctx.store.commit(next, { label: '按规格重建材料模型' });
    ctx.state.materialRefine = { status: 'done', explanation: explanation || '已按当前尺寸和结构规格重建近似模型。', model };
    ctx.refresh();
    toast(explanation, 'success');
  } catch (error) {
    ctx.state.materialRefine = {
      status: 'error',
      message: error.message || '这次重建没有完成，请稍后再试。',
    };
    ctx.refresh();
  }
}

function updateModelAttrs(ctx, root) {
  const project = ctx.store.project;
  if (!project) return;
  const type = materialFacts(project).type;
  const attrs = [...root.querySelectorAll('[data-model-attr]')].map((input) => ({
    k: input.dataset.attrKey,
    v: input.value.trim(),
  })).filter((item) => item.v);
  const result = setMaterialAttrs(project, type, attrs);
  if (result.ok) commitModelEdit(ctx, result.project, '修改材料规格', { status: 'stale' });
}

function confirmModelAndGo(ctx) {
  const project = ctx.store.project;
  if (!project) return;
  const result = confirmMaterialModel(project);
  if (!result.ok) {
    toast(result.error, 'error');
    return;
  }
  ctx.store.commit(result.project, { label: '确认材料近似模型' });
  toast('模型已确认，接下来挑选用途。', 'success');
  ctx.navigate('#/ideas');
}

async function updateServiceLine(root) {
  const photoEl = root.querySelector('#ai-service');
  const textEl = root.querySelector('#material-service');
  if (!photoEl && !textEl) return;
  const service = await checkService();
  if (photoEl?.isConnected) {
    if (service.online && service.vision) {
      photoEl.dataset.tone = 'ok';
      photoEl.innerHTML = `<span class="ai-dot"></span><span>智谱 GLM-4V-Flash 可用 · 图片只用于本次识别</span>`;
    } else if (service.online) {
      photoEl.dataset.tone = 'warn';
      photoEl.innerHTML = `<span class="ai-dot"></span><span>在线服务已接通，但智谱视觉模型未配置</span>`;
    } else {
      photoEl.dataset.tone = 'muted';
      photoEl.innerHTML = `<span class="ai-dot"></span><span>智谱识别未接通 · 可改用文字或示例</span>`;
    }
  }
  if (textEl?.isConnected) {
    if (service.online && service.materialText) {
      textEl.dataset.tone = 'ok';
      textEl.innerHTML = `<span class="ai-dot"></span><span>DeepSeek 材料整理与近似尺寸可用</span>`;
    } else if (service.online) {
      textEl.dataset.tone = 'warn';
      textEl.innerHTML = `<span class="ai-dot"></span><span>在线服务已接通，但 DeepSeek 未配置 · 仍可手填</span>`;
    } else {
      textEl.dataset.tone = 'muted';
      textEl.innerHTML = `<span class="ai-dot"></span><span>文字整理未接通 · 可先用示例或在下方手填</span>`;
    }
  }
}

export function bindMaterials(root, ctx) {
  const cleanups = [];
  const listen = createBindings();
  cleanups.push(() => listen.destroy());
  root.querySelectorAll('[data-mode]').forEach((button) => {
    listen(button, 'click', () => {
      ctx.state.flow = button.dataset.mode;
      ctx.state.analysis = null;
      ctx.state.textEditing = false;
      if (button.dataset.mode === 'text' && !ctx.state.textBrief && ctx.store.project?.mode === 'text') {
        ctx.state.textBrief = ctx.store.project.source?.brief || '';
      }
      ctx.refresh();
    });
  });
  listen(root.querySelector('[data-action="use-sample"]'), 'click', () => startSample(ctx));
  listen(root.querySelector('[data-action="sample-photo"]'), 'click', () => beginPhotoFlow(ctx));
  listen(root.querySelector('[data-action="sample-text"]'), 'click', () => {
    ctx.state.flow = 'text';
    ctx.state.analysis = null;
    ctx.state.textEditing = true;
    ctx.refresh();
  });
  listen(root.querySelector('[data-action="replace"]'), 'click', () => {
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = 'image/*';
    listen(picker, 'change', () => {
      const file = picker.files?.[0];
      if (file) handlePhoto(file, ctx);
    }, { once: true });
    picker.click();
  });
  listen(root.querySelector('[data-action="sample-ideas"]'), 'click', () => ctx.navigate('#/ideas'));
  listen(root.querySelector('[data-action="sample-workshop"]'), 'click', () => {
    const carton = Boolean(ctx.store.project?.material?.carton?.present);
    ctx.navigate(carton ? '#/workshop?engine=carton' : '#/workshop?engine=concept');
  });
  listen(root.querySelector('[data-action="to-ideas"]'), 'click', () => {
    if (!ctx.store.project?.modelConfirmed) {
      toast('先核对并确认材料模型，再进入创意。', 'error');
      return;
    }
    ctx.navigate('#/ideas');
  });
  listen(root.querySelector('[data-action="confirm-carton"]'), 'click', () => {
    const project = ctx.store.project;
    if (!project) return;
    const result = confirmMaterial(project, 'carton', true);
    if (!result.ok) return;
    ctx.store.commit(result.project, { label: '确认纸盒材料' });
    ctx.refresh();
    toast('材料类别已确认。下一步可以量尺寸。', 'success');
  });
  listen(root.querySelector('[data-action="redetect"]'), 'click', () => redetect(ctx));
  listen(root.querySelector('[data-action="parse-text"]'), 'click', () => handleTextParse(ctx));
  listen(root.querySelector('[data-action="retext"]'), 'click', () => {
    ctx.state.textEditing = true;
    ctx.state.analysis = null;
    ctx.state.textBrief = ctx.store.project?.source?.brief || ctx.state.textBrief || '';
    ctx.refresh();
  });
  listen(root.querySelector('[data-action="confirm-model"]'), 'click', () => confirmModelAndGo(ctx));
  listen(root.querySelector('[data-action="refine-model"]'), 'click', () => refineModel(ctx));
  root.querySelectorAll('[data-model-attr]').forEach((input) => {
    listen(input, 'change', () => updateModelAttrs(ctx, root));
    listen(input, 'keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      input.blur();
    });
  });
  root.querySelectorAll('[data-action="explore-bottle"]').forEach((el) => listen(el, 'click', () => ctx.openIdea('bottle-planter')));
  root.querySelectorAll('[data-action="explore-tube"]').forEach((el) => listen(el, 'click', () => ctx.openIdea('tube-cable')));

  const briefField = root.querySelector('[data-text-brief]');
  listen(briefField, 'input', () => {
    ctx.state.textBrief = briefField.value;
  });
  root.querySelectorAll('[data-text-example]').forEach((button) => {
    listen(button, 'click', () => {
      ctx.state.textBrief = button.dataset.textExample || '';
      if (briefField) {
        briefField.value = ctx.state.textBrief;
        briefField.focus();
      }
    });
  });

  root.querySelectorAll('[data-goal]').forEach((button) => {
    listen(button, 'click', () => {
      ctx.state.goal = button.dataset.goal;
      root.querySelectorAll('[data-goal]').forEach((el) => {
        el.classList.toggle('is-active', el.dataset.goal === ctx.state.goal);
        el.setAttribute('aria-pressed', el.dataset.goal === ctx.state.goal ? 'true' : 'false');
      });
    });
  });

  root.querySelectorAll('[data-toggle]').forEach((input) => {
    listen(input, 'change', () => {
      const project = ctx.store.project;
      if (!project) return;
      const id = input.dataset.toggle;
      const result = setMaterial(project, id, input.checked);
      if (!result.ok) {
        toast(result.error, 'error');
        return;
      }
      const label = id === 'tape'
        ? (input.checked ? '加入美纹纸胶带' : '移除美纹纸胶带')
        : (input.checked ? '确认有备用纸板' : '移除备用纸板');
      ctx.store.commit(result.project, { label });
      ctx.refresh();
    });
  });

  listen(root.querySelector('[data-model-field="label"]'), 'change', (event) => {
    updateModelField(ctx, 'label', event.target.value);
  });
  listen(root.querySelector('[data-model-field="note"]'), 'change', (event) => {
    updateModelField(ctx, 'note', event.target.value);
  });
  listen(root.querySelector('[data-field="category"]'), 'change', (event) => {
    updateModelField(ctx, 'category', event.target.value);
  });
  listen(root.querySelector('[data-field="condition"]'), 'change', (event) => {
    updateModelField(ctx, 'condition', event.target.value);
  });
  root.querySelectorAll('[data-model-size]').forEach((input) => {
    listen.liveNumber(input, () => updateModelSize(ctx, root));
    listen(input, 'change', () => updateModelSize(ctx, root));
  });

  const canvas = root.querySelector('[data-material-canvas]');
  if (canvas && ctx.store.project) {
    const shown = materialPreview(ctx.store.project);
    const options = {
      interactive: true,
      view: ctx.state.materialView3d ||= {},
    };
    const scene = bindScene(canvas, root.querySelector('.model-canvas-wrap'),
      () => renderConcept3D(canvas, shown, options),
      (controller) => controller.update(shown, options), ctx.store.lastChange);
    cleanups.push(scene.destroy);
  }

  const input = root.querySelector('[data-photo-input]');
  listen(input, 'change', () => {
    const file = input.files?.[0];
    input.value = '';
    if (file) handlePhoto(file, ctx);
  });
  const zone = root.querySelector('[data-dropzone]');
  listen(zone, 'dragover', (event) => {
    event.preventDefault();
    zone.classList.add('is-drop');
  });
  listen(zone, 'dragleave', () => zone.classList.remove('is-drop'));
  listen(zone, 'drop', (event) => {
    event.preventDefault();
    zone.classList.remove('is-drop');
    const file = event.dataTransfer?.files?.[0];
    if (file) handlePhoto(file, ctx);
  });

  if (root.querySelector('#ai-service')) updateServiceLine(root);
  return (options) => cleanups.forEach((fn) => fn(options));
}
