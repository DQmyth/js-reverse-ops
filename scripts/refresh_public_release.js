#!/usr/bin/env node
// refresh_public_release — takes no options; reruns the router-docs, script-catalog and skill-export generators in order, and exits with the first failing step's status.

const { spawnSync } = require('child_process');
const path = require('path');

const USAGE = 'Usage: refresh_public_release.js   (takes no options) — runs generate_public_router_docs.js, generate_scripts_catalog.js and export_public_skill.js, in that order';
const { help } = require('./lib/usage');
help(USAGE);

const rootDir = path.resolve(__dirname, '..');

const steps = [
  'scripts/generate_public_router_docs.js',
  'scripts/generate_scripts_catalog.js',
  'scripts/export_public_skill.js',
];

// said before anything runs (v1.10.2): the exporter is the private workspace's and stays there; the
// public bundle carries this script without it
const fs = require('fs');
const missing = steps.filter((step) => !fs.existsSync(path.join(rootDir, step)));
if (missing.length) {
  console.error(`refresh_public_release: ${missing.join(', ')} — not in this copy of the skill. It is the private workspace's export chain (the exporter and the export manifest stay in the workspace); the public bundle does not carry it`);
  process.exit(2);
}

for (const step of steps) {
  const result = spawnSync('node', [path.join(rootDir, step)], {
    cwd: path.resolve(rootDir, '..', '..'),
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    process.exit(result.status || 1);
  }
}
