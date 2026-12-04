// engine-calibration-card — a browser asked what it is: one JavaScript expression (a script) that
// returns a JSON text of its answers. Run it as written — in a browser console, or in an execution
// engine through scripts/verify_execution_engine.py --engine <name> — and give the text to judge()
// in tests/helpers/engine-calibration.js, which says what a browser answers for every field.
(() => {
  const out = {};
  const attempt = (key, fn) => { try { out[key] = fn(); } catch (e) { out[key] = 'THROWS ' + String(e && e.message).slice(0, 60); } };
  const g = globalThis;
  attempt('window', () => [typeof window, typeof self, typeof top, typeof document, typeof navigator, typeof location].join(','));
  attempt('windowIdentity', () => [window === g, window === self, window === top, window === parent].join(','));
  attempt('documentAll', () => [typeof document.all, Boolean(document.all), document.all ? 1 : 0, typeof document.all === 'undefined' && document.all !== undefined].join(','));
  const own = (f) => { const n = Object.getOwnPropertyNames(f); return n.length + ':' + (n.includes('toString') ? 'T' : '') + (n.includes('prototype') ? 'P' : ''); };
  attempt('ownNames fetch', () => own(fetch));
  attempt('ownNames setTimeout', () => own(setTimeout));
  attempt('ownNames atob', () => own(atob));
  attempt('ownNames Object.keys', () => own(Object.keys));
  attempt('ownNames Function.prototype.toString', () => own(Function.prototype.toString));
  attempt('ownNames XMLHttpRequest', () => typeof XMLHttpRequest === 'function' ? own(XMLHttpRequest) : 'none');
  const nativeText = (f) => String(f).trim();
  attempt('toString fetch', () => typeof fetch === 'function' ? nativeText(fetch) : 'none');
  attempt('toString setTimeout', () => typeof setTimeout === 'function' ? nativeText(setTimeout) : 'none');
  attempt('toString XMLHttpRequest', () => typeof XMLHttpRequest === 'function' ? nativeText(XMLHttpRequest) : 'none');
  attempt('toString document.createElement', () => typeof document !== 'undefined' && document.createElement ? nativeText(document.createElement) : 'none');
  attempt('toString userAgent getter', () => typeof Navigator !== 'undefined' ? nativeText(Object.getOwnPropertyDescriptor(Navigator.prototype, 'userAgent').get) : 'none');
  attempt('helper names', () => Object.getOwnPropertyNames(g).filter((n) => /^[$]/.test(n) || /__(?!proto__|defineGetter__|lookupGetter__|defineSetter__|lookupSetter__|noSuchMethod__)/.test(n)).join(' '));
  attempt('runtime names', () => Object.getOwnPropertyNames(g).filter((n) => /^(?:Deno|require|process|Buffer|global|module|__dirname|__filename|setImmediate)$/.test(n)).join(' '));
  attempt('shell names', () => [['process', typeof process], ['require', typeof require], ['Buffer', typeof Buffer], ['Deno', typeof Deno], ['global', typeof global], ['read', typeof read], ['snarf', typeof snarf], ['load', typeof load], ['quit', typeof quit], ['os', typeof os], ['gc', typeof gc], ['newGlobal', typeof newGlobal]].filter((pair) => pair[1] !== 'undefined').map((pair) => pair.join(':')).join(' '));
  attempt('xhr', () => {
    if (typeof XMLHttpRequest !== 'function') return 'none';
    const x = new XMLHttpRequest();
    return [typeof x.addEventListener, 'withCredentials' in XMLHttpRequest.prototype, XMLHttpRequest.prototype.OPENED, Object.keys(x).length, x instanceof EventTarget, typeof x.responseURL].join(',');
  });
  attempt('evalThis', () => [(0, eval)('this') === window, new Function('return this')() === window, (function () { 'use strict'; return (0, eval)('this'); })() === window].join(','));
  attempt('navigator', () => typeof navigator === 'undefined' ? 'none' : [navigator.plugins.length, navigator.mimeTypes.length, navigator.webdriver, String(navigator.userAgent), Object.getPrototypeOf(navigator) === Navigator.prototype, navigator instanceof Navigator, navigator.language, navigator.hardwareConcurrency].join(' | '));
  attempt('navigator descriptor', () => typeof navigator === 'undefined' ? 'none' : JSON.stringify(Object.getOwnPropertyDescriptor(g, 'navigator') && [typeof Object.getOwnPropertyDescriptor(g, 'navigator').value, Object.getOwnPropertyDescriptor(g, 'navigator').configurable, Object.getOwnPropertyDescriptor(g, 'navigator').writable]));
  attempt('stack', () => { function named() { return new Error('e').stack; } return String(named()); });
  attempt('canvas', () => typeof document === 'undefined' ? 'none' : [typeof document.createElement('canvas').getContext('2d'), document.createElement('canvas').toDataURL().length, typeof document.createElement('canvas').getContext('webgl')].join(','));
  attempt('worker websocket', () => [typeof Worker, typeof WebSocket, typeof requestAnimationFrame, typeof matchMedia, typeof DOMParser, typeof MutationObserver, typeof indexedDB].join(','));
  attempt('iframe realm', () => {
    if (typeof document === 'undefined' || typeof document.body === 'undefined' || !document.body) return 'none';
    const f = document.createElement('iframe'); document.body.appendChild(f);
    const w = f.contentWindow;
    return [!!w, w && w !== window, w && w.Math !== Math, w && w.JSON.stringify({ a: 1 }), w && w.navigator.userAgent.slice(0, 30)].join(' | ');
  });
  attempt('misc', () => [typeof performance.now, typeof crypto.getRandomValues, typeof structuredClone, typeof setTimeout, typeof fetch, typeof localStorage, typeof document.cookie].join(','));
  attempt('prototypes', () => [typeof Event, typeof EventTarget, typeof Node, typeof HTMLElement, typeof Document, typeof Window, typeof HTMLCanvasElement, typeof Navigator].join(','));
  attempt('documentToString', () => typeof document === 'undefined' ? 'none' : Object.prototype.toString.call(document) + ' ' + String(document).slice(0, 40));
  attempt('windowToString', () => typeof window === 'undefined' ? 'none' : Object.prototype.toString.call(window));
  attempt('locale', () => typeof Intl === 'undefined' ? 'none' : Intl.DateTimeFormat().resolvedOptions().timeZone + ' / ' + (typeof navigator === 'undefined' ? '' : navigator.language));
  attempt('globalThisKeysCount', () => typeof g === 'object' ? Object.getOwnPropertyNames(g).length : 'none');
  return JSON.stringify(out);
})()