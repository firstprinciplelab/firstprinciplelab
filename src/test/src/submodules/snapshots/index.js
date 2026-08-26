'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { serialize } = require('../serializer');

const UPDATE = process.env.RNT_CONFIG_JSON ? JSON.parse(process.env.RNT_CONFIG_JSON).updatesSnapshots === true : false;

/**
 * Persist or compare serialized value in a snapshot file next to the test file.
 * The worker current file path comes from the stack; we fallback to process.cwd() if needed.
 * @param {any} value
 * @param {string|undefined} name
 */
function toSnapshot(value, name) {
  const callsite = getCallsite();
  const file = callsite.file;
  const testName = callsite.testName || 'unknown';
  const key = name || testName;

  const dir = path.join(path.dirname(file), '__snapshots__');
  const snapFile = path.join(dir, path.basename(file) + '.snap');

  const text = serialize(value);
  return compareOrWrite(snapFile, key, text);
}

async function ensureDir(p) { try { await fs.mkdir(p, { recursive: true }); } catch {} }

/**
 * @param {string} snapFile
 * @param {string} key
 * @param {string} text
 */
function compareOrWrite(snapFile, key, text) {
  // sync-on-purpose small IO; content is tiny and per-test; if strictNonBlocking is true, guards will detect
  try {
    let existing = '';
    try { existing = require('node:fs').readFileSync(snapFile, 'utf8'); } catch {}
    const map = parseSnapshot(existing);
    if (UPDATE === true) {
      map[key] = text;
      writeSnapshotSync(snapFile, map);
      return true;
    }
    if (typeof map[key] === 'string' && map[key] === text) { return true; }
    return false;
  } catch {
    return false;
  }
}

function writeSnapshotSync(file, map) {
  const dir = require('node:path').dirname(file);
  try { require('node:fs').mkdirSync(dir, { recursive: true }); } catch {}
  const lines = [];
  for (const k of Object.keys(map)) {
    lines.push(`> ${k}`);
    lines.push(map[k]);
    lines.push('---');
  }
  require('node:fs').writeFileSync(file, lines.join('\n'), 'utf8');
}

function parseSnapshot(s) {
  /** @type {Record<string,string>} */
  const out = {};
  if (!s) { return out; }
  const parts = s.split('\n---\n');
  for (const chunk of parts) {
    if (chunk.trim().length === 0) { continue; }
    const lines = chunk.split('\n');
    const head = lines.shift();
    if (head && head.startsWith('> ')) {
      const key = head.slice(2);
      out[key] = lines.join('\n');
    }
  }
  return out;
}

function getCallsite() {
  const err = new Error();
  const stack = String(err.stack || '').split('\n');
  // Find first frame outside this file
  let file = process.cwd();
  for (const line of stack) {
    const m = line.match(/\((.*?):\d+:\d+\)/) || line.match(/at (.*?):\d+:\d+/);
    if (m && typeof m[1] === 'string' && m[1].includes('__snapshots__') === false && m[1].includes('snapshots.js') === false) {
      file = m[1];
      break;
    }
  }
  // Attempt to get current test name from global DSL (best-effort)
  const testName = (global && global.__RNT_CURRENT_TEST_NAME) || null;
  return { file, testName };
}

module.exports = { toSnapshot };
