'use strict';
// What a script was given on its command line, read — or refused in one sentence on stderr with
// exit 2. A path that does not exist, a directory where a file was meant, a file that is not text
// or not JSON (or JSON of another shape: `null`, a number, a file of another kind where a module
// graph was meant — v1.10.2), an output file whose directory is not there: each was answered by a stack trace
// from a good many scripts until v1.10.1 (41 of the 143 probed, on a path that did not exist), and
// by 24 with a report and exit 0 — a plan for a target that was not there. tests/unit/
// scripts-bad-input.test.js holds every script to the one answer.
// The functions named here end the program when they refuse; a script that means to answer such a
// case itself reads with fs and checks what it gets.
const fs = require('fs');
const path = require('path');
const { usage } = require('./usage');

const name = () => path.basename(process.argv[1] || 'script');
// `cannot read` and `cannot write`: what the scripts that already said so in their own words said
// (`inspect_obfuscation_family: cannot read <file> — …`), kept so that what held before holds
const refuseRead = (file, why) => usage(`${name()}: cannot read ${file} — ${why}`, 2);
const refuseWrite = (file, why) => usage(`${name()}: cannot write ${file} — ${why}`, 2);

// what a file is, before it is read: it has to be there, and to be a file
function isFile(file, what = 'the input') {
  let stat;
  try {
    stat = fs.statSync(file);
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') refuseRead(file, `it does not exist (given as ${what})`);
    refuseRead(file, err.message);
  }
  if (stat.isDirectory()) refuseRead(file, `it is a directory, and ${what} is a file`);
  if (!stat.isFile()) refuseRead(file, `it is not a regular file`);
  return true;
}

// NUL bytes in the first 8 KB: a binary file, or UTF-16 — not the text a script here reads
function looksBinary(buffer) {
  return buffer.subarray(0, 8192).includes(0);
}

// the text of a file, as UTF-8
function textFile(file, what = 'the input') {
  isFile(file, what);
  let buffer;
  try {
    buffer = fs.readFileSync(file);
  } catch (err) {
    // there, and still not to be read: permission, a file that went away between the two calls
    refuseRead(file, err.message);
  }
  if (looksBinary(buffer)) refuseRead(file, 'it is not a text file (NUL bytes in its first 8 KB: a binary file, or UTF-16)');
  return buffer.toString('utf8');
}

// the JSON of a file: an empty file is not JSON, nor is one that stops half-way — nor is one whose
// whole content is `null`, a number, a string or a boolean: a record, an evidence file, a graph
// holds an object or an array. (Until v1.10.2 only the first two were refused, and of 42 scripts
// asked for a JSON file that held `null`, 39 went on to read a property of it: a stack trace.)
// A script that means to take any JSON reads it with textFile and JSON.parse
function jsonFile(file, what = 'the input') {
  const text = textFile(file, what);
  let value;
  try {
    value = JSON.parse(text);
  } catch (err) {
    if (text.trim() === '') refuseRead(file, 'it is empty, and JSON was expected');
    // (the parser quotes the text it stopped at, line breaks included: one sentence, one line)
    refuseRead(file, `it is not JSON (${err.message.replace(/\s+/g, ' ').slice(0, 160)})`);
  }
  if (value === null) refuseRead(file, `it is JSON, but \`null\` — ${what} holds an object or an array`);
  if (typeof value !== 'object') refuseRead(file, `it is JSON, but ${value === undefined ? 'undefined' : typeof value === 'number' ? `the number ${value}` : `a ${typeof value}`} — ${what} holds an object or an array`);
  return value;
}

// the top-ranked module of a module graph — what trace_module_graph.js --json writes, and what the
// tools that take `<input.js-or-graph.json>` start from. A JSON file that is not such a graph (an
// evidence file given for one, an array) or a graph that ranks nothing is refused: until v1.10.2
// six tools threw `No likely_request_modules found in graph JSON` at it, and a `null` or an array
// of another kind ended in a TypeError
function graphTopModule(file, what = 'the input') {
  const graph = jsonFile(file, what);
  if (!Array.isArray(graph.likely_request_modules) || !('entries' in graph)) {
    refuseRead(file, `it is JSON, but not a module graph — trace_module_graph.js --json writes one (${what} is read as a graph by its name)`);
  }
  if (!graph.likely_request_modules.length) refuseRead(file, 'it is a module graph that ranks no module — nothing in it was found to ask for a request');
  return graph.likely_request_modules[0];
}

// a file a script writes: its directory has to exist — the file is not written, and nothing is
// said to be done, where it does not
function outputFile(file) {
  const dir = path.dirname(path.resolve(file));
  if (!fs.existsSync(dir)) refuseWrite(file, `the directory it would be written to is not there (${dir})`);
  else if (!fs.statSync(dir).isDirectory()) refuseWrite(file, `${dir} is a file, not a directory`);
  return file;
}

// anything that is there — a file or a directory — when a script takes either
function inputPath(file, what = 'the input') {
  try {
    fs.statSync(file);
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') refuseRead(file, `it does not exist (given as ${what})`);
    refuseRead(file, err.message);
  }
  return file;
}

// a target of the planner scripts: a URL, a file, or the name of a task ("login sign"). A URL is
// left alone. A file is looked for as given, from the working directory, then from the skill's
// root and its public/ (as the planner scripts resolve one), and has to be text. A name that
// reads like a path — absolute, or with a directory in it, or with a file's ending — and is not
// there is refused (until v1.10.1 it was planned for like a name, and run directories were made)
function pathOrLabel(target, what = 'the target') {
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return target;
  const root = path.resolve(__dirname, '..', '..');
  const candidates = path.isAbsolute(target) ? [target] : [path.resolve(target), path.resolve(root, target), path.resolve(root, 'public', target)];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (found) {
    let stat;
    try { stat = fs.statSync(found); } catch (err) { stat = null; }
    // and when it is a file, it is text: a binary target was planned for like a program
    if (stat && stat.isFile()) {
      const fd = fs.openSync(found, 'r');
      const head = Buffer.alloc(8192);
      const read = fs.readSync(fd, head, 0, 8192, 0);
      fs.closeSync(fd);
      if (looksBinary(head.subarray(0, read))) refuseRead(found, 'it is not a text file (NUL bytes in its first 8 KB: a binary file, or UTF-16)');
    }
    return found;
  }
  if (path.isAbsolute(target) || /[/\\]/.test(target) || /\.(?:js|mjs|cjs|ts|json|html?|har|txt|md|wasm|map|py)$/i.test(target)) {
    refuseRead(target, `it does not exist (given as ${what}; looked for it as given, and from ${root})`);
  }
  return target;
}

// a directory a script reads from
function inputDir(dir) {
  let stat;
  try {
    stat = fs.statSync(dir);
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') refuseRead(dir, 'it does not exist');
    refuseRead(dir, err.message);
  }
  if (!stat.isDirectory()) refuseRead(dir, 'it is not a directory');
  return dir;
}

module.exports = { isFile, textFile, jsonFile, graphTopModule, outputFile, inputDir, inputPath, pathOrLabel, looksBinary };
