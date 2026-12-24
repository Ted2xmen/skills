/*
 * lib.js: shared by locale-gate.js and i18n-audit.js. Finds locale files and compares one with its source.
 *
 * Two layouts are recognized, with any language code:
 *   files:    locales/en.json  locales/tr.json        (also with a suffix: en-meta.json, tr-meta.json)
 *   folders:  locales/en/common.json  locales/tr/common.json
 * The source language is I18N_SOURCE (default "en"). For "en", en-US, en_US, en-GB and en_GB also count.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const SOURCE = process.env.I18N_SOURCE || 'en';
const SOURCES = SOURCE === 'en' ? ['en', 'en-US', 'en_US', 'en-GB', 'en_GB'] : [SOURCE];
const CATEGORIES = ['zero', 'one', 'two', 'few', 'many', 'other'];

let names = null;
try { names = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' }); } catch (_) {}

/** True for a language code such as de, pt-BR, zh_Hant_TW. False for app, ios, validation-report. */
function isLocale(s) {
  const m = /^([a-z]{2,3})([-_][A-Z][a-z]{3})?([-_]([A-Za-z]{2}|\d{3}))?$/.exec(s);
  if (!m) return false;
  if (!names) return m[1].length === 2;
  try { return names.of(m[1]) !== undefined; } catch (_) { return false; }
}

/** For a translation file: { locale, source } with the source file's path. Null for anything else,
 *  including the source files themselves. */
function locate(file) {
  if (!file.endsWith('.json')) return null;
  const dir = path.dirname(file);
  const stem = path.basename(file, '.json');

  // files: tr.json next to en.json, tr-meta.json next to en-meta.json (longest suffix first)
  let siblings = [];
  try { siblings = fs.readdirSync(dir).filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5)); } catch (_) {}
  const pairs = [];
  for (const src of SOURCES) {
    for (const s of siblings) {
      if (s === src) pairs.push({ stem: s, suffix: '' });
      else if (s.startsWith(src) && /^[-.]/.test(s.slice(src.length)) && !isLocale(s)) pairs.push({ stem: s, suffix: s.slice(src.length) });
    }
  }
  if (pairs.some((p) => p.stem === stem)) return null;
  pairs.sort((a, b) => b.suffix.length - a.suffix.length);
  for (const p of pairs) {
    if (!stem.endsWith(p.suffix)) continue;
    const code = stem.slice(0, stem.length - p.suffix.length);
    if (isLocale(code)) return { locale: code, source: path.join(dir, p.stem + '.json') };
  }

  // folders: the nearest parent folder named like a locale that has a source folder beside it
  let rest = path.basename(file);
  for (let d = dir; path.dirname(d) !== d; d = path.dirname(d)) {
    const code = path.basename(d);
    if (SOURCES.includes(code)) return null;
    if (isLocale(code)) {
      for (const src of SOURCES) {
        const source = path.join(path.dirname(d), src, rest);
        if (fs.existsSync(source)) return { locale: code, source };
      }
    }
    rest = path.join(code, rest);
  }
  return null;
}

/** Nested JSON to Map("a.b.c" -> string). Array items get their index as a key. */
function flatten(obj, prefix = '', out = new Map()) {
  for (const k of Object.keys(obj || {})) {
    const v = obj[k];
    const key = prefix ? prefix + '.' + k : k;
    if (v && typeof v === 'object') flatten(v, key, out);
    else out.set(key, v == null ? '' : String(v));
  }
  return out;
}

function readFlat(file) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  return flatten(data);
}

/** Interpolation tokens in a string, sorted: {{name}}, {name}, %{name}, %s, %1$@. In an ICU plural or select
 *  message the braces hold text, so only the argument names count. */
function placeholders(s) {
  const icu = [...s.matchAll(/\{\s*([\w.-]+)\s*,\s*(?:plural|select|selectordinal)\s*,/g)].map((m) => `{${m[1]}}`);
  if (icu.length) return [...new Set(icu)].sort();
  const out = [];
  let rest = s.replace(/\{\{-?\s*([\w.-]+)[^{}]*\}\}/g, (_, n) => { out.push(`{{${n}}}`); return ' '; });
  rest = rest.replace(/%?\{\s*([\w.-]+)\s*(?:,[^{}]*)?\}/g, (m, n) => { out.push(`${m[0] === '%' ? '%' : ''}{${n}}`); return ' '; });
  for (const m of rest.matchAll(/%(?:\d+\$)?(?:\.\d+|0\d+)?(?:ll?[du]|[sdif@])(?![A-Za-z])/g)) out.push(m[0]);
  return out.sort();
}

/** Plural forms: count_one (i18next) or count.one (i18n-js, Rails). { base, category } or null. */
function pluralOf(key) {
  const m = /^(.+)([_.])(zero|one|two|few|many|other)$/.exec(key);
  return m ? { base: m[1] + m[2], category: m[3] } : null;
}

/** Bases that are real plural groups: the source has both a "one" and an "other" form. */
function pluralBases(source) {
  const bases = new Set();
  for (const k of source.keys()) {
    const p = pluralOf(k);
    if (p && p.category === 'other' && source.has(p.base + 'one')) bases.add(p.base);
  }
  return bases;
}

/** Plural categories the language uses. "many" is left out where it only covers numbers like 1,000,000. */
function categoriesOf(locale) {
  try {
    const code = locale.replace(/_/g, '-');
    const list = new Intl.PluralRules(code).resolvedOptions().pluralCategories;
    return ['es', 'fr', 'it', 'pt', 'ca'].includes(code.split('-')[0]) ? list.filter((c) => c !== 'many') : list;
  } catch (_) { return ['other']; }
}

const paragraphs = (s) => s.split(/\n\s*\n/).filter((x) => x.trim()).length;

/** Compare a translation with its source. Plural groups may differ in their forms, because languages do:
 *  Japanese needs only "other", Polish needs "few" and "many". */
function compare(source, target, locale) {
  const bases = pluralBases(source);
  const group = (k) => { const p = pluralOf(k); return p && bases.has(p.base) ? p : null; };
  const missing = [];
  const extra = [];
  const tokens = [];
  const paras = [];

  for (const [k, v] of source) {
    if (group(k)) continue;
    if (!target.has(k)) { missing.push(k); continue; }
    const t = target.get(k);
    const a = placeholders(v).join(' ');
    const b = placeholders(t).join(' ');
    if (a !== b) tokens.push({ key: k, want: a, got: b });
    if (paragraphs(v) !== paragraphs(t)) paras.push({ key: k, want: paragraphs(v), got: paragraphs(t) });
  }
  for (const k of target.keys()) if (!source.has(k) && !group(k)) extra.push(k);

  for (const base of bases) {
    for (const c of categoriesOf(locale)) if (!target.has(base + c)) missing.push(base + c);
    const allowed = new Set(CATEGORIES.flatMap((c) => placeholders(source.get(base + c) || '')));
    for (const c of CATEGORIES) {
      if (!target.has(base + c)) continue;
      const got = placeholders(target.get(base + c));
      const want = placeholders(source.get(base + 'other'));
      // "one item" may drop the number, so only "other" must carry every token.
      const bad = c === 'other' ? got.join(' ') !== want.join(' ') : got.some((x) => !allowed.has(x));
      if (bad) tokens.push({ key: base + c, want: want.join(' '), got: got.join(' ') });
    }
  }
  return { missing: missing.sort(), extra: extra.sort(), tokens, paras };
}

module.exports = { SOURCES, isLocale, locate, readFlat, placeholders, pluralOf, pluralBases, compare };
