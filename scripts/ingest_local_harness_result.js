#!/usr/bin/env node
// ingest_local_harness_result — run ingest_external_challenge_success.js on a bundle directory with a local-harness result JSON as --success-json; forwards its stdout, or on failure its output and exit status.
const childProcess = require('child_process');
const path = require('path');

const USAGE = 'Usage: ingest_local_harness_result.js --bundle-dir <dir> --result-json <file>';
const { help, usage: printUsage } = require('./lib/usage');
const { inputDir, isFile } = require('./lib/input');
function usage() {
  printUsage(USAGE, 1);
}
help(USAGE);

const args = process.argv.slice(2);
if (!args.length) usage();

const options = {
  bundleDir: '',
  resultJson: '',
};

for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  const next = args[i + 1] || '';
  if (arg === '--bundle-dir') {
    options.bundleDir = path.resolve(next);
    i += 1;
  } else if (arg === '--result-json') {
    options.resultJson = path.resolve(next);
    i += 1;
  } else {
    usage();
  }
}
inputDir(options.bundleDir, 'the bundle directory (--bundle-dir)');


if (!options.bundleDir || !options.resultJson) usage();

// a result that is not a file (not there, a directory) is said, not a stack trace from the copy (v1.10.1)
isFile(options.resultJson, 'the result record (--result-json)');

const ingestScript = path.resolve(__dirname, 'ingest_external_challenge_success.js');
const result = childProcess.spawnSync(
  process.execPath,
  [ingestScript, '--bundle-dir', options.bundleDir, '--success-json', options.resultJson],
  { encoding: 'utf8' }
);

if (result.status !== 0) {
  process.stderr.write(result.stderr || result.stdout || 'ingest_local_harness_result failed\n');
  process.exit(result.status || 1);
}

process.stdout.write(result.stdout || '');
