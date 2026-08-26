'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');

function splitPattern(pat) {
  // very small glob: supports **, *, ?, and **/ prefix/suffix
  return pat.split('/').filter(Boolean);
}
function matchSegment(name, seg) {
  if (seg === '**') { return true; }
  // convert '*' and '?' to regex
  const re = new RegExp('^' + seg.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
  return re.test(name);
}
function shouldIgnore(file, patterns) {
  for (const pat of patterns) {
    if (minimatch(file, pat) === true) { return true; }
  }
  return false;
}
function minimatch(file, pattern) {
  const fileSegs = file.split(path.sep).filter(Boolean);
  const patSegs = splitPattern(pattern.replace(/\\/g, '/'));
  return matchFrom(0, 0);
  function matchFrom(fi, pi) {
    if (pi === patSegs.length && fi === fileSegs.length) { return true; }
    if (pi === patSegs.length) { return false; }
    const seg = patSegs[pi];
    if (seg === '**') {
      // match zero or more segments
      for (let k = fi; k <= fileSegs.length; k++) {
        if (matchFrom(k, pi + 1) === true) { return true; }
      }
      return false;
    }
    if (fi >= fileSegs.length) { return false; }
    if (matchSegment(fileSegs[fi], seg) === true) {
      return matchFrom(fi + 1, pi + 1);
    }
    return false;
  }
}

/**
 * @param {string} root
 * @param {string[]} include
 * @param {string[]} exclude
 */
async function walk(root, include, exclude) {
  /** @type {string[]} */
  const files = [];
  async function rec(dir) {
    let ents;
    try { ents = await fs.readdir(dir, { withFileTypes: true }); }
    catch { return; }
    for (const e of ents) {
      const full = path.join(dir, e.name);
      const rel = path.relative(root, full);
      if (shouldIgnore(rel, exclude) === true) { continue; }
      if (e.isDirectory()) {
        await rec(full);
      } else {
        for (const inc of include) {
          if (minimatch(rel, inc) === true) {
            files.push(full);
            break;
          }
        }
      }
    }
  }
  await rec(root);
  return files;
}

module.exports = { walk, minimatch };
