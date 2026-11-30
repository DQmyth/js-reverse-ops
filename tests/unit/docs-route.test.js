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
// The documents the maintainer keeps for the private workspace's own release chain (README's
// re-export section, CONTRIBUTING, PUBLISHING, RELEASE) may name the two scripts of that chain and
// nothing else that is left out. The list of what the export leaves out comes from the manifest,
// which is not exported: inside the exported bundle, scripts/ is the shipped set.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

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
const walk = (dir, skip) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
  if (skip && skip.has(ent.name)) return [];
  const file = path.join(dir, ent.name);
  return ent.isDirectory() ? walk(file, skip) : DOC_EXT.test(ent.name) ? [file] : [];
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
  for (const top of ['SKILL.md', 'README.md', 'README.en.md', 'TUTORIAL.md', 'AGENTS.md', 'AI_USAGE.md', 'CHECKLIST.md', 'SECURITY.md', 'references', 'commands', 'playbooks', 'agents', 'assets', '.github']) {
    const file = path.join(ROOT, top);
    if (!fs.existsSync(file)) continue;
    if (fs.statSync(file).isDirectory()) for (const f of walk(file)) exportedDocs.push({ file: f, to: path.relative(ROOT, f).split(path.sep).join('/') });
    else if (DOC_EXT.test(top)) exportedDocs.push({ file, to: top });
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
