import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const envText = fs.readFileSync(path.join(root, '.env.local'), 'utf8');
const env = Object.fromEntries(
  envText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => {
      const i = line.indexOf('=');
      return [line.slice(0, i), line.slice(i + 1)];
    }),
);

const result = { deepseek: null, zhipu: null };
const started = Date.now();

async function timed(name, fn) {
  const t0 = Date.now();
  try {
    const value = await fn();
    result[name] = { ok: true, ms: Date.now() - t0, ...value };
    console.log(`[${name}] ok ${result[name].ms}ms`);
  } catch (error) {
    result[name] = { ok: false, ms: Date.now() - t0, error: String(error.message || error) };
    console.log(`[${name}] FAIL ${result[name].ms}ms: ${result[name].error}`);
  }
}

await timed('deepseek', async () => {
  const response = await fetch(`${env.DEEPSEEK_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${env.DEEPSEEK_API_KEY}`,
    },
    body: JSON.stringify({
      model: 'deepseek-chat',
      temperature: 0,
      max_tokens: 120,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'You return only compact JSON. No markdown.' },
        { role: 'user', content: 'Return JSON with ok=true, task="smoke", value=3.' },
      ],
    }),
    signal: AbortSignal.timeout(30000),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${text.slice(0, 300)}`);
  const data = JSON.parse(text);
  const content = data.choices?.[0]?.message?.content ?? '';
  let parsed = null;
  try { parsed = JSON.parse(content); } catch { /* keep raw */ }
  console.log('  content:', content.slice(0, 200));
  return { status: response.status, model: data.model, content, parsed };
});

await timed('zhipu', async () => {
  const image = fs.readFileSync(path.join(root, 'tests/fixtures/carton.png')).toString('base64');
  const prompt = [
    '你是旧物材料识别器。观察照片中的物品，只返回一个 JSON 对象，不要 Markdown，不要解释。',
    '字段：category 只能是 carton/bottle/tube/other/unclear 之一；condition 只能是 good/slight/severe/unknown 之一；',
    'openTop 为布尔值；suggestedQuestions 为最多 2 个中文问题；note 为一句中文说明。',
    '示例：{"category":"carton","condition":"good","openTop":true,"suggestedQuestions":["纸盒内部是否干净？"],"note":"看起来是一个棕色硬纸盒。"}',
  ].join('\n');
  const payload = {
    model: 'glm-4v-flash',
    temperature: 0.1,
    max_tokens: 300,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: `data:image/png;base64,${image}` } },
          { type: 'text', text: prompt },
        ],
      },
    ],
  };
  let response = await fetch(`${env.ZHIPU_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${env.ZHIPU_API_KEY}`,
    },
    body: JSON.stringify({ ...payload, response_format: { type: 'json_object' } }),
    signal: AbortSignal.timeout(60000),
  });
  let text = await response.text();
  if (!response.ok && response.status === 400 && text.includes('response_format')) {
    response = await fetch(`${env.ZHIPU_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${env.ZHIPU_API_KEY}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(60000),
    });
    text = await response.text();
  }
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${text.slice(0, 300)}`);
  const data = JSON.parse(text);
  const content = data.choices?.[0]?.message?.content ?? '';
  console.log('  content:', content.slice(0, 300));
  return { status: response.status, model: data.model, content, usage: data.usage };
});

result.totalMs = Date.now() - started;
fs.writeFileSync(path.join(root, 'tests/api-smoke-result.json'), JSON.stringify(result, null, 2));
console.log(`[done] ${result.totalMs}ms -> tests/api-smoke-result.json`);