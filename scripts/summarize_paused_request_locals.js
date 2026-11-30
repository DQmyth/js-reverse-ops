#!/usr/bin/env node
// summarize_paused_request_locals — render a normalized paused-frame-locals JSON as a Markdown summary of matched and verified request fields; prints it, and writes it to --output when given.
const fs = require('fs');

const USAGE = 'Usage: summarize_paused_request_locals.js <paused-frame-locals.json> [--output <paused-frame-locals.md>]';
const { help, usage: printUsage } = require('./lib/usage');
const { jsonFile, outputFile } = require('./lib/input');
function usage() {
  printUsage(USAGE, 1);
}
help(USAGE);

const args = process.argv.slice(2);
if (!args.length) usage();
const inputPath = args[0];
let outputPath = '';
for (let i = 1; i < args.length; i += 1) {
  if (args[i] === '--output') outputPath = args[++i] || '';
  else usage();
}

const data = jsonFile(inputPath);
const lines = [
  '# Paused Frame Locals Summary',
  '',
  `- source: ${data.source || 'unknown'}`,
  `- normalized locals: ${(data.summary || {}).local_count || 0}`,
  `- matched fields: ${(data.summary || {}).field_matches || 0}`,
  `- verified fields: ${((data.summary || {}).verified_fields || []).join(', ') || 'none'}`,
  '',
  '## Matched Fields',
  '',
  ...((data.matched_fields || []).length
    ? data.matched_fields.map((field) => `- ${field.field}: locals=${field.matched_locals.length}, value_matches=${field.matched_by_value.length}, verified=${field.verified}`)
    : ['- none']),
  '',
].join('\n');

if (outputPath) {
  outputFile(outputPath);
  fs.writeFileSync(outputPath, `${lines}\n`, 'utf8');
}
console.log(lines);
