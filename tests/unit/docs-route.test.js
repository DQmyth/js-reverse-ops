'use strict';
// What a document of this bundle tells the reader to run has to be in the bundle the reader gets.
// Until v1.10.2 that was not so: 30 commands in eight reference documents were written with the
// private workspace's layout (`skills/js-reverse-ops/scripts/…`), which is nothing at all in a
// clone; three reference documents and the tutorial routed to four scripts the export leaves out
// on purpose (they hold what belongs to the private workspace); one task-lane model named a fifth.
// Nothing had ever looked: the link test held only SKILL.md to its own files.
//   1. every `scripts/<name>` a user-facing document names is carried by the export
//   2. no user-facing document writes a command in the private workspace's layout
//   3. every script an exported script names is carried by the export
//   4. an option a document writes after a script's name is one that script's own --help names
// The documents the maintainer keeps for the private workspace's own release chain (README's
// re-export section, CONTRIBUTING, PUBLISHING, RELEASE) may name the two scripts of that chain and
// nothing else that is left out. The list of what the export leaves out comes from the manifest,
// which is not exported: inside the exported bundle, scripts/ is the shipped set.
// Rule 4 came in v1.11.3. v1.11.0 told the reader, in nine documents of the bundle and in the
// script's own header, to run scripts/verify_execution_engine.py with the spelling the runner
// takes for an engine — an option the verifier answers with `unknown option`, exit 2 (it takes the
// engine as its one positional argument). Every test was green: a test starts a script as it is,
// and nothing had ever started one as a document says to.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const MANIFEST = path.join(ROOT, 'assets', 'public-export-manifest.json');
const SCRIPT_NAME = /\bscripts\/([\w.-]+\.(?:js|py|sh))\b/g;
const PRIVATE_LAYOUT = /skills\/[\w-]+\/scripts\//;
const DOC_EXT = /\.(?:md|yaml|yml|json|txt)$/;
// the maintainers' documents, and the one chain of the private workspace they may describe
const MAINTAINER = new Set(['README.md', 'CONTRIBUTING.md', 'PUBLISHING.md', 'RELEASE.md']);
const PRIVATE_CHAIN = new Set(['export_public_skill.js', 'refresh_public_release.js']);
// a script of the bundle that names a script the export leaves out, and why
const SCRIPT_EXCEPTIONS = new Set(['refresh_public_release.js', 'make_release.sh']);

const manifest = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : null;
const leftOut = new Set();
if (manifest) {
  for (const name of manifest.skippedScriptFiles || []) leftOut.add(path.basename(name));
  for (const dir of manifest.copyDirectories || []) if (dir.from === 'scripts') for (const n of [...(dir.skipFiles || []), ...(dir.skipNames || [])]) leftOut.add(n);
}
const carriedBy = (name) => !leftOut.has(name) && (fs.existsSync(path.join(ROOT, 'scripts', name)) || fs.existsSync(path.join(ROOT, 'public', 'scripts', name)));

// the documents the export carries: from the manifest where there is one, the tree itself in the bundle
const walk = (dir, skip, ext = DOC_EXT) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
  if (skip && skip.has(ent.name)) return [];
  const file = path.join(dir, ent.name);
  return ent.isDirectory() ? walk(file, skip, ext) : ext.test(ent.name) ? [file] : [];
}) : []);
const exportedDocs = [];
if (manifest) {
  for (const file of manifest.copyFiles || []) if (fs.existsSync(path.join(ROOT, file.from)) && DOC_EXT.test(file.from)) exportedDocs.push({ file: path.join(ROOT, file.from), to: file.to });
  for (const dir of manifest.copyDirectories || []) {
    if (!fs.existsSync(path.join(ROOT, dir.from))) continue;
    const skip = new Set([...(dir.skipFiles || []), ...(dir.skipNames || [])]);
    for (const file of walk(path.join(ROOT, dir.from), skip)) exportedDocs.push({ file, to: path.posix.join(dir.to, path.relative(path.join(ROOT, dir.from), file).split(path.sep).join('/')) });
  }
} else {
  // every document at the root (the changelog among them, since v1.11.3: rule 4 reads it too), and
  // the directories the bundle keeps them in
  const DIRS = ['references', 'commands', 'playbooks', 'agents', 'assets', '.github'];
  for (const ent of fs.readdirSync(ROOT, { withFileTypes: true })) {
    const file = path.join(ROOT, ent.name);
    if (ent.isDirectory()) {
      if (DIRS.includes(ent.name)) for (const f of walk(file)) exportedDocs.push({ file: f, to: path.relative(ROOT, f).split(path.sep).join('/') });
    } else if (DOC_EXT.test(ent.name)) exportedDocs.push({ file, to: ent.name });
  }
}
// what is left out is not in the exported bundle's evidence file as a path to run: that file
// names scripts; documents route to them
const text = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch (err) { return ''; } };
const isMaintainer = (to) => MAINTAINER.has(to);

test('docs route: every script a document names is carried by the export', () => {
  assert.ok(exportedDocs.length > 40, `${exportedDocs.length} exported documents read`);
  const problems = [];
  for (const { file, to } of exportedDocs) {
    if (/^tests\//.test(to) || /script-evidence\.json$/.test(to) || /CHANGELOG\.md$/.test(to)) continue;
    const body = text(file);
    for (const m of body.matchAll(SCRIPT_NAME)) {
      const name = m[1];
      if (carriedBy(name)) continue;
      if (isMaintainer(to) && PRIVATE_CHAIN.has(name)) continue;
      problems.push(`${to} names scripts/${name}, which the export leaves out`);
    }
  }
  assert.deepStrictEqual([...new Set(problems)], []);
});

test('docs route: no user-facing document writes a command in the private workspace\'s layout', () => {
  const problems = [];
  for (const { file, to } of exportedDocs) {
    if (isMaintainer(to) || /^tests\//.test(to) || /CHANGELOG\.md$/.test(to) || !/\.md$/.test(to)) continue;
    if (PRIVATE_LAYOUT.test(text(file))) problems.push(to);
  }
  assert.deepStrictEqual(problems, []);
});

test('docs route: every script an exported script names is carried by the export', () => {
  const problems = [];
  for (const name of fs.readdirSync(path.join(ROOT, 'scripts')).filter((n) => /\.(js|py|sh)$/.test(n) && !leftOut.has(n))) {
    if (!carriedBy(name) || SCRIPT_EXCEPTIONS.has(name)) continue;
    const body = text(path.join(ROOT, 'scripts', name));
    for (const m of body.matchAll(/['"`]scripts\/([\w.-]+\.(?:js|py|sh))['"`]/g)) {
      // a template literal's `${…}` is not a script; one built from a name is not looked for here
      if (!carriedBy(m[1])) problems.push(`scripts/${name} names scripts/${m[1]}`);
    }
  }
  assert.deepStrictEqual([...new Set(problems)], []);
});

test('docs route: the test says so — a document that names a script the export leaves out is reported', () => {
  const names = [...exportedDocs].filter(({ to }) => !isMaintainer(to)).length;
  assert.ok(names > 40);
  // the rule itself, on a stand-in: in the workspace the manifest's list decides, in the exported
  // bundle the file's absence — either way this one is not carried
  const standIn = 'run `node scripts/export_public_skill.js` to export';
  assert.ok(carriedBy('trace_module_graph.js') && !carriedBy('export_public_skill.js'), 'what the bundle carries is told the same way in both copies');
  const named = [...standIn.matchAll(SCRIPT_NAME)].map((m) => m[1]).filter((n) => !carriedBy(n));
  assert.deepStrictEqual(named, ['export_public_skill.js']);
});

// SECURITY.md names, since v1.10.2, the scripts that run code in a context. A new script that
// does has to be named there: the two are held to each other
test('docs route: every script that runs code in a context is named in SECURITY.md', () => {
  // SECURITY.md is the bundle's root file; in the workspace it waits in public/ for the export
  const securityFile = fs.existsSync(path.join(ROOT, 'SECURITY.md')) ? path.join(ROOT, 'SECURITY.md') : path.join(ROOT, 'public', 'SECURITY.md');
  const security = fs.readFileSync(securityFile, 'utf8');
  assert.ok(/不是安全边界/.test(security) && /isolated-vm/.test(security), 'SECURITY.md says what the tools execute');
  const missing = [];
  for (const name of fs.readdirSync(path.join(ROOT, 'scripts')).filter((n) => n.endsWith('.js') && !leftOut.has(n))) {
    const body = text(path.join(ROOT, 'scripts', name));
    if (/\bvm\.(?:runInContext|runInNewContext|runInThisContext|runScript|compileFunction)\(|\bvm\.Script\([^)]*\)\.run(In\w*)?\(/.test(body) && !/isolated-vm/.test(body) && !security.includes(`\`${name}\``)) missing.push(name);
  }
  assert.deepStrictEqual(missing, [], `these scripts run code in a context and are not named in SECURITY.md: ${missing.join(', ')}`);
});

// Rule 4. The documents, and the scripts' and tests' own text, are read for a script's name
// followed on the line by options; each script so written is started for its --help once, and every
// option written after its name has to be one that --help names. A script whose --help names no
// option hands its line to what it calls — jsro.js takes a command word, and the options written
// after it are the command's — and is listed here instead of being asked.
const SOURCE_EXT = /\.(?:js|py|sh)$/;
const OPTION = /^--[A-Za-z][\w-]*/;
// where a command on a line ends and prose begins again
const STOPS = ['`', '|', ';', ')', "'", '"', '{', '}'];
const NOT_SOURCE = new Set(['node_modules', '__pycache__', 'fixtures']);
const PASSES_ITS_LINE_ON = new Set(['jsro.js']);
const relative = (file) => path.relative(ROOT, file).split(path.sep).join('/');
const sources = [path.join(ROOT, 'scripts'), path.join(ROOT, 'public', 'scripts'), path.join(ROOT, 'tests')]
  .flatMap((dir) => walk(dir, new Set([...leftOut, ...NOT_SOURCE]), SOURCE_EXT));
// script name -> option -> where it is written
const writtenOptions = new Map();
const commandsOn = (body, label, into) => {
  body.split('\n').forEach((row, index) => {
    // a command inside a JSON string carries its line breaks as two characters
    row.split('\\n').forEach((line) => {
      for (const m of line.matchAll(SCRIPT_NAME)) {
        const rest = line.slice(m.index + m[0].length);
        // the command ends where prose begins again, and where the line names the next script
        // under scripts/. (What a line then says of some other file — a helper under tests/ — is
        // read as the first command's: one command to a span keeps a line true to both readings.)
        let end = rest.search(/scripts\//);
        if (end < 0) end = rest.length;
        for (const stop of STOPS) {
          const k = rest.indexOf(stop);
          if (k >= 0 && k < end) end = k;
        }
        for (const token of rest.slice(0, end).split(/[ \t]+/)) {
          const option = OPTION.exec(token);
          if (!option) continue;
          const options = into.get(m[1]) || new Map();
          const places = options.get(option[0]) || new Set();
          places.add(`${label}:${index + 1}`);
          options.set(option[0], places);
          into.set(m[1], options);
        }
      }
    });
  });
  return into;
};
for (const { file, to } of exportedDocs) commandsOn(text(file), to, writtenOptions);
for (const file of sources) commandsOn(text(file), relative(file), writtenOptions);

const hasPython = spawnSync('python3', ['-c', 'pass']).status === 0;
// script name -> the options its --help names; null where python3 is not here to ask a .py; { error } where it did not answer
const helpNames = new Map();
const askedForHelp = (name, file) => {
  if (helpNames.has(name)) return helpNames.get(name);
  const command = /\.js$/.test(name) ? [process.execPath, file] : /\.py$/.test(name) ? ['python3', file] : ['bash', file];
  let answer = null;
  if (command[0] !== 'python3' || hasPython) {
    // a start for the usage only (marked, as the evidence recorder expects of a probe) in the tree's directory
    const run = spawnSync(command[0], [...command.slice(1), '--help'], { cwd: ROOT, encoding: 'utf8', timeout: 60000, maxBuffer: 1 << 22, env: { ...process.env, JSRO_EVIDENCE_PROBE: 'docs-route' } });
    answer = run.status === 0 ? new Set(`${run.stdout}${run.stderr}`.match(/--[A-Za-z][\w-]*/g) || []) : { error: (run.stderr || run.stdout || '').trim().split('\n').pop() || `signal ${run.signal}` };
  }
  helpNames.set(name, answer);
  return answer;
};

test('docs route: an option a document writes after a script\'s name is one the script\'s own --help names', (t) => {
  // the reading itself, on a stand-in (joined here, so that this file does not itself say it):
  // options after a name, one given with a value, the command ending where prose begins again
  const standIn = commandsOn(['run `node scripts/', 'trace_module_graph.js --json --nope=out.json` then', '\nsee `python3 scripts/', 'cf_fetch_with_clearance.py --x`'].join(''), 'stand-in', new Map());
  assert.deepStrictEqual([...standIn].map(([name, options]) => [name, [...options.keys()]]), [['trace_module_graph.js', ['--json', '--nope']], ['cf_fetch_with_clearance.py', ['--x']]]);
  assert.ok(writtenOptions.size > 40, `${writtenOptions.size} scripts are written with an option`);
  const problems = [];
  const notAsked = [];
  for (const [name, options] of [...writtenOptions.entries()].sort()) {
    if (!carriedBy(name) || PASSES_ITS_LINE_ON.has(name)) continue;
    const file = [path.join(ROOT, 'scripts', name), path.join(ROOT, 'public', 'scripts', name)].find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
    const named = askedForHelp(name, file);
    if (named === null) { notAsked.push(`${name} (python3 is not here)`); continue; }
    if (!(named instanceof Set)) { problems.push(`scripts/${name}: its --help did not answer with exit 0 — ${named.error}`); continue; }
    for (const [option, places] of options) {
      if (named.has(option)) continue;
      const where = [...places].sort();
      problems.push(`${where[0]} writes scripts/${name} with ${option}, which its --help does not name` + (where.length > 1 ? ` (${where.length - 1} more)` : ''));
    }
  }
  if (notAsked.length) t.diagnostic(`not asked: ${[...new Set(notAsked)].sort().join(', ')}`);
  assert.deepStrictEqual(problems, []);
});
