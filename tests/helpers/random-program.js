'use strict';
// Differential fuzzing of run_ast_pipeline.js: random small programs built from the constructs its
// passes touch — one-line functions (proxies), const tables and writes to them, sequences in every
// kind of statement list, flattened switch loops in every shape, constants with edge values, and
// unique comments in many positions. For each program: run it, clean it, run the cleaned file, and
// require the same exit status and the same stdout; require every unique comment to appear exactly
// once in the cleaned file; require the tool to finish quickly.
// Shared by tests/property/pipeline-behaviour.test.js (a fixed range of seeds, on every test run)
// and by the standalone runner that swept thousands of programs during the 1.9.7 review.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');


// generate(seed) → { text, comments }: a program of one seed, and how many unique comments it holds.
// Every edge function is called through `done(...)`, an error it throws included, and the program
// prints one line at the end: `out.join("|")`.

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generate(seed) {
  const r = rng(seed);
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const chance = (p) => r() < p;
  let commentId = 0;
  const comment = () => { commentId += 1; return chance(0.5) ? `/* c${commentId} */` : `// c${commentId}`; };
  const lead = (line, indent = '') => (chance(0.3) ? `${indent}${comment()}\n` : '') + indent + line;
  const out = [];
  const body = [];
  const names = ['a', 'b', 'c', 'p', 'q'];

  // ---- header
  if (chance(0.5)) out.push(lead('"use strict";'));
  out.push(lead('let out = [];'));
  out.push(lead('const done = (v) => { out.push(String(v)); };'));

  // ---- proxies
  const proxies = [];
  const proxyCount = 2 + Math.floor(r() * 4);
  const fnNames = ['f0', 'f1', 'f2', 'f3', 'f4', 'f5'];
  for (let i = 0; i < proxyCount; i += 1) {
    const name = fnNames[i];
    const params = names.slice(0, 1 + Math.floor(r() * 3)).map((n) => (chance(0.5) ? n : pick(names)));
    const free = chance(0.5);
    const kind = pick(['arith', 'interleaveFree', 'interleaveCall', 'logical', 'callOther', 'member', 'dup', 'zero', 'doubleOwn']);
    const names_ = chance(0.5) ? ['a', 'a'] : params; // sometimes the parameter list repeats a name (keep valid: use distinct)
    const ps = [...new Set(params)];
    while (ps.length < 1) ps.push('a');
    const a = ps[0];
    const b = ps[1] || a;
    let expr;
    if (kind === 'arith') expr = chance(0.5) ? `${a} + 2 * ${b}` : `${a} - ${b} + 1`;
    else if (kind === 'interleaveFree') expr = chance(0.5) ? `${a} + free + ${b}` : `free + ${a} * ${b}`;
    else if (kind === 'interleaveCall') expr = `${a} + bump() + ${b}`;
    else if (kind === 'logical') expr = pick([`${a} && ${b}`, `${a} || ${b}`, `${a} ?? ${b}`, `${a} ?? ${b} ?? free`]);
    else if (kind === 'callOther' && proxies.length) expr = chance(0.5) ? `${pick(proxies)}(${a}, ${b})` : `${pick(proxies)}(${a}, ${a})`;
    else if (kind === 'member') expr = chance(0.5) ? `${a}.len` : `${a}.first.x`;
    else if (kind === 'dup') expr = `${a} + ${a}`;
    else if (kind === 'zero') expr = '7';
    else expr = `${a} + ${b} + ${a}`;
    // a body using a parameter twice is left alone by the pass: still fine to generate
    const usesA = (expr.match(new RegExp(`\\b${a}\\b`, 'g')) || []).length;
    if (kind !== 'dup' && kind !== 'doubleOwn' && kind !== 'callOther' && usesA > 1) expr = `${a} + ${b} + 1`;
    proxies.push(name);
    body.push(lead(`function ${name}(${[...new Set(ps)].join(', ')}) { return ${expr}; }`));
  }
  // helpers the proxies and the call sites use (always declared: call sites use them too)
  body.push(lead('let a = 10, b = 20, c = 30, free = 3, counter = 0;'));
  body.push(lead('function bump() { counter += 1; return 1; }'));
  body.push(lead('const arr = [1, 2];', ''));
  // shadowing functions
  if (chance(0.5)) body.push(lead(`function shadow(a) { function ${pick(proxies)}(a) { return a * 2; } return ${pick(proxies)}(4); }`));
  // call sites
  const argsPool = ['1', '"s"', 'a', 'b', '(a + b)', 'bump()', 'free', 'true', 'null', 'undefined', '...arr', '[a, b]', '{ k: a }', '(free = 9)', '"5"', 'a'];
  const calls = 2 + Math.floor(r() * 5);
  for (let i = 0; i < calls; i += 1) {
    const fn = pick(proxies);
    const arity = 0 + Math.max(1, (body.find((l) => l.includes(`function ${fn}(`)) || '').split(new RegExp(`function ${fn}\\(`))[1].split(')')[0].split(',').filter(Boolean).length);
    const n = Math.max(0, arity + Math.floor(r() * 3) - 1);
    const args = [];
    for (let k = 0; k < n; k += 1) args.push(pick(argsPool));
    body.push(lead(`done(${fn}(${args.join(', ')}));`));
  }
  if (body.some((l) => /counter/.test(l)) && chance(0.7)) body.push(lead('done(counter);'));

  // ---- tables and writes to them
  if (chance(0.8)) {
    body.push(lead('const T = ["alpha", "beta", "gamma"];'));
    body.push(lead('const M = { s: "str", n: 3, flag: true, zero: 0, obj: { deep: 1 }, list: [1, 2], nil: null };'));
    const uses = pick([
      'done([T[1], T[2], T[3], T[9]].join(","));',
      'done([M.s, M.n, M["flag"], M.zero, String(M.nil), JSON.stringify(M.obj), M.list.join("")].join(","));',
      'let j = 1; done(T[j] + T[0] + T[5]);',
      'done(T[0] + M["n"] + M["list"].length);',
    ]);
    body.push(lead(uses));
    const writes = pick([
      'const U = ["x"]; U[0] = "y"; done(U[0] + U[1]);',
      'const N = { k: 1 }; N.k = 2; done(N.k + N.missing);',
      'let V = ["u"]; V = ["v"]; V.push("w"); done(V.join(""));',
      'const W = { a: 1 }; const key = "a"; W[key] = 5; done(W.a);',
      'const X = { p: 1, q: 2 }; [X.p] = [7]; ({ q: X.q } = { q: 8 }); delete X.q; done(X.p + X.q);',
      'const Y = { z: 1 }; for (Y.z of [4]) {} done(Y.z);',
      'function t(T) { return T[0]; } done(t(["shadow"]) + T[0]);',
      'const Z = { c: 1 }; Z.c++; done(Z.c--); done(Z.c);',
      'none',
    ]);
    if (writes !== 'none') body.push(lead(writes));
  }

  // ---- sequences in every kind of statement list
  if (chance(0.8)) {
    body.push(lead('let s = 0; const tick = (v) => { s += v; return v; };'));
    const shapes = [
      'tick(1), tick(2), s += 100;',
      'function seqf() { tick(3), tick(4), s += 200; return s; } done(seqf());',
      'for (let i = 0; i < 1; i++) { tick(5), tick(6); }',
      'for (let i = 0; i < 1; i++) tick(7), tick(8);',
      'for (tick(9), tick(10); s < 0;) {}',
      'switch (1) { case 1: tick(11), tick(12); break; default: tick(13), tick(14); }',
      'try { tick(15), tick(16); } catch (e) { tick(17), tick(18); } finally { tick(19), tick(20); }',
      'label: { tick(21), tick(22); }',
      'if (1) tick(23), tick(24);',
      'do tick(25), tick(26); while (false);',
      'while (tick(27), tick(28), false) tick(29), tick(30);',
      'class K { static { tick(31), tick(32); } m() { tick(33), tick(34); } } new K().m();',
      'done((tick(35), tick(36), s));',
    ];
    const n = 2 + Math.floor(r() * 4);
    // a class is declared once: the shape that declares one is not drawn a second time (seed 63
    // drew it twice and wrote `class K` twice — a file Node refuses, and the pipeline with it)
    let classDrawn = false;
    for (let i = 0; i < n; i += 1) {
      let shape = pick(shapes);
      if (classDrawn && shape.startsWith('class K')) shape = pick(shapes.filter((one) => !one.startsWith('class K')));
      if (shape.startsWith('class K')) classDrawn = true;
      body.push(lead(shape));
    }
    body.push(lead('done(s);'));
  }

  // ---- flattened switch loops
  if (chance(0.8)) {
    const keys = chance(0.5) ? ['"a"', '"b"', '"c"'] : ['0', '1', '2'];
    const kind = pick(['straight', 'conditional', 'breakInside', 'cycle', 'readAfter', 'twoDeclarators', 'withDefault', 'letState', 'earlyReturn', 'continueInside', 'continueOutside', 'nestedLoopInside', 'declInCases']);
    const k0 = keys[0];
    // the log first, so that the declaration of the state is the statement right before the loop
    const decl = kind === 'twoDeclarators' ? `var state = ${k0}, log = []` : kind === 'letState' ? `let state = ${k0}` : `var state = ${k0}`;
    const k = (i) => keys[Math.min(i, keys.length - 1)];
    let loop;
    if (kind === 'straight') {
      loop = `while (true) { switch (state) {\n  case ${k(0)}: log.push("A"); state = ${k(1)}; break;\n  case ${k(1)}: log.push("B"); state = ${k(2)}; break;\n  case ${k(2)}: log.push("C"); return log.join("");\n} }`;
    } else if (kind === 'conditional') {
      loop = `while (true) { switch (state) {\n  case ${k(0)}: log.push("A"); if (log.length > 1) { state = ${k(2)}; } else { state = ${k(1)}; } break;\n  case ${k(1)}: log.push("B"); state = ${k(0)}; break;\n  case ${k(2)}: log.push("C"); return log.join("");\n} }`;
    } else if (kind === 'breakInside') {
      loop = `while (true) { switch (state) {\n  case ${k(0)}: log.push("A"); state = ${k(1)}; if (a > 5) { break; } else { state = ${k(2)}; } break;\n  case ${k(1)}: log.push("B"); return "early" + log.join("");\n  case ${k(2)}: log.push("C"); return log.join("");\n} } log.push("after"); return log.join("");`;
    } else if (kind === 'cycle') {
      loop = `var guard = 0; while (true) { switch (state) {\n  case ${k(0)}: log.push("x"); state = ${k(1)}; guard += 1; break;\n  case ${k(1)}: if (guard > 2) { return log.length; } state = ${k(0)}; break;\n} }`;
    } else if (kind === 'readAfter') {
      loop = `loop: while (true) { switch (state) {\n  case ${k(0)}: log.push("A"); state = ${k(1)}; break;\n  case ${k(1)}: log.push("B"); if (true) { break loop; } break;\n} } return state + log.join("");`;
    } else if (kind === 'withDefault') {
      loop = `while (true) { switch (state) {\n  case ${k(0)}: log.push("A"); state = ${k(1)}; break;\n  default: log.push("D"); return log.join("");\n} }`;
    } else if (kind === 'earlyReturn') {
      loop = `while (true) { switch (state) {\n  case ${k(0)}: log.push("A"); if (a === 10) { return "ret"; } state = ${k(1)}; break;\n  case ${k(1)}: log.push("B"); state = ${k(2)}; break;\n  case ${k(2)}: log.push("C"); return log.join("");\n} }`;
    } else if (kind === 'continueInside') {
      loop = `var guard = 0; while (true) { switch (state) {\n  case ${k(0)}: log.push("A"); guard += 1; if (guard < 2) { continue; } return "c" + guard;\n} }`;
    } else if (kind === 'continueOutside') {
      loop = `outer: while (true) { switch (state) {\n  case ${k(0)}: log.push("A"); state = ${k(1)}; continue outer;\n  case ${k(1)}: log.push("B"); break outer;\n} } return log.join("");`;
    } else if (kind === 'nestedLoopInside') {
      loop = `while (true) { switch (state) {\n  case ${k(0)}: for (var i = 0; i < 3; i++) { if (i === 1) break; log.push(i); } state = ${k(1)}; break;\n  case ${k(1)}: log.push("B"); return log.join("");\n} }`;
    } else {
      loop = `while (true) { switch (state) {\n  case ${k(0)}: var tmp = "A"; let fixed = 1; log.push(tmp + fixed); state = ${k(1)}; break;\n  case ${k(1)}: log.push("B"); return log.join("") + tmp; \n} }`;
    }
    body.push(lead(`function flat(x) { ${kind === 'twoDeclarators' ? '' : 'var log = []; '}${decl}; ${loop} }`));
    body.push(lead('done(flat(a));'));
    if (chance(0.4)) body.push(lead('done(flat(b));'));
  }

  // ---- constants with edge values
  if (chance(0.8)) {
    const consts = pick([
      'const z = -(0), w = -0, nz = 1 / z, pw = 1 / 0, nw = -(1 / 0), nn = 0 / 0; done([Object.is(z, -0), Object.is(w, -0), nz, pw, nw, String(nn), nw === -pw, nn !== nn].join(","));',
      'const g = 5n + 3n, h = -(2n * 3n), k = 2n ** 10n; done([g, h, k, typeof g].join(","));',
      'let mixed; try { mixed = 5n + 1; } catch (e) { done("mixed:" + e.constructor.name); }',
      'try { done(2n ** -1n); } catch (e) { done("negexp:" + e.constructor.name); }',
      'done(["4" * 2 - -1, ~2, +"42", typeof "s", typeof 5n, void 0 === undefined, !0, !![], 2 ** 3, "" + null, "a" + undefined].join(","));',
      'const re = /a+/g; done([typeof re, re.source, (re.exec("aaa") || [])[0], /(?<y>\d)-(?<m>\d)/u.exec("2026-11").groups.y, /a(b)/d.exec("ab").indices[1].join("-")].join(","));',
      'done([[] == false, "" == 0, null == undefined, NaN === NaN, 9007199254740993, 1e21, 0.000001, 0x1F, 19e3, 1_000_000].join(","));',
    ]);
    body.push(lead(consts));
  }

  // ---- a bare block with a leading comment, inside functions and at the top
  if (chance(0.6)) {
    // block comments only: a comment in the middle of a line must not swallow the rest of it
    const bc = () => `/* c${++commentId} */`;
    body.push(`${bc()} { done("bare"); }`);
    body.push(`function bare() { ${bc()} { done("bare-in-fn"); } } bare();`);
    if (chance(0.5)) body.push(`if (true) { ${bc()} { done("then-block"); } }`);
    body.push(`if (a > 1) { ${bc()} { done("bare-in-if"); } } else { done("no"); }`);
    body.push(`if (a > 100) { done("never"); } else { ${bc()} { done("else-block"); } }`);
    if (chance(0.5)) body.push(`if (!!0) { ${bc()} { done("gone"); } } else { done("else-gone"); }`.replace(' else { done("else-gone"); }', '')); 
  }

  // ---- edge shapes from the 1.9.7 review, each in its own function so that errors stay local
  if (chance(0.9)) {
    const edges = [
      'function e1(){ if (false) { var ev = 1; } try { return "ev:" + ev; } catch (e) { return e.constructor.name } } done(e1());',
      'function e2(){ if (0) { function eg(){} } try { return "eg:" + eg; } catch (e) { return e.constructor.name } } done(e2());',
      'function e3(){ "use strict"; if (0) { function eg(){} } try { return "eg:" + eg; } catch (e) { return e.constructor.name } } done(e3());',
      'function e4(){ if (1) { var ek = 2; } try { return "ek:" + ek; } catch (e) { return e.constructor.name } } done(e4());',
      'function e5(){ if (0) function eg(){}; try { return "eg:" + eg; } catch (e) { return e.constructor.name } } done(e5());',
      'function e6(){ if (0) { class EC {} } try { return "EC:" + EC; } catch (e) { return e.constructor.name } } done(e6());',
      'function e7(){ if (0) { [ev1, ev2.x] = [1]; } try { return "ev1:" + ev1; } catch (e) { return e.constructor.name } } done(e7());',
      'function e8(){ if (1) { let el = 1; } try { return "el:" + el; } catch (e) { return e.constructor.name } } done(e8());',
      'function e9(){ try { done(ET[0]); } catch (e) { done("ET:" + e.constructor.name); } var ET = ["a"]; } e9();',
      'function e10(){ try { done(EM.k); } catch (e) { done("EM:" + e.constructor.name); } const EM = { k: 1 }; } e10();',
      'function e11(){ "use strict"; try { undeclared_x = 1; return "sloppy"; } catch (e) { return "strict"; } } done(e11());',
      'function e12(){ if (true) "use strict"; try { undeclared_y = 1; return "sloppy"; } catch (e) { return "strict"; } } done(e12());',
      'function e13(){ ; "use strict"; try { undeclared_z = 1; return "sloppy"; } catch (e) { return "strict"; } } done(e13());',
      'function e14(){ "dir"; ; "use strict"; try { undeclared_w = 1; return "sloppy"; } catch (e) { return "strict"; } } done(e14());',
      'function e15(undefined) { return void 0; } done(e15(5)); done((function(undefined) { return undefined || "or"; })(7));',
      'function e16(){ if (true) { "use strict"; } try { undeclared_v = 1; return "sloppy"; } catch (e) { return "strict"; } } done(e16());',
      'function e17(){ if (true) { done("go"); } "use strict"; try { undeclared_u = 1; return "sloppy"; } catch (e) { return "strict"; } } done(e17());',
      'const eo = { valueOf() { counter += 10; return 1; } }; function ea(a, b) { return a + b; } done(ea(eo, 2)); done(counter);',
      'function eb(a, b) { return a ?? b; } try { done(eb(1, never_declared)); } catch (e) { done("eb:" + e.constructor.name); }',
      'function ec(a, b) { return a || b; } try { done(ec(nl, 2)); } catch (e) { done("ec:" + e.constructor.name); } let nl = 1;',
      'function ed(a) { return dep + a; } const dep = { get v() { counter += 5; return 1; } }; done(ed((dep.v, 4))); done(counter);',
      'function ee(a) { return free + a; } done(ee((free = 8))); done(free);',
      'function ef(a) { return free + a; } done(ef("x")); done(ef(7)); done(ef(b)); done(free);',
      'function eg2() <LOOP2>',
      'function eh() <LOOP3>',
      'function ei() <LOOP4>',
    ];
    // without repetitions (two copies of an edge redeclare a name), and not e5 where the file is strict
    const usable = edges.filter((code) => !(out.some((l) => l.includes('"use strict"')) && code.startsWith('function e5')));
    const n = Math.min(3 + Math.floor(r() * 5), usable.length);
    const chosen = usable.slice();
    for (let i = n; i < chosen.length; i += 1) chosen.splice(Math.floor(r() * chosen.length), 1);
    for (let i = 0; i < n; i += 1) {
      let code = chosen[i];
      // flattened loops with names declared in cases: used in their own case only, across cases, or after
      code = code.replace('<LOOP2>', '{ var lg = []; var state = "a"; while (true) { switch (state) {\n  case "a": let lx = 1; lg.push(lx); state = "b"; break;\n  case "b": const ly = 2; lg.push(ly); state = "c"; break;\n  case "c": return lg.join("");\n} } }');
      code = code.replace('<LOOP3>', '{ var lg = []; var state = "a"; while (true) { switch (state) {\n  case "a": let lx = 1; state = "b"; break;\n  case "b": lg.push("b" + lx); return lg.join("");\n} } }');
      code = code.replace('<LOOP4>', '{ let z = 9; var lg = []; var state = "a"; while (true) { switch (state) {\n  case "a": let z = 1; lg.push(z); state = "b"; break;\n  case "b": return lg.join("") + z;\n} } }');
      // what the edge function does, an error included, is its answer
      if (/^function (eg2|eh|ei)\(\) /.test(code)) code += ' try { done(eg2); } catch (err) { }';
      body.push(lead(code.replace(/done\(([a-z0-9]+\(\));\s*$/, 'try { done($1 } catch (err) { done("ERR:" + err.constructor.name) }').replace(/done\(e15\(5\)\); done\(\(function\(undefined\) \{ return undefined \|\| "or"; \}\)\(7\)\);/, 'try { done(e15(5)); } catch (err) { done("ERR:" + err.constructor.name) } try { done((function(undefined) { return undefined || "or"; })(7)); } catch (err) { done("ERR:" + err.constructor.name) }')));
    }
  }

  // the declarations first, the statements that run after them — the order an obfuscated file has
  // (its tables at the top), and the order the inliners need to work at all
  const isDeclaration = (line) => /^(?:"use strict";$|\/\*|\/\/)?\s*(?:const|let|var|function)\b/.test(line) && !/;\s*(?:done|tick|console|if|for|while|try|switch|label|bare|new |class K|\[)/.test(line.slice(line.indexOf(';') + 1));
  const declarations = body.filter((line) => isDeclaration(line));
  const rest = body.filter((line) => !isDeclaration(line));
  body.length = 0;
  body.push(...declarations, ...rest);

  body.push(lead('console.log(out.join("|"));'));
  return { text: [...out, ...body].join('\n') + '\n', comments: commentId };
}

// whether the cleaned text has each of a program's comments exactly once
function commentsOnce(text, numberOfComments) {
  for (let c = 1; c <= numberOfComments; c += 1) {
    const count = (text.match(new RegExp(`c${c}\\b`, 'g')) || []).length;
    if (count !== 1) return c;
  }
  return 0;
}

module.exports = { generate, commentsOnce };
