#!/usr/bin/env node
// map_case_to_pattern — match a notes file (or --text) against the signals in assets/case-pattern-index.json, rank the playbook patterns by hit score and past solve stats, and print the top matches as text or JSON.

const { jsonFile, textFile } = require('./lib/input');
const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const indexPath = path.join(rootDir, 'assets', 'case-pattern-index.json');

function parseArgs(argv) {
  const args = { input: '', text: '', json: false, top: 5 };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item === '--json') args.json = true;
    else if (item === '--text') {
      args.text = argv[index + 1] || '';
      index += 1;
    } else if (item === '--top') {
      args.top = Number(argv[index + 1] || '5') || 5;
      index += 1;
    } else if (item === '--help' || item === '-h') {
      args.help = true;
    } else if (!args.input) {
      args.input = item;
    }
  }
  return args;
}

function usage() {
  return [
    'Usage: node scripts/map_case_to_pattern.js <notes-file> [--json] [--top N]',
    '       node scripts/map_case_to_pattern.js --text "observed symptoms" [--json]',
    '',
    'Maps sanitized reverse-engineering observations to reusable playbooks.',
  ].join('\n');
}

function readInput(args) {
  if (args.text) return args.text;
  if (!args.input) return '';
  return textFile(args.input);
}

function normalize(text) {
  return text.toLowerCase().replace(/[^a-z0-9_$.\s-]/g, ' ');
}

function scorePattern(pattern, text) {
  const haystack = normalize(text);
  const hits = [];
  for (const signal of pattern.signals || []) {
    const needle = normalize(signal).trim();
    if (!needle) continue;
    const words = needle.split(/\s+/).filter(Boolean);
    const exact = haystack.includes(needle);
    const partial = words.length > 1 && words.every((word) => haystack.includes(word));
    if (exact || partial) hits.push(signal);
  }
  const score = hits.length / Math.max(1, (pattern.signals || []).length);
  return {
    id: pattern.id,
    playbook: pattern.playbook,
    stage: pattern.stage,
    score,
    hits,
    first_moves: pattern.first_moves || [],
    hook_presets: pattern.hook_presets || [],
    avoid: pattern.avoid || [],
  };
}

// Outcome telemetry (assets/pattern-outcome-stats.json, written by
// update_pattern_index_stats.js) biases ranking: patterns with proven solves
// rank above unproven ones at equal text score. Missing stats = neutral 1.0.
function loadOutcomeMultiplier() {
  const statsPath = path.join(__dirname, '..', 'assets', 'pattern-outcome-stats.json');
  if (!fs.existsSync(statsPath)) return () => 1;
  let stats;
  try { stats = JSON.parse(fs.readFileSync(statsPath, 'utf8')).stats || {}; } catch (e) { return () => 1; }
  return (patternId) => {
    const s = stats[patternId];
    if (!s || !s.applied) return 1;
    const solveRate = s.solved / s.applied;
    return 0.8 + 0.4 * solveRate; // 0.8 (all failed) .. 1.2 (all solved)
  };
}

function rankPatterns(text, top) {
  const index = jsonFile(indexPath);
  const multiplier = loadOutcomeMultiplier();
  return (index.patterns || [])
    .map((pattern) => scorePattern(pattern, text))
    .filter((item) => item.score > 0)
    .map((item) => ({ ...item, score: item.score * multiplier(item.id) }))
    .sort((left, right) => right.score - left.score || right.hits.length - left.hits.length)
    .slice(0, top);
}

function renderText(results) {
  if (!results.length) return 'no matching pattern found\n';
  const lines = [];
  for (const [index, result] of results.entries()) {
    lines.push(`${index + 1}. ${result.id} (${Math.round(result.score * 100)}%)`);
    lines.push(`   playbook: ${result.playbook}`);
    lines.push(`   stage: ${result.stage}`);
    if (result.hits.length) lines.push(`   hits: ${result.hits.join('; ')}`);
    if (result.hook_presets.length) lines.push(`   hook presets: ${result.hook_presets.join(', ')}`);
    if (result.first_moves.length) lines.push(`   first move: ${result.first_moves[0]}`);
  }
  return `${lines.join('\n')}\n`;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || (!args.input && !args.text)) {
    console.log(usage());
    process.exit(args.help ? 0 : 1);
  }
  const text = readInput(args);
  const results = rankPatterns(text, args.top);
  process.stdout.write(args.json ? `${JSON.stringify({ results }, null, 2)}\n` : renderText(results));
}

main();
