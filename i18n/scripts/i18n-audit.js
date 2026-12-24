#!/usr/bin/env node
/*
 * i18n-audit.js: report on a project's translations. No model, no network. Writes no file.
 *
 *   MISSING       keys the code asks for that the source language does not have
 *   UNUSED        keys in the source language that the code never mentions
 *   LOCALES       per translation file: missing and extra keys, placeholder differences, values equal to the source
 *   GLOSSARY      with a glossary.json in the root: values that do not use the agreed term
 *
 * "Used" is decided by reading the code as text: t('key'), i18nKey="key", any string equal to a key (in code or in
 * another JSON file), and patterns such as t(`errors.${code}`). A key built in another way can show up as unused,
 * so check before you delete.
 *
 * Usage: node i18n-audit.js [root] [--ignore a,b] [--all] [--check]
 *   --ignore  folders to leave out, relative to the root (old copies, examples)
 *   --all     list everything (default: the first 40 per section, 10 for values equal to the source)
 *   --check   exit 1 when keys are missing or placeholders differ, for CI
 * Settings (environment): I18N_SOURCE (default en).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { SOURCES, locate, readFlat, placeholders, pluralOf, compare } = require('./lib.js');

const args = process.argv.slice(2);
const USAGE = 'Usage: node i18n-audit.js [root] [--ignore a,b] [--all] [--check]';
let rootArg = '.';
let ignored = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '-h' || args[i] === '--help') { console.log(USAGE); process.exit(0); }
  else if (args[i] === '--ignore') ignored = (args[++i] || '').split(',').map((d) => d.trim().replace(/^\.?\/+|\/+$/g, '')).filter(Boolean);
  else if (args[i].startsWith('--') && !['--all', '--check'].includes(args[i])) { console.error(`unknown option ${args[i]}\n${USAGE}`); process.exit(2); }
  else if (!args[i].startsWith('--')) rootArg = args[i];
}
const ROOT = path.resolve(rootArg);
const CAP = args.includes('--all') ? Infinity : 40;
const SAME_CAP = args.includes('--all') ? Infinity : 10;
const SKIP_DIR = new Set(['node_modules', 'dist', 'build', 'out', 'coverage', 'ios', 'android', 'Pods', 'vendor']);
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|vue|svelte|astro)$/;
const NOT_CODE = /(\.d\.ts$|\.test\.|\.spec\.|\.stories\.|(^|\/)__(tests|mocks)__\/)/;
const rel = (f) => path.relative(ROOT, f).split(path.sep).join('/');

function walk(dir, acc) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) {}
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    if (e.isDirectory()) { if (!SKIP_DIR.has(e.name) && !ignored.includes(rel(path.join(dir, e.name)))) walk(path.join(dir, e.name), acc); }
    else if (e.isFile()) acc.push(path.join(dir, e.name));
  }
  return acc;
}

// --- 1. Files: translations point at their source; sources without a translation are found by name ---
const files = walk(ROOT, []).sort();
const translations = [];
const sources = new Set();
const broken = [];
for (const f of files) {
  if (!f.endsWith('.json')) continue;
  const found = locate(f);
  if (found) { translations.push({ file: f, ...found }); sources.add(found.source); continue; }
  const parts = rel(f).slice(0, -5).split('/');
  const inI18nDir = parts.slice(0, -1).some((p) => /^(locales?|i18n|translations?|lang|languages|messages)$/i.test(p));
  if (inI18nDir && SOURCES.some((s) => parts[parts.length - 1] === s || parts.slice(0, -1).includes(s))) sources.add(f);
}
if (!sources.size) { console.error(`i18n-audit: no ${SOURCES[0]}.json and no ${SOURCES[0]}/ folder of JSON files found under ${ROOT}.`); process.exit(0); }

const flat = new Map(); // file -> Map(key -> value), or null when unreadable
function load(f) {
  if (!flat.has(f)) {
    let m = null;
    try { m = readFlat(f); if (!m) broken.push(`${rel(f)}: not a JSON object`); } catch (e) { broken.push(`${rel(f)}: ${e.message}`); }
    flat.set(f, m);
  }
  return flat.get(f);
}

const defined = new Map(); // key -> [source files]
for (const f of sources) for (const k of (load(f) || new Map()).keys()) defined.set(k, [...(defined.get(k) || []), f]);

// --- 2. Read the code as text ---
const asked = new Map(); // key given to t() or i18nKey -> [first file, key prefixes set in that file]
const mentioned = new Set(); // every string literal that looks like a key
const patterns = []; // keys built with ${...} or +
let dynamicCalls = 0; // t(variable): nothing to read
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const noNs = (k) => k.replace(/^[\w-]+:/, '');

for (const f of files) {
  if (!CODE.test(f) || NOT_CODE.test(rel(f))) continue;
  let src;
  try { src = fs.readFileSync(f, 'utf8'); } catch (_) { continue; }
  if (src.length > 2e6) continue;
  const prefixes = [...src.matchAll(/\bkeyPrefix\s*:\s*(['"`])([^'"`$]+)\1/g)].map((m) => m[2]);
  for (const re of [/\bt\(\s*(['"`])((?:(?!\1)[^\\\n$])+)\1\s*[,)]/g, /\bi18nKey\s*=\s*\{?\s*(['"`])([^'"`$]+)\1/g]) {
    for (const m of src.matchAll(re)) {
      if (!asked.has(noNs(m[2]))) asked.set(noNs(m[2]), { file: rel(f), prefixes });
      for (const p of ['', ...prefixes.map((x) => x + '.')]) mentioned.add(p + noNs(m[2]));
    }
  }
  // Only key-shaped strings: an apostrophe in a text or a nested template cannot shift the pairs.
  for (const m of src.matchAll(/(['"`])([\w:.-]+)(?=\1)/g)) {
    mentioned.add(noNs(m[2]));
    for (const p of prefixes) mentioned.add(p + '.' + m[2]);
  }
  for (const m of src.matchAll(/`([^`\n]*\$\{[^`\n]*)`/g)) {
    const inT = /\bt\(\s*$/.test(src.slice(Math.max(0, m.index - 12), m.index));
    const chunks = noNs(m[1]).split(/\$\{[^}]*\}/);
    const fixed = chunks.join('');
    if (!/^[\w.-]*$/.test(fixed)) continue; // a sentence or a URL, not a key
    if (!/\w{2}/.test(fixed)) { if (inT) dynamicCalls++; continue; }
    for (const p of ['', ...prefixes.map((x) => x + '.')]) patterns.push(new RegExp('^' + esc(p) + chunks.map(esc).join('.+') + '$'));
  }
  for (const m of src.matchAll(/(['"])([\w:-]+(?:\.[\w-]+)*[._])\1\s*\+/g)) {
    for (const p of ['', ...prefixes.map((x) => x + '.')]) patterns.push(new RegExp('^' + esc(p + noNs(m[2]))));
  }
  dynamicCalls += [...src.matchAll(/\bt\(\s*[A-Za-z_$][\w$.?[\]]*\s*[,)]/g)].filter((m) => !/function\s+$/.test(src.slice(Math.max(0, m.index - 10), m.index))).length;
}

// Content files often name their keys: { "nameKey": "upgrade.hotel_room" }
const localeFiles = new Set([...sources, ...translations.map((t) => t.file)]);
for (const f of files) {
  if (!f.endsWith('.json') || localeFiles.has(f) || /(^|\/)(package(-lock)?|tsconfig[\w.-]*)\.json$/.test(rel(f))) continue;
  try {
    if (fs.statSync(f).size > 5e6) continue;
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/"([^"\\\n]{2,200})"/g)) mentioned.add(noNs(m[1]));
  } catch (_) {}
}

const keys = [...defined.keys()];
const parents = new Set(); // "a.b" for every "a.b.c", and "count" for "count_one"
for (const k of keys) {
  for (let i = k.lastIndexOf('.'); i > 0; i = k.lastIndexOf('.', i - 1)) parents.add(k.slice(0, i));
  for (let i = k.lastIndexOf('_'); i > 0; i = k.lastIndexOf('_', i - 1)) parents.add(k.slice(0, i));
}
const exists = (k) => defined.has(k) || parents.has(k);
const missing = [...asked].filter(([k, a]) => /[\w]/.test(k) && !exists(k) && !a.prefixes.some((p) => exists(p + '.' + k)));

function isUsed(k) {
  if (mentioned.has(k)) return true;
  // t('steps', { returnObjects: true }) uses everything under it
  for (let i = k.lastIndexOf('.'); i > 0; i = k.lastIndexOf('.', i - 1)) if (asked.has(k.slice(0, i))) return true;
  // count_one, friend_male: used through the part before the suffix
  const p = pluralOf(k);
  if (p && mentioned.has(p.base.slice(0, -1))) return true;
  const cut = k.lastIndexOf('_');
  if (cut > 0 && asked.has(k.slice(0, cut))) return true;
  const stem = p ? p.base.slice(0, -1) : null;
  return patterns.some((re) => re.test(k) || (stem && re.test(stem)));
}
const unused = keys.filter((k) => !isUsed(k)).sort();

// --- 3. Compare every translation with its source ---
let glossary = null;
try { glossary = JSON.parse(fs.readFileSync(path.join(ROOT, 'glossary.json'), 'utf8')); } catch (_) {}
const terms = glossary && typeof glossary === 'object' && !Array.isArray(glossary)
  ? Object.entries(glossary).filter(([, v]) => v && typeof v === 'object').map(([term, by]) => ({ term, by, re: new RegExp('(^|[^\\p{L}])' + esc(term) + '($|[^\\p{L}])', 'iu') }))
  : [];
const glossaryHits = [];
const out = [];
const section = (title, items, note) => {
  out.push('', `## ${title} (${items.length})`);
  if (note) out.push(note);
  out.push(...(items.length ? items.slice(0, CAP).map((x) => '- ' + x) : ['none']));
  if (items.length > CAP) out.push(`... and ${items.length - CAP} more (--all lists them)`);
};
const words = (s) => placeholders(s).reduce((r, p) => r.split(p).join(' '), s.replace(/\{\{[^}]*\}\}/g, ' '));
let localeProblems = 0;
let clean = 0;
const blocks = [];
for (const t of translations) {
  const s = load(t.source);
  const m = load(t.file);
  if (!s || !m) continue;
  const r = compare(s, m, t.locale);
  const same = [...s].filter(([k, v]) => m.get(k) === v && /\p{L}{2}/u.test(words(v))).map(([k, v]) => `${k} = ${JSON.stringify(v)}`);
  localeProblems += r.missing.length + r.tokens.length;
  const b = [`### ${rel(t.file)}: ${r.missing.length} missing, ${r.extra.length} extra, ${r.tokens.length} placeholder, ${r.paras.length} paragraph, ${same.length} same as source`];
  const add = (title, items, cap = CAP) => {
    if (!items.length) return;
    b.push(`${title}:`, ...items.slice(0, cap).map((x) => '- ' + x));
    if (items.length > cap) b.push(`... and ${items.length - cap} more`);
  };
  add('missing', r.missing.map((k) => `${k} = ${JSON.stringify(s.get(k) ?? s.get((pluralOf(k) || { base: '' }).base + 'other') ?? '')}`));
  add('extra', r.extra);
  add('placeholders differ', r.tokens.map((x) => `${x.key}: expected [${x.want}], found [${x.got}]`));
  add('paragraph count differs', r.paras.map((x) => `${x.key}: expected ${x.want}, found ${x.got}`));
  add('same as source (a name, or not translated yet)', same, SAME_CAP);
  if (b.length > 1) blocks.push(b.join('\n'));
  else clean++;
  for (const g of terms) {
    const agreed = g.by[t.locale] || g.by[t.locale.split(/[-_]/)[0]];
    if (!agreed) continue;
    for (const [k, v] of s) {
      const got = m.get(k);
      if (got && got !== v && g.re.test(v) && !got.toLowerCase().includes(String(agreed).toLowerCase())) glossaryHits.push(`${rel(t.file)} ${k}: "${g.term}" should be "${agreed}", found ${JSON.stringify(got)}`);
    }
  }
}
// A whole file that a locale lacks (folder layout): every locale folder should have every source file.
const absent = [];
const localeDirs = new Map(); // source folder -> Map(locale folder -> locale)
for (const t of translations) {
  const srcDir = SOURCES.map((s) => t.source.lastIndexOf(path.sep + s + path.sep)).reduce((a, b) => Math.max(a, b), -1);
  if (srcDir < 0) continue;
  const base = t.source.slice(0, srcDir);
  if (!localeDirs.has(base)) localeDirs.set(base, new Set());
  localeDirs.get(base).add(t.locale);
}
for (const [base, codes] of localeDirs) {
  for (const s of sources) {
    if (!s.startsWith(base + path.sep)) continue;
    const inner = s.slice(base.length + 1).split(path.sep).slice(1).join(path.sep);
    if (!inner) continue;
    for (const c of codes) if (!fs.existsSync(path.join(base, c, inner))) absent.push(rel(path.join(base, c, inner)));
  }
}

// --- 4. Report ---
out.unshift(
  '# i18n audit',
  `${defined.size} source keys in ${sources.size} file(s), ${translations.length} translation file(s), ${asked.size} keys asked for in code`,
);
if (broken.length) section('UNREADABLE FILES', broken);
section('MISSING: asked for in code, not in the source language', missing.map(([k, a]) => `${k} (${a.file})`),
  asked.size > 20 && missing.length > asked.size / 2 ? 'Most keys are missing, so the app probably keeps its strings somewhere else (for example in .ts files). Do not add these keys before you know.' : '');
section('UNUSED: in the source language, never mentioned in code', unused,
  [
    dynamicCalls ? `${dynamicCalls} call(s) pass a variable to t(). Their keys cannot be read from the code, so check a key before you delete it.` : '',
    unused.length > keys.length / 3 ? 'More than a third of the keys are listed, so the app probably builds or looks up keys in a way this script cannot see. Do not delete from this list.' : '',
  ].filter(Boolean).join('\n'));
if (absent.length) section('MISSING FILES', absent);
out.push('', `## LOCALES (${clean} of ${clean + blocks.length} files match their source completely)`);
if (blocks.length) out.push(blocks.join('\n\n'));
if (terms.length) section('GLOSSARY: agreed term not found', glossaryHits, 'Inflected forms can be listed by mistake.');
console.log(out.join('\n'));
if (args.includes('--check') && (missing.length || localeProblems || absent.length || broken.length)) process.exitCode = 1;
