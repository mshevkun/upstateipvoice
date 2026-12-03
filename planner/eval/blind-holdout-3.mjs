#!/usr/bin/env node
/** Third blind holdout: natural owner phrasing, one reply each. `--groq` runs with the AI. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BLIND_HOLDOUT_3 } from './blind-holdout-3-cases.mjs';
import { loadBrain, playTurns, playTurnsAsync } from './eval-brain.mjs';

const args = new Set(process.argv.slice(2));
const useGroq = args.has('--groq');
const brain = await loadBrain();
const results = [];

for (const c of BLIND_HOLDOUT_3) {
  const step = useGroq ? await playTurnsAsync(brain, c.turns, { groq: true }) : playTurns(brain, c.turns);
  const ctx = { plan: step.plan, facts: step.facts, ack: step.ack };
  const issues = [];
  try {
    if (c.expect && !c.expect(ctx))
      issues.push('expect failed');
  } catch (e) {
    issues.push(e.message);
  }
  results.push({ id: c.id, ok: issues.length === 0, issues, text: c.turns.join(' | ') });
}

const passed = results.filter(r => r.ok).length;
const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'results');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'blind-holdout-3' + (useGroq ? '-groq' : '') + '.json'), JSON.stringify({ at: new Date().toISOString(), groq: useGroq, passed, total: results.length, failed: results.filter(r => !r.ok) }, null, 2));
console.log(`Blind holdout 3: ${passed}/${results.length} (groq=${useGroq})`);
for (const r of results.filter(x => !x.ok))
  console.log(`  ${r.id}: ${r.text}`);
