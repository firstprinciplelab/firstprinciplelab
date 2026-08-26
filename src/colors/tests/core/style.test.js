'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createColors } from '../../index.js';

test('style nodes are interned and compiled output is reusable', async () => {
  const colors = createColors({ legacy: false, forcedLevel: 1 });
  try {
    assert.equal(colors.bold, colors.bold);
    assert.equal(colors.bold.red, colors.bold.red);
    assert.equal(colors.fg('#ff3366'), colors.fg('#ff3366'));

    const compiled = colors.bold.red.compile({ level: 1 });
    assert.equal(compiled.apply('hello'), colors.bold.red('hello', { forceLevel: 1 }));
    assert.equal(Object.isFrozen(compiled), true);
  } finally {
    await colors.dispose();
  }
});

test('scoped instances do not mutate the default or each other', async () => {
  const plain = createColors({ legacy: false, forcedLevel: 0 });
  const ansi = plain.withLevel(1);
  try {
    assert.equal(plain.red('x'), 'x');
    assert.match(ansi.red('x'), /\x1b\[/);
    ansi.alias('brand', ['bold', { fg: '#ff3366' }]);
    assert.equal(typeof ansi.brand, 'function');
    assert.equal(Object.prototype.hasOwnProperty.call(plain, 'brand'), false);
  } finally {
    await ansi.dispose();
    await plain.dispose();
  }
});

test('fluent composition, conditions, and semantic roles are callable', async () => {
  const colors = createColors({ legacy: false, forcedLevel: 1 });
  try {
    const danger = colors.compose('bold', 'underline', { fg: '#ff0000' });
    assert.equal(colors.strip(danger('danger')), 'danger');
    assert.equal(colors.when(true, 'bold'), colors.bold);
    assert.equal(colors.unless(true, 'bold'), colors);
    assert.equal(colors.strip(colors.role('success')('done')), 'done');
  } finally {
    await colors.dispose();
  }
});

test('formatter supports styles, nesting, and printf placeholders', async () => {
  const colors = createColors({ legacy: false, forcedLevel: 1 });
  try {
    assert.equal(colors.strip(colors.format('{red hello}')), 'hello');
    assert.equal(colors.strip(colors.format('{bold outer {red inner}}')), 'outer inner');
    assert.equal(colors.strip(colors.format('{cyan value=%d}', 42)), 'value=42');
    assert.equal(colors.strip(colors.red.format('{bold hello}')), 'hello');
  } finally {
    await colors.dispose();
  }
});

test('color parsing and conversions cover modern syntax', async () => {
  const colors = createColors({ legacy: false });
  try {
    assert.deepEqual(colors.parse('#ff3366'), { space: 'rgb', r: 255, g: 51, b: 102, a: 1 });
    assert.deepEqual(colors.parse('rgb(255 0 0)'), { space: 'rgb', r: 255, g: 0, b: 0, a: 1 });
    assert.deepEqual(colors.parse('hsl(120 100% 50%)'), { space: 'rgb', r: 0, g: 255, b: 0, a: 1 });
    assert.equal(colors.to('oklch', colors.parse('#ff3366')).space, 'oklch');
    assert.equal(Number.isFinite(colors.contrast('#000', '#fff')), true);
  } finally {
    await colors.dispose();
  }
});

test('perceptual gradients preserve grapheme content', async () => {
  const colors = createColors({ legacy: false, forcedLevel: 1 });
  try {
    const rendered = colors.gradient(['#ff0000', '#0000ff']).apply('A🙂B');
    assert.equal(colors.strip(rendered), 'A🙂B');
  } finally {
    await colors.dispose();
  }
});
