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

for (const step of steps) {
  const result = spawnSync('node', [path.join(rootDir, step)], {
    cwd: path.resolve(rootDir, '..', '..'),
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    process.exit(result.status || 1);
  }
}
