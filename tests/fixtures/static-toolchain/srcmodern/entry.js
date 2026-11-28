// srcmodern/entry.js: prints what every helper answers
const lib = require('./lib.js');
const counter = new lib.Counter();
counter.step(10 * 10);
(async () => {
  const out = {
    made: lib.Counter.made,
    seed: lib.Counter.seed,
    base: counter.base,
    hidden: counter.hidden,
    hasHidden: lib.Counter.hasHidden(counter),
    stepDefault: counter.step(),
    loaded: lib.load(undefined),
    partial: lib.load({}),
    consume: await lib.consume(),
    shaped: [lib.shape({ a: 1, b: 2 }), lib.shape(lib.Counter)],
    big: String(lib.big),
    bigMinus: String(20n / 3n),
    separated: lib.separated,
    tagged: lib.tag`\unicode and \u0041 ${1 + 1} ${null ?? 'd'}`,
    reDate: lib.reDate.exec('2026-11-28').indices.groups,
    rePrice: lib.rePrice.exec('$450')[0],
    chain: [lib.CONFIG?.name?.[0 + 1], lib.NONE?.x?.y ?? 'none'],
  };
  console.log(JSON.stringify(out));
})();
