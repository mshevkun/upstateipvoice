/**
 * The planner's live AI for evals: the same model and settings production uses.
 * Default: gpt-6-luna on the OpenAI Responses API, Fast (priority), reasoning effort none,
 * the live AI receptionist's model. PLANNER_AI_PROVIDER=groq runs the old Groq model instead.
 * Keys come from the environment or sms-portal/api/.env and are never printed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ENV_FILES = ['/Users/andriizorin/Documents/upstateipv/sms-portal/api/.env', path.join(root, '.env')];

function readEnv(name) {
  if (process.env[name])
    return process.env[name].trim();
  for (const file of ENV_FILES) {
    if (!fs.existsSync(file))
      continue;
    const hit = new RegExp('(?:^|\\n)' + name + '=([^\\n]+)').exec(fs.readFileSync(file, 'utf8'))?.[1];
    if (hit)
      return hit.trim().replace(/^["']|["']$/g, '');
  }
  return '';
}

export function plannerAiEnv() {
  const provider = (readEnv('PLANNER_AI_PROVIDER') || 'openai').toLowerCase() === 'groq' ? 'groq' : 'openai';
  if (provider === 'groq') {
    const key = readEnv('GROQ_PLANNER_API_KEY') || readEnv('GROQ_API_KEY');
    return { provider, key, model: readEnv('GROQ_MODEL') || 'openai/gpt-oss-20b', present: /^gsk_/.test(key) };
  }
  const key = readEnv('PLANNER_OPENAI_API_KEY') || readEnv('OPENAI_API_KEY');
  return {
    provider,
    key,
    model: readEnv('PLANNER_AI_MODEL') || 'gpt-6-luna',
    serviceTier: readEnv('PLANNER_AI_SERVICE_TIER') || 'priority',
    effort: readEnv('PLANNER_AI_REASONING_EFFORT') || 'none',
    present: /^sk-/.test(key)
  };
}

/** First complete JSON object in a model reply. Fast mode can append stray characters after valid JSON. */
export function firstJsonObject(text) {
  const s = String(text || '');
  const start = s.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < s.length; i += 1) {
    const ch = s[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return s.slice(start, i + 1);
    }
  }
  return null;
}

export const repairs = { count: 0 };
process.on('exit', () => { if (repairs.count) console.log(`AI replies with stray text after the JSON (recovered): ${repairs.count}`); });

function parseReply(text) {
  try {
    return JSON.parse(text || '{}');
  } catch {
    const obj = firstJsonObject(text);
    if (!obj)
      throw new Error('AI reply was not JSON');
    repairs.count += 1;
    return JSON.parse(obj);
  }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

function responsesText(body) {
  if (typeof body?.output_text === 'string' && body.output_text)
    return body.output_text;
  for (const item of body?.output || [])
    if (item?.type === 'message')
      for (const part of item.content || [])
        if (part?.type === 'output_text')
          return part.text;
  return '';
}

/**
 * One interpreter call. Returns { interpreter, source } where source is 'live' (a fresh paid call),
 * 'cache', or 'fallback' (the call failed; interpreter is null).
 */
export async function callPlannerAi({ env = plannerAiEnv(), prompt, schema, context, cacheDir, cachePrefix = '', fresh = false }) {
  const user = JSON.stringify(context);
  const cacheKey = createHash('sha256').update(JSON.stringify({ provider: env.provider, model: env.model, effort: env.effort, prompt, user })).digest('hex');
  const cacheFile = cacheDir ? path.join(cacheDir, cachePrefix + env.provider + '-' + cacheKey + '.json') : '';
  if (cacheFile && fs.existsSync(cacheFile) && !fresh)
    return { interpreter: JSON.parse(fs.readFileSync(cacheFile, 'utf8')), source: 'cache' };
  const openai = env.provider === 'openai';
  const url = openai ? 'https://api.openai.com/v1/responses' : 'https://api.groq.com/openai/v1/chat/completions';
  const payload = openai
    ? {
        model: env.model, instructions: prompt, input: user, store: false, max_output_tokens: 1500,
        reasoning: { effort: env.effort }, service_tier: env.serviceTier,
        text: { format: { type: 'json_schema', name: 'practice_interpreter_v1', strict: true, schema } }
      }
    : {
        model: env.model, temperature: 0, stream: false, reasoning_effort: 'low', max_completion_tokens: 1200,
        messages: [{ role: 'system', content: prompt }, { role: 'user', content: user }],
        response_format: { type: 'json_schema', json_schema: { name: 'practice_interpreter_v1', strict: true, schema } }
      };
  let detail = '';
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      signal: AbortSignal.timeout(45000),
      headers: { Authorization: 'Bearer ' + env.key, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'UpstateIPVoice/1.0 (Practice Architect eval)' },
      body: JSON.stringify(payload)
    }).catch(e => ({ ok: false, status: 0, text: async () => String(e) }));
    if (res.ok) {
      const body = await res.json();
      let interpreter;
      try {
        interpreter = parseReply(openai ? responsesText(body) : body?.choices?.[0]?.message?.content);
      } catch (e) {
        detail = String(e.message);
        continue;
      }
      if (cacheFile) {
        fs.mkdirSync(cacheDir, { recursive: true });
        fs.writeFileSync(cacheFile, JSON.stringify(interpreter));
      }
      return { interpreter, source: 'live' };
    }
    detail = await res.text();
    if (res.status === 429 || res.status >= 500 || res.status === 0 || (res.status === 400 && /json_validate_failed/i.test(detail) && attempt === 0)) {
      const retry = /try again in ([\d.]+)\s*s/i.exec(detail);
      await sleep(retry ? Math.min(20000, Number(retry[1]) * 1000) : 1500 * (attempt + 1));
      continue;
    }
    break;
  }
  return { interpreter: null, source: 'fallback', error: detail.slice(0, 240) };
}

export function describeAi(env = plannerAiEnv()) {
  return env.provider === 'openai' ? `${env.model} (OpenAI, ${env.serviceTier}, effort ${env.effort})` : `${env.model} (Groq)`;
}
