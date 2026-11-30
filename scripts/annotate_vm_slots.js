#!/usr/bin/env node
// annotate_vm_slots — insert a SLOT comment before every occurrence of each bootstrap slot expression in a labeled script, using a simulate_vm_slots.js JSON; writes the annotated file to --output, else prints it.
const fs = require('fs');

const USAGE = 'Usage: annotate_vm_slots.js <labeled.js> <slot-simulation.json> [--output <annotated.js>]';
const { help, usage: printUsage } = require('./lib/usage');
const { jsonFile, outputFile, textFile } = require('./lib/input');
function usage() {
  printUsage(USAGE, 1);
}
help(USAGE);

if (process.argv.length < 4) usage();

const args = process.argv.slice(2);
const sourcePath = args[0];
const slotPath = args[1];
let outputPath = '';

for (let i = 2; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === '--output') outputPath = args[++i] || '';
  else usage();
}

const source = textFile(sourcePath);
const slotData = jsonFile(slotPath);
const slotState = slotData.slot_state || [];

let annotated = source;
for (const slot of slotState.slice().sort((a, b) => (b.expression || '').length - (a.expression || '').length)) {
  if (!slot.expression || !slot.label) continue;
  const comment = `/* SLOT ${slot.index}: ${slot.label} => ${slot.state.resolved_value} */ `;
  annotated = annotated.split(slot.expression).join(`${comment}${slot.expression}`);
}

const header = [
  '/*',
  ' VM slot annotation artifact',
  ` Source: ${sourcePath}`,
  ` Slot model: ${slotPath}`,
  ' Slots:',
  ...slotState.map((slot) => `  [${slot.index}] ${slot.label} => ${slot.state.resolved_value}`),
  '*/',
  ''
].join('\n');

const result = `${header}${annotated}`;

if (outputPath) {
  outputFile(outputPath);
  fs.writeFileSync(outputPath, result);
  process.stdout.write(`${JSON.stringify({ source: sourcePath, slots: slotState.length, output: outputPath }, null, 2)}\n`);
} else {
  process.stdout.write(result);
}
