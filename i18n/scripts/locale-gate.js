#!/usr/bin/env node
/*
 * locale-gate.js: compare translation files with their source language. No model, no network.
 *
 * Reports, per file: invalid JSON, missing keys, extra keys, placeholders that differ, paragraph counts that
 * differ. The source language itself is never checked, and a file without a source beside it is skipped.
 *
 * Usage:  node locale-gate.js FILE...     exit 1 when a file has problems
 *         node locale-gate.js --hook      PostToolUse hook: reads the hook input from stdin, exit 2 = tell the agent
 * Settings (environment): I18N_SOURCE (default en). I18N_GATE=off disables the hook.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { locate, readFlat, compare } = require('./lib.js');

const CAP = 20; // keys listed per problem

function list(title, items) {
  if (!items.length) return [];
  const lines = items.slice(0, CAP).map((x) => '  - ' + x);
  if (items.length > CAP) lines.push(`  ... and ${items.length - CAP} more`);
  return [`${title} (${items.length}):`, ...lines];
}

/** Report lines for one file. Empty when it is clean or not a translation file. */
function check(file) {
  const found = locate(file);
  if (!found) return [];
  let target;
  try { target = readFlat(file); } catch (e) { return [`Invalid JSON: ${e.message}`]; }
  let source;
  try { source = readFlat(found.source); } catch (_) { return []; } // a broken source is not this file's fault
  if (!source || !target) return [];
  const src = path.relative(path.dirname(file), found.source);
  const r = compare(source, target, found.locale);
  return [
    ...list(`Missing keys, present in ${src}`, r.missing),
    ...list(`Extra keys, not in ${src}`, r.extra),
    ...list(`Placeholders differ from ${src}`, r.tokens.map((t) => `${t.key}: expected [${t.want}], found [${t.got}]`)),
    ...list(`Paragraph count differs from ${src}`, r.paras.map((p) => `${p.key}: expected ${p.want}, found ${p.got}`)),
  ];
}

if (process.argv[2] === '--hook') {
  let lines = [];
  let file = '';
  try {
    if (process.env.I18N_GATE === 'off') process.exit(0);
    file = JSON.parse(fs.readFileSync(0, 'utf8')).tool_input.file_path || '';
    if (file && fs.existsSync(file)) lines = check(file);
  } catch (_) { process.exit(0); } // never get in the way of a session
  if (!lines.length) process.exit(0);
  console.error([
    `i18n: ${file} does not match its source language. The edit was saved.`,
    ...lines,
    'Fix what your edit caused or was meant to finish. If a problem was there before and is outside your task, leave it and mention it to the user.',
  ].join('\n'));
  process.exit(2);
}

const files = process.argv.slice(2);
if (!files.length) { console.error('Usage: node locale-gate.js FILE...'); process.exit(2); }
let failed = false;
for (const f of files) {
  const lines = check(path.resolve(f));
  if (!lines.length) continue;
  failed = true;
  console.log([f, ...lines].join('\n') + '\n');
}
process.exit(failed ? 1 : 0);
