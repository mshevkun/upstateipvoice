#!/usr/bin/env node
/**
 * Owner walkthroughs: realistic conversations typed the way practice owners talk.
 * Every follow-up question is answered in words first (never by auto-clicking the first chip).
 * Runs the real chat brain (interpretTurn) with the Groq interpreter (cached) or local-only,
 * builds both PDFs, and checks the final plan + PDF text against what the owner actually said.
 *
 *   node planner/eval/owner-walkthroughs.mjs            # Groq (cached) + local merge
 *   node planner/eval/owner-walkthroughs.mjs --local    # local brain only (Groq down / rate-limited)
 *   node planner/eval/owner-walkthroughs.mjs --id W1    # one walkthrough
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { WALKS } from './owner-walkthroughs-cases.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const srcDir = path.join(root, 'planner/src');
const buildDir = path.join(root, 'planner/.walk-build');
const outDir = path.join(root, 'planner/eval/results/walkthroughs');
const cacheDir = path.join(root, 'planner/eval/results/cache');
const args = process.argv.slice(2);
const local = args.includes('--local');
const fresh = args.includes('--fresh');
const only = args.includes('--id') ? args[args.indexOf('--id') + 1] : '';
const TODAY = '2026-12-03';
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });

function transpile(rel) {
  let out = ts.transpile(fs.readFileSync(path.join(srcDir, rel + '.ts'), 'utf8'), { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext });
  out = out.replace(/from ['"](\.\.?\/[^'"]+)['"]/g, "from '$1.mjs'");
  if (rel === 'pdf')
    out = out.replace("import fontkit from '@pdf-lib/fontkit';", "import fontkitMod from '@pdf-lib/fontkit';\nconst fontkit = fontkitMod.default || fontkitMod;");
  const dest = path.join(buildDir, rel + '.mjs');
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, out);
}
const skip = new Set(['scene', 'team-scene', 'soft-shadows', 'clinical-bay']);
for (const f of fs.readdirSync(srcDir))
  if (f.endsWith('.ts') && !f.endsWith('.d.ts') && !skip.has(f.slice(0, -3)))
    transpile(f.slice(0, -3));
for (const f of fs.readdirSync(path.join(srcDir, 'architect')))
  if (f.endsWith('.ts'))
    transpile('architect/' + f.slice(0, -3));
try { fs.symlinkSync(path.join(root, 'node_modules'), path.join(buildDir, 'node_modules')); } catch { /* exists */ }

const B = p => import(path.join(buildDir, p));
const { initial } = await B('config.mjs');
const { interpretTurn, chipTurn } = await B('architect/turn.mjs');
const { relevantCatalog } = await B('architect/fields.mjs');
const { INTERPRETER_SYSTEM_PROMPT } = await B('architect/prompt.mjs');
const { interpreterResponseSchema } = await B('architect/schema.mjs');
const { fusionBuild } = await B('fusion.mjs');
const { setPlannerToday } = await B('architect/parse.mjs');
setPlannerToday(TODAY);
const { createPairedPDFs } = await B('pdf.mjs');
const font = fs.readFileSync(path.join(root, 'planner/public/assets/InstrumentSans.ttf'));
const logo = fs.readFileSync(path.join(root, 'planner/public/assets/upstate-logo.png'));

function loadGroq() {
  let key = process.env.GROQ_API_KEY || '', model = process.env.GROQ_MODEL || 'openai/gpt-oss-20b';
  for (const file of ['/Users/andriizorin/Documents/upstateipv/sms-portal/api/.env', path.join(root, '.env')]) {
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    key = /(?:^|\n)GROQ_API_KEY=([^\n]+)/.exec(text)?.[1]?.trim().replace(/^["']|["']$/g, '') || key;
    model = /(?:^|\n)GROQ_MODEL=([^\n]+)/.exec(text)?.[1]?.trim().replace(/^["']|["']$/g, '') || model;
  }
  return { key, model, present: /^gsk_/.test(key) };
}
const groq = loadGroq();
const blank = { acknowledgement: '', intent: 'provide_information', updates: [], unmapped_facts: [], explanation_topic: null };

async function interpret(context) {
  if (local || !groq.present) return { interpreter: blank, source: 'local' };
  const payload = {
    model: groq.model, temperature: 0, stream: false, reasoning_effort: 'low', max_completion_tokens: 1200,
    messages: [{ role: 'system', content: INTERPRETER_SYSTEM_PROMPT }, { role: 'user', content: JSON.stringify(context) }],
    response_format: { type: 'json_schema', json_schema: { name: 'practice_interpreter_v1', strict: true, schema: interpreterResponseSchema } }
  };
  const cacheFile = path.join(cacheDir, 'walk-' + createHash('sha256').update(JSON.stringify({ m: groq.model, msgs: payload.messages })).digest('hex') + '.json');
  if (fs.existsSync(cacheFile) && !fresh) return { interpreter: JSON.parse(fs.readFileSync(cacheFile, 'utf8')), source: 'cache' };
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(45000),
      headers: { Authorization: 'Bearer ' + groq.key, 'Content-Type': 'application/json', 'User-Agent': 'UpstateIPVoice/1.0 (Practice Architect eval)' },
      body: JSON.stringify(payload)
    }).catch(e => ({ ok: false, status: 0, text: async () => String(e) }));
    if (res.ok) {
      const body = await res.json();
      const interpreter = JSON.parse(body?.choices?.[0]?.message?.content || '{}');
      fs.writeFileSync(cacheFile, JSON.stringify(interpreter));
      return { interpreter, source: 'groq' };
    }
    const detail = await res.text();
    await new Promise(r => setTimeout(r, /try again in ([\d.]+)s/i.test(detail) ? Math.min(20000, Number(/try again in ([\d.]+)s/i.exec(detail)[1]) * 1000) : 1500 * (attempt + 1)));
  }
  return { interpreter: blank, source: 'fallback' };
}

function confirmedValues(facts) {
  return Object.fromEntries(Object.entries(facts).filter(([, f]) => f?.status === 'confirmed').map(([k, f]) => [k, f.value]));
}

async function walk(w) {
  let plan = initial(), facts = {}, follow = null, future = [];
  const history = [], log = [];
  let reasks = 0, notUnderstood = 0;
  async function say(text, answering = false) {
    const context = {
      latest_user_message: text,
      current_question_id: follow?.id || null,
      current_question: follow ? { id: follow.id, text: follow.text } : null,
      canonical_field_registry: relevantCatalog(follow?.id || null, Object.entries(facts).filter(([, f]) => !['confirmed', 'skipped'].includes(f.status)).map(([id]) => id)),
      currently_confirmed_field_values: confirmedValues(facts),
      relevant_recent_conversation_history: history.slice(-6),
      existing_unresolved_conflicts: {},
      current_date: TODAY,
      timezone: 'America/New_York'
    };
    const g = await interpret(context);
    const it = { ...blank, ...g.interpreter, updates: Array.isArray(g.interpreter.updates) ? g.interpreter.updates : [] };
    const before = follow?.id;
    const r = interpretTurn({ plan, facts, interpreter: it, userText: text, question: follow, future, today: TODAY });
    plan = r.plan; facts = r.facts; follow = r.follow; future = r.future;
    history.push({ role: 'user', content: text.slice(0, 320) }, { role: 'assistant', content: r.ack.slice(0, 320) });
    // Only a typed answer to the question on screen can be a re-ask; an opening monologue that moves on is not.
    const stuck = answering && !!before && follow?.id === before;
    if (stuck) reasks++;
    if (/^I didn.t turn that into a setting/.test(r.ack)) notUnderstood++;
    log.push({ owner: text, ack: r.ack, next: follow?.id || null, source: g.source, stuck, groq: it.updates.map(u => u.field_id + '=' + JSON.stringify(u.value) + (u.operation !== 'set' ? '(' + u.operation + ')' : '')), accepted: (r.accepted || []).map(u => u.field_id + '=' + JSON.stringify(u.value)) });
    return stuck;
  }
  for (const t of w.turns) await say(t);
  let guard = 0;
  while (follow && guard++ < 45) {
    const a = w.answers[follow.id];
    if (a === undefined) { log.push({ unanswered: follow.id, text: follow.text, options: (follow.options || []).map(o => o.label) }); break; }
    const stuck = await say(a, true);
    if (stuck) {
      // A real owner would now tap a chip. Record that the typed answer failed, then use the scenario's chip.
      const want = w.chips?.[follow.id];
      const chip = want && (follow.options || []).find(o => JSON.stringify(o.value) === JSON.stringify(want));
      if (!chip) { log.push({ stuckOn: follow.id }); break; }
      const r = chipTurn({ plan, facts, chip, future });
      plan = r.plan; facts = r.facts; follow = r.follow;
      log.push({ chip: chip.label, ack: r.ack, next: follow?.id || null });
    }
  }
  let fusion = null, fusionError = '';
  try { fusion = fusionBuild(plan); } catch (e) { fusionError = String(e?.message || e); }
  const pair = await createPairedPDFs(plan, font, { logo });
  const ownerFile = path.join(outDir, w.id + '-owner.pdf'), engFile = path.join(outDir, w.id + '-engineer.pdf');
  fs.writeFileSync(ownerFile, Buffer.from(pair.owner));
  fs.writeFileSync(engFile, Buffer.from(pair.engineer));
  const text = f => { try { return execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8', maxBuffer: 8e6 }); } catch { return ''; } };
  return { plan, facts, follow, log, reasks, notUnderstood, fusion, fusionError, ownerText: text(ownerFile), engText: text(engFile) };
}

const results = [];
for (const w of WALKS.filter(w => !only || w.id === only)) {
  const r = await walk(w);
  const fails = [];
  const check = (ok, msg) => { if (!ok) fails.push(msg); };
  try { w.expect({ ...r, check, today: TODAY }); } catch (e) { fails.push('expect threw: ' + e.message); }
  if (r.fusionError) fails.push('fusion crashed: ' + r.fusionError);
  if (r.follow) fails.push('conversation did not finish (stuck on ' + r.follow.id + ')');
  const maxReasks = w.maxReasks ?? 0;
  if (r.reasks > maxReasks) fails.push(`re-asked the same question ${r.reasks}x (max ${maxReasks})`);
  results.push({ id: w.id, ok: !fails.length, fails, reasks: r.reasks, notUnderstood: r.notUnderstood });
  fs.writeFileSync(path.join(outDir, w.id + '.json'), JSON.stringify({ log: r.log, plan: r.plan, fails }, null, 2));
  console.log((fails.length ? 'FAIL ' : 'PASS ') + w.id + ' — ' + w.title + `  (re-asks ${r.reasks}, not understood ${r.notUnderstood})`);
  for (const f of fails) console.log('   · ' + f);
}
const passed = results.filter(r => r.ok).length;
console.log(`\n${passed}/${results.length} owner walkthroughs passed · ${local ? 'local brain only' : groq.present ? 'Groq ' + groq.model + ' (cached)' : 'no Groq key: local only'}`);
fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify({ at: new Date().toISOString(), local, passed, total: results.length, results }, null, 2));
process.exit(passed === results.length ? 0 : 1);
