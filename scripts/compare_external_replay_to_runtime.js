#!/usr/bin/env node
// compare_external_replay_to_runtime — compare method, URL, fields and status of a replay validation JSON with the runtime request in a bundle dir's evidence.json; prints match flags and parity_candidate as JSON.
const fs = require('fs');
const path = require('path');

const USAGE = 'Usage: compare_external_replay_to_runtime.js --bundle-dir <dir> --validation-json <file> [--output <file>]';
const { help, usage: printUsage } = require('./lib/usage');
const { jsonFile, outputFile } = require('./lib/input');
function usage() {
  printUsage(USAGE, 1);
}
help(USAGE);

const args = process.argv.slice(2);
if (!args.length) usage();

const options = {
  bundleDir: '',
  validationJson: '',
  output: '',
};

for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  const next = args[i + 1] || '';
  if (arg === '--bundle-dir') {
    options.bundleDir = path.resolve(next);
    i += 1;
  } else if (arg === '--validation-json') {
    options.validationJson = path.resolve(next);
    i += 1;
  } else if (arg === '--output') {
    options.output = path.resolve(next);
    i += 1;
  } else {
    usage();
  }
}
if (!options.bundleDir || !options.validationJson) usage();

const evidence = jsonFile(path.join(options.bundleDir, 'evidence.json'));
const validation = jsonFile(options.validationJson);
const runtime = evidence.runtime_evidence || {};
const request = runtime.request || {};
const replayAttempt = validation.replay_attempt || {};

function normalizeFields(fields) {
  return [...new Set((fields || []).filter(Boolean))].sort();
}

function equalArray(a, b) {
  return JSON.stringify(normalizeFields(a)) === JSON.stringify(normalizeFields(b));
}

const result = {
  bundle_dir: options.bundleDir,
  validation_json: options.validationJson,
  runtime_reference: {
    method: request.method || null,
    url: request.url || null,
    fields: normalizeFields(request.fields || []),
    status: request.status == null ? null : request.status,
  },
  replay_reference: {
    method: replayAttempt.request_method || null,
    url: replayAttempt.request_url || null,
    fields: normalizeFields(replayAttempt.request_fields || []),
    status: replayAttempt.response_status == null ? null : replayAttempt.response_status,
  },
  comparison: {
    method_match: (request.method || null) === (replayAttempt.request_method || null),
    url_match: (request.url || null) === (replayAttempt.request_url || null),
    field_match: equalArray(request.fields || [], replayAttempt.request_fields || []),
    status_match: request.status == null ? null : request.status === replayAttempt.response_status,
  },
};

result.parity_candidate = Boolean(
  result.comparison.method_match &&
  result.comparison.url_match &&
  result.comparison.field_match
);

if (options.output) {
  outputFile(options.output);
  fs.writeFileSync(options.output, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
}
console.log(JSON.stringify(result, null, 2));
