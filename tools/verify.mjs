import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { fixedHTML } from './history.mjs';
import { offlineHTML } from './offline.mjs';
import { isAllowedPreviewFile } from './preview.mjs';
import { validateDirectoryNames } from './directory-names.mjs';

const req = createRequire(import.meta.url);
const { messages, detectLanguage } = req('../locales.js');
const { ANSWER_WORDS, EXTRA_VALID_WORDS, VALID_SET } = req('../words.js');
const read = file => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');

test('manual update instructions require a visible update control', () => {
  const page = read('index.html');
  assert.match(page, /id="update"[^>]*hidden[^>]*>[^<]*<\/button>\s*<p data-text="browserUpdates"/);
  assert.match(read('style.css'), /#update\[hidden\]\s*\{\s*display:\s*none/);
  assert.match(page, /id="offline"[\s\S]*?<\/a>\s*<p data-text="downloadHelp"/);
  assert.doesNotMatch(read('offline.html'), /data-text="(?:updates|browserUpdates|downloadHelp)"/);
});

test('Beta bilingual locales (en + zh-TW), complete labels and primary language fallback', () => {
  assert.deepEqual(Object.keys(messages).sort(), ['en', 'zh-TW']);
  for (const [lang, t] of Object.entries(messages)) {
    assert.equal(detectLanguage([lang]), lang);
    for (const field of Object.keys(messages.en)) assert.ok(t[field]?.trim(), lang + ' ' + field);
    for (const [, field] of read('index.html').matchAll(/data-(?:text|rich)="([^"]+)"/g)) {
      assert.ok(t[field], lang + ' missing ' + field);
    }
  }
  assert.equal(detectLanguage(['pl-PL', 'zh-TW']), 'en');
  assert.equal(detectLanguage(['zh-Hant-HK']), 'zh-TW');
  assert.equal(detectLanguage(['zh-Hans-CN', 'en']), 'en');
  assert.equal(detectLanguage([], 'zh-TW'), 'zh-TW');
  assert.equal(detectLanguage([], 'fr-CA'), 'en');
});

test('curated 5-letter English word list meets quality bar', () => {
  assert.ok(ANSWER_WORDS.length >= 500, 'Need at least 500 answer words, got ' + ANSWER_WORDS.length);
  assert.equal(new Set(ANSWER_WORDS).size, ANSWER_WORDS.length, 'Duplicate answer words');
  assert.equal(new Set(EXTRA_VALID_WORDS).size, EXTRA_VALID_WORDS.length, 'Duplicate extra words');
  for (const w of VALID_SET) assert.match(w, /^[A-Z]{5}$/, 'Invalid word: ' + w);
  for (const starter of ['CRANE', 'SLATE', 'AUDIO', 'ADIEU', 'TRACE', 'STARE']) {
    assert.ok(VALID_SET.has(starter), 'Missing common starter: ' + starter);
  }
});

test('core Wordle two-pass evaluation, hard mode duplicate-letter check, and practice seed', () => {
  const ctx = {
    ANSWER_WORDS, VALID_SET, messages,
    matchLanguage: () => null, detectLanguage: () => 'en',
    document: { getElementById: () => null, querySelectorAll: () => [], addEventListener() {}, documentElement: { lang: 'en', dir: 'ltr', dataset: {} } },
    window: { addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    location: { search: '', href: 'http://127.0.0.1/', protocol: 'http:' },
    history: { replaceState() {} },
    navigator: { languages: ['en'], language: 'en' },
    matchMedia: () => ({ matches: false }),
    URLSearchParams, URL, RELEASE: 'v002'
  };
  const code = read('app.js').split('// Build DOM refs')[0];
  const hardCode = read('app.js').match(/function checkHardMode[\s\S]*?\n\}/)?.[0] || '';
  runInNewContext(code + '\n' + hardCode + '\nthis.evalGuess = evaluateGuess; this.checkHard = checkHardMode; this.parseP = parsePracticeParam; this.wordById = getPracticeWordById; this.idByWord = getPracticeIdForWord;', ctx);
  assert.deepEqual([...ctx.evalGuess('CRANE', 'CRANE')], ['correct', 'correct', 'correct', 'correct', 'correct']);
  assert.deepEqual([...ctx.evalGuess('BABES', 'ABBEY')], ['present', 'present', 'correct', 'correct', 'absent']);
  assert.deepEqual([...ctx.evalGuess('SPEED', 'ERASE')], ['present', 'absent', 'present', 'present', 'absent']);
  assert.deepEqual([...ctx.evalGuess('LLAMA', 'LEVEL')], ['correct', 'present', 'absent', 'absent', 'absent']);
  // Hard mode duplicate-letter enforcement: E is correct at pos 1 + present at pos 2 in EERIE vs EGRET -> next guess must keep >= 2 E's
  assert.ok(ctx.checkHard('EARTH', { answer: 'EGRET', guesses: ['EERIE'] }));
  assert.equal(ctx.checkHard('EGRET', { answer: 'EGRET', guesses: ['EERIE'] }), '');
  // Serverless practice seed (?p=XXXX) round-trip
  assert.equal(ctx.parseP('0042'), 42);
  assert.equal(ctx.parseP('0'), 0);
  assert.equal(ctx.parseP('99999'), 0);
  const w42 = ctx.wordById(42);
  assert.match(w42, /^[A-Z]{5}$/);
  assert.equal(ctx.idByWord(w42), 42);
});

test('UI layout & R098/R100 invariants: language in Help, popover toast, collapsible preview', () => {
  const page = read('index.html');
  assert.doesNotMatch(page, /<header class="topbar">[\s\S]*?id="language"[\s\S]*?<\/header>/);
  assert.match(page, /<dialog id="helpDialog"[\s\S]*?id="language"[\s\S]*?<\/dialog>/);
  assert.match(page, /<div id="toast"[^>]*popover="manual"/);
  assert.match(page, /<details class="share-preview-wrap">/);
});

test('one portable offline HTML with same version, full license and no external resource loads', () => {
  const html = read('offline.html');
  assert.equal(html, offlineHTML(), 'Rebuild with node tools/offline.mjs');
  assert.ok(html.includes(read('LICENSE').trimEnd()));
  assert.match(read('version.js').trim(), /^const RELEASE = 'v(?:\d{3}|[1-9]\d{3,})';$/);
  assert.ok(html.includes(read('version.js').trim()));
  assert.doesNotMatch(html, /(?:href|src)\s*=|goatcounter|google-site-verification/i);
  assert.doesNotMatch(read('style.css'), /@import\b|url\(/i);
  assert.match(read('index.html'), /href="\.\/offline\.html" download=/);
  // R042 check: pure text byline + external catalog link in Help footer (live HTML + JS-attached in offline HTML)
  assert.match(read('index.html'), /<span class="byline">by TaiOne<\/span>/);
  assert.match(read('index.html'), /href="https:\/\/peterkuo\.github\.io\/webApps\/"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
  assert.match(html, /setAttribute\('href', 'https:\/\/peterkuo\.github\.io\/webApps\/'\)/);
});

test('keyboard shortcuts trigger the download link', () => {
  let keydown, calls = 0;
  runInNewContext(read('download.js'), {
    document: {
      addEventListener(type, fn) { if (type === 'keydown') keydown = fn; },
      getElementById(id) { assert.equal(id, 'offline'); return { click() { calls++; } }; }
    }
  });
  for (const [ctrlKey, metaKey] of [[false, true], [true, false], [false, false]]) {
    keydown({ ctrlKey, metaKey, key: 's', cancelable: true, preventDefault() {} });
  }
  assert.equal(calls, 2);
});

test('cache and home screen assets are local and complete', () => {
  const files = new Set();
  const self = { registration: { scope: 'https://example.org/word-guess-daily/' }, addEventListener() {} };
  runInNewContext(read('sw.js') + '\nfor (const f of files) seen.add(f);',
    { self, seen: files, importScripts() {}, RELEASE: 'test' });
  for (const f of files) assert.ok(f.startsWith('./') && existsSync(f), f);
  for (const [, url] of read('index.html').matchAll(/(?:href|src)="(\.\/[^"]+)"/g)) assert.ok(files.has(url), url);
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.scope, './');
  assert.equal(manifest.start_url, './');
  for (const icon of manifest.icons) assert.ok(files.has(icon.src), icon.src);
});

test('no duplicate HTML ids and no hardcoded root paths', () => {
  const html = read('index.html');
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'Duplicate id found in index.html');
  assert.doesNotMatch(html, /(?:href|src)="\/(?!\/)/, 'Root-relative asset path found');
  const swList = read('sw.js').match(/const files = \[([\s\S]*?)\];/)?.[1] || '';
  assert.ok(swList.includes('./words.js'), 'sw.js must precache words.js');
  for (const [, entry] of swList.matchAll(/'([^']+)'/g)) {
    assert.ok(entry.startsWith('./'), 'Non-relative SW entry: ' + entry);
  }
});

test('Help distinguishes browser and installed updates from fixed offline files', () => {
  const page = read('index.html');
  const file = read('offline.html');
  assert.match(page, /id="update".*data-text="checkUpdate"/);
  assert.match(page, /id="update"[\s\S]*?data-text="browserUpdates"[\s\S]*?id="offline"[\s\S]*?data-text="downloadHelp"/);
  assert.match(file, /data-text="fixedVersion"/);
  assert.doesNotMatch(file, /data-text="updates"|serviceWorker|location\.reload|id="offline"|id="update"|\bfetch\(/);
  for (const t of Object.values(messages)) {
    for (const key of ['checking', 'latest', 'updated', 'updateFailed', 'checkUpdate']) assert.ok(t[key]?.trim());
    assert.ok(t.updates.includes(t.checkUpdate) && t.downloadHelp.includes('HTML'));
    assert.ok(t.updates && t.browserUpdates && t.updates !== t.browserUpdates && t.fixedVersion.includes('HTML'));
  }
  assert.equal(messages['zh-TW'].checkUpdate, '檢查更新並安裝');
});

test('a download keeps the blank HTML for the displayed release', async () => {
  const file = read('offline.html');
  for (const match of [true, false]) {
    const link = { href: './offline.html' };
    const urls = [];
    runInNewContext(read('version.js') + '\n' + read('download.js'), {
      document: { getElementById: () => link, addEventListener() {} },
      installedMode: true, window: { caches: {} },
      navigator: { serviceWorker: { ready: Promise.resolve({ scope: 'https://example.org/app/' }) } },
      caches: {
        match: async (url, options) => {
          assert.equal(options.cacheName, 'webapp:https://example.org/app/:manual');
          return new Response(match ? file : file.replace(read('version.js').trim(), "const RELEASE = 'other';"));
        }
      },
      URL: { createObjectURL(blob) { urls.push(blob); return 'blob:snapshot'; } }
    });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(link.href, match ? 'blob:snapshot' : './offline.html');
    if (match) assert.equal(await urls[0].text(), file);
  }
});

test('localized public directory names (all 18 languages)', () => {
  const names = JSON.parse(read('tools/directory-names.json'));
  assert.equal(Object.keys(names).length, 18);
  validateDirectoryNames(names, 'word-guess-daily');
});

test('one public GoatCounter visit, isolated from private URLs and offline use', () => {
  const entry = 'https://peterkuo.github.io/word-guess-daily/';
  const code = read('site.js').split('// Count public page visits only.')[1].split('// End page count.')[0];
  function simulate(url, online = true, frame = false) {
    const hits = [], handlers = new Set();
    const document = {
      visibilityState: 'hidden', title: 'private',
      addEventListener: (_, fn) => handlers.add(fn),
      removeEventListener: (_, fn) => handlers.delete(fn)
    };
    const self = {};
    runInNewContext(code.slice(code.indexOf('\n')), {
      location: new URL(url), navigator: { onLine: online }, window: { self, top: frame ? {} : self },
      document, fetch: (u, options) => { hits.push([new URL(u), options]); return Promise.reject(Error('blocked')); }
    });
    assert.equal(hits.length, 0);
    document.visibilityState = 'visible';
    for (let i = 0; i < 2; i++) for (const fn of handlers) fn();
    return hits;
  }
  for (const suffix of ['?lang=zh-TW&room=private#private', 'index.html']) {
    const hits = simulate(entry + suffix);
    assert.equal(hits.length, 1);
    const [[u, options]] = hits;
    assert.equal(u.origin + u.pathname, 'https://taione.goatcounter.com/count');
    assert.deepEqual([...u.searchParams.keys()], ['p', 't', 'rnd']);
    assert.equal(u.searchParams.get('p'), '/word-guess-daily/');
    assert.equal(u.searchParams.get('t'), 'word-guess-daily');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'origin');
  }
  for (const addr of ['file:///word-guess-daily/index.html', 'http://localhost/word-guess-daily/',
    'https://example.org/word-guess-daily/', entry + 'other.html', entry + 'offline.html', entry + 'nested/']) {
    assert.equal(simulate(addr).length, 0);
  }
  assert.equal(simulate(entry, false).length, 0);
  assert.equal(simulate(entry, true, true).length, 0);
});

test('archive index is valid and preview server allows every referenced asset', () => {
  const rows = JSON.parse(read('history/index.json'));
  const blocked = JSON.parse(read('tools/blocked-versions.json'));
  assert.ok(Array.isArray(rows) && Array.isArray(blocked));
  assert.deepEqual(readdirSync('history').sort(), ['index.json', ...rows.map(r => r.version + '.html')].sort());
  const release = read('version.js').match(/'(v\d+)'/)?.[1];
  assert.match(fixedHTML(read('offline.html'), release, read('LICENSE')), /Content-Security-Policy/);

  const files = new Set();
  const self = { registration: { scope: 'https://example.org/word-guess-daily/' }, addEventListener() {} };
  runInNewContext(read('sw.js') + '\nfor (const f of files) seen.add(f);',
    { self, seen: files, importScripts() {}, RELEASE: 'test' });
  for (const [, url] of read('index.html').matchAll(/(?:href|src)="(\.\/[^"]+)"/g)) files.add(url);
  for (const f of files) {
    if (f === './') continue;
    const rel = f.replace(/^\.\//, '');
    assert.ok(isAllowedPreviewFile(rel), 'preview.mjs must allow ' + rel);
  }
});
