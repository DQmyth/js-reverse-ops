'use strict';
// Every file of the fixture collection, cleaned by the pipeline, answers what the file it came
// from answers. All of it is cleaned into a mirror of the collection, so that a set — a bundle
// with the chunk files it loads — is compared as a set, every file of it cleaned. How a file is
// heard; the strongest answer is the one it is listed under:
//   2  the page: loaded and run by the bundle that asks for it
//                                a chunk file, loaded by script tag while a bundle of its set ran
//   1  alone: prints                run alone under plain Node: what it prints, its exit status
//      what it exports              heard of nowhere else: module-probe.js loads it and calls every
//                                   export with small inputs
//      the page, in page order      a build with a runtime chunk: the page shim runs its runtime,
//                                   then its entry, as a page's script tags would
//      the page: prints             on the page shim from its own directory, through page-probe.js
//      the page: puts something on it  the same: what it adds to the page — for a chunk file on
//                                   its own, the chunk and module ids it registers
//   0  … fails the same way          the original and the cleaned file fail alike: a weak answer
//      not loaded by require, …     (a chunk file has no page of its own; an ES module named .js)
// Compared, always: exit status, output, and the lines of the errors with the directories taken
// out. The original is heard twice where what it answers is more than its own printing; a file
// whose answers change from one run to the next (time, randomness) is not compared.
// Not compared: the script that builds the collection and the bundlers' configuration files.
// Used by tests/integration/collection-behaviour.test.js, which holds the counts from falling.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');

const exec = promisify(execFile);
// not part of a page: the script that builds the collection, a bundler's configuration file
const NOT_A_PAGE_FILE = /(?:^|\/)(?:build(?:-[a-z]+)?|[^/]*\.config)\.js$/;
// a line that reports an error: it starts with the error (a line of source that mentions one does not)
const ERROR_LINE = /^\s*(?:[A-Za-z_$]*Error\b|Cannot find module\b|page-shim:)/;
const KINDS = {
  ALONE_PRINTS: 'alone: prints',
  ALONE_FAILS: 'alone: fails the same way',
  EXPORTS: 'what it exports',
  NOT_LOADED: 'not loaded by require, the same way',
  PAGE_ORDER: 'the page, in page order',
  PAGE_PRINTS: 'the page: prints',
  PAGE_PUTS: 'the page: puts something on it',
  PAGE_FAILS: 'the page: fails the same way',
  LOADED_BY: 'the page: loaded and run by the bundle that asks for it',
};

async function mapLimit(items, limit, work) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const i = next;
      next += 1;
      if (i >= items.length) return;
      out[i] = await work(items[i], i);
    }
  }));
  return out;
}

async function runNode(args, options) {
  try {
    const r = await exec(process.execPath, args, { timeout: 20000, maxBuffer: 1 << 24, ...options });
    return { status: 0, killed: false, stdout: r.stdout, stderr: r.stderr };
  } catch (error) {
    return { status: Number.isInteger(error.code) ? error.code : null, killed: Boolean(error.killed), stdout: error.stdout || '', stderr: error.stderr || '' };
  }
}

// what a run says, without where it ran: the directories it ran from stand as <dir>
function answer(result, places) {
  const scrub = (text) => [...places].sort((a, b) => b.length - a.length).reduce((t, p) => t.split(p).join('<dir>'), String(text));
  return {
    status: result.status,
    killed: result.killed,
    stdout: scrub(result.stdout),
    notes: scrub(result.stderr).split('\n').filter((line) => ERROR_LINE.test(line)),
  };
}
const same = (a, b, places) => JSON.stringify(answer(a, places)) === JSON.stringify(answer(b, places));
const summary = (r, places) => {
  const a = answer(r, places);
  return { status: a.status, output: a.stdout.trim().split('\n')[0].slice(0, 160), note: a.notes[0] || '' };
};
const lastJson = (r) => {
  try { return JSON.parse(r.stdout.trim().split('\n').pop() || 'null'); } catch (_err) { return null; }
};

async function compareCollection({ collectionDir, tool, shim, probe, pageProbe, only = null, concurrency = 8 }) {
  const started = Date.now();
  const limit = Math.max(2, Math.min(concurrency, os.cpus().length || 4));
  const dirs = new Map();
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        walk(path.join(dir, entry.name));
      } else if (/\.(js|mjs)$/.test(entry.name)) {
        if (!dirs.has(dir)) dirs.set(dir, []);
        dirs.get(dir).push(entry.name);
      }
    }
  })(collectionDir);
  const rel = (file) => path.relative(collectionDir, file).split(path.sep).join('/');
  const result = { directories: dirs.size, files: 0, compared: {}, differs: [], notCompared: [], notWritten: [] };
  const sets = [];
  const jobs = [];
  const mirror = fs.mkdtempSync(path.join(os.tmpdir(), 'collection-cleaned-'));
  try {
    // the cleaned files stand under the module type the originals stand under: a `.js` file is an
    // ES module where the nearest package.json says so, and fails as one where it says commonjs
    // (a mirror without that file lets Node detect the syntax: the cleaned form of an ES module
    // named .js ran there while the original did not, on the first run of this comparison)
    for (let at = collectionDir; ; at = path.dirname(at)) {
      const nearest = path.join(at, 'package.json');
      if (fs.existsSync(nearest)) {
        const type = JSON.parse(fs.readFileSync(nearest, 'utf8')).type;
        if (type) fs.writeFileSync(path.join(mirror, 'package.json'), `${JSON.stringify({ type })}\n`);
        break;
      }
      if (path.dirname(at) === at) break;
    }
    // 0. a mirror of the collection, every file of it cleaned into its place
    for (const [dir, names] of dirs) {
      for (const name of names.filter((n) => NOT_A_PAGE_FILE.test(n))) {
        result.notCompared.push({ file: rel(path.join(dir, name)), why: 'builds the collection, or configures its bundler' });
      }
      const wanted = (file) => !NOT_A_PAGE_FILE.test(path.basename(file)) && (!only || only(file));
      const members = names.filter((name) => wanted(path.join(dir, name))).sort();
      if (!members.length) continue;
      const copy = path.join(mirror, rel(dir));
      fs.mkdirSync(copy, { recursive: true });
      // a file that was not selected (the `only` of a smaller run) stands in the mirror as it is,
      // so that a selected one finds what it requires or loads
      for (const name of names.filter((n) => !members.includes(n) && !NOT_A_PAGE_FILE.test(n))) fs.copyFileSync(path.join(dir, name), path.join(copy, name));
      sets.push({ dir, copy, members });
      for (const name of members) {
        result.files += 1;
        jobs.push({ dir, copy, name, file: path.join(dir, name), cleaned: path.join(copy, name), evidence: [], strength: -1, stopped: null });
      }
    }
    await mapLimit(jobs, limit, async (job) => {
      const r = await runNode([tool, job.file, job.cleaned, '--force']);
      if (r.status !== 0) result.notWritten.push(rel(job.file));
    });
    const pageRun = (dir, files) => runNode(['--require', shim, pageProbe, ...files], { env: { ...process.env, PAGE_DIR: dir } });
    const hear = (job, kind, strength, by) => {
      job.evidence.push({ kind, strength, by });
      job.strength = Math.max(job.strength, strength);
    };
    // the files a run on the page asked for by script tag were run by what asked
    const creditLoaded = (set, described, asker) => {
      for (const name of (described && Array.isArray(described.loaded) ? [...new Set(described.loaded)] : [])) {
        if (name === asker.name) continue;
        const job = jobs.find((j) => j.dir === set.dir && j.name === name);
        if (job) hear(job, KINDS.LOADED_BY, 2, rel(asker.file));
      }
    };

    // 1. alone. A file that prints is heard; one that fails may need a page — its failure is
    //    kept as a weak answer
    // nothing more is heard when a file was not written: the test stops there
    const toHear = (items) => (result.notWritten.length ? [] : items);
    await mapLimit(toHear(jobs), limit, async (job) => {
      const places = [job.dir, job.copy];
      const before = await runNode([job.file]);
      const after = await runNode([job.cleaned]);
      if (before.killed || after.killed) { job.stopped = 'does not finish when run alone'; return; }
      if (before.status === 0 && before.stdout.trim()) {
        if (same(before, after, places)) hear(job, KINDS.ALONE_PRINTS, 1);
        else result.differs.push({ file: rel(job.file), how: 'run alone', before: summary(before, places), after: summary(after, places) });
        return;
      }
      if (before.status !== 0) {
        if (same(before, after, places)) hear(job, KINDS.ALONE_FAILS, 0);
        else result.differs.push({ file: rel(job.file), how: 'run alone, it fails', before: summary(before, places), after: summary(after, places) });
      }
    });

    // 2. what it exports
    await mapLimit(toHear(jobs.filter((j) => !j.stopped)), limit, async (job) => {
      const places = [job.dir, job.copy];
      const before = await runNode([probe, job.file]);
      const again = await runNode([probe, job.file]);
      const after = await runNode([probe, job.cleaned]);
      if (before.killed || again.killed || after.killed) { job.stopped = 'does not finish when loaded'; return; }
      const described = lastJson(before);
      if (!described || !Object.keys(described).length) return;
      if (!same(before, again, places)) { job.stopped = 'its answers change from run to run when loaded'; return; }
      const notLoaded = Object.keys(described).length === 1 && 'not loaded' in described;
      if (!same(before, after, places)) result.differs.push({ file: rel(job.file), how: 'loaded as a module', before: summary(before, places), after: summary(after, places) });
      else hear(job, notLoaded ? KINDS.NOT_LOADED : KINDS.EXPORTS, notLoaded ? 0 : 1);
    });

    // 3. a build with a runtime chunk: its runtime, then its entry, on the page
    await mapLimit(toHear(sets.filter((set) => set.members.includes('runtime.js') && set.members.includes('main.js'))), limit, async (set) => {
      const names = ['runtime.js', 'main.js'];
      const places = [set.dir, set.copy];
      const label = `${rel(set.dir)}/${names.join(' + ')}`;
      const members = names.map((name) => jobs.find((j) => j.dir === set.dir && j.name === name));
      const stop = (why) => { for (const job of members) job.stopped = why; };
      const before = await pageRun(set.dir, names.map((name) => path.join(set.dir, name)));
      if (before.killed) return stop('does not finish on the page, in page order');
      if (before.status !== 0 || lastJson(before) === null) return stop(`the page run in order fails: ${summary(before, places).note || 'prints nothing'}`);
      const again = await pageRun(set.dir, names.map((name) => path.join(set.dir, name)));
      if (!same(before, again, places)) return stop('its answers change from run to run on the page');
      const after = await pageRun(set.copy, names.map((name) => path.join(set.copy, name)));
      if (after.killed) return stop('the cleaned set does not finish on the page, in page order');
      if (!same(before, after, places)) return result.differs.push({ file: label, how: KINDS.PAGE_ORDER, before: summary(before, places), after: summary(after, places) });
      for (const job of members) {
        hear(job, KINDS.PAGE_ORDER, 1);
        job.evidence[job.evidence.length - 1].label = label;
      }
      creditLoaded(set, lastJson(before), members[1]);
    });

    // 4. on the page, from its own directory: the chunk files it asks for are loaded beside it
    await mapLimit(toHear(jobs.filter((j) => j.strength < 1 && !j.stopped)), limit, async (job) => {
      const places = [job.dir, job.copy];
      const before = await pageRun(job.dir, [job.file]);
      if (before.killed) { job.stopped = 'does not finish on the page'; return; }
      const described = lastJson(before);
      if (!described) { job.stopped = 'the page probe printed no description'; return; }
      const fails = Boolean(described.failures && Object.keys(described.failures).length);
      const puts = Object.keys(described).filter((key) => key !== 'failures' && key !== 'loaded').length;
      const prints = before.stdout.trim().split('\n').length > 1;
      const after = await pageRun(job.copy, [job.cleaned]);
      if (after.killed) { job.stopped = 'the cleaned file does not finish on the page'; return; }
      if (!puts && !prints) {
        if (fails) {
          if (before.status === after.status && same(before, after, places)) hear(job, KINDS.PAGE_FAILS, 0);
          else result.differs.push({ file: rel(job.file), how: 'on the page, it fails', before: summary(before, places), after: summary(after, places) });
        }
        return;
      }
      const again = await pageRun(job.dir, [job.file]);
      if (!same(before, again, places)) { job.stopped = 'its answers change from run to run on the page'; return; }
      if (!same(before, after, places)) result.differs.push({ file: rel(job.file), how: 'on the page', before: summary(before, places), after: summary(after, places) });
      else hear(job, prints ? KINDS.PAGE_PRINTS : KINDS.PAGE_PUTS, 1);
      creditLoaded({ dir: job.dir }, described, job);
    });
  } finally {
    fs.rmSync(mirror, { recursive: true, force: true });
  }
  // what each file was compared by: its strongest answer
  for (const job of jobs) {
    if (job.stopped) { result.notCompared.push({ file: rel(job.file), why: job.stopped }); continue; }
    let best = null;
    for (const e of job.evidence) if (!best || e.strength > best.strength) best = e;
    if (!best) { result.notCompared.push({ file: rel(job.file), why: 'nothing heard: prints nothing, exports nothing, puts nothing on a page' }); continue; }
    const list = result.compared[best.kind] = result.compared[best.kind] || [];
    const name = best.label || rel(job.file) + (best.by ? ` (by ${best.by})` : '');
    if (!list.includes(name)) list.push(name);
  }
  for (const list of Object.values(result.compared)) list.sort();
  for (const list of [result.differs, result.notCompared, result.notWritten]) list.sort((a, b) => String(a.file).localeCompare(String(b.file)));
  result.seconds = Math.round((Date.now() - started) / 100) / 10;
  return result;
}

module.exports = { compareCollection, KINDS };
