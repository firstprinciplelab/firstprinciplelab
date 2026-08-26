'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { FrameParser } from '../utils/FrameParser.js';
import { FRAME_TYPE, frameMessage } from '../utils/Framer.js';

function packet(value, type = FRAME_TYPE.JSON) { const [header, body] = frameMessage(value, type); return Buffer.concat([header, body]); }

test('FrameParser handles fragmented and sticky v2 frames', () => {
  const frames = [];
  const parser = new FrameParser({ onFrame: (payload, type) => frames.push([type, Buffer.from(payload)]) });
  const all = Buffer.concat([packet({ a: 1 }), packet(Buffer.from('xyz'), FRAME_TYPE.BINARY), packet({ b: 2 })]);
  for (let offset = 0; offset < all.length; offset += 3) parser.push(all.subarray(offset, offset + 3));
  assert.equal(frames.length, 3);
  assert.equal(frames[0][0], FRAME_TYPE.JSON);
  assert.equal(JSON.parse(frames[0][1].toString()).a, 1);
  assert.equal(frames[1][0], FRAME_TYPE.BINARY);
  assert.equal(frames[1][1].toString(), 'xyz');
});

test('FrameParser auto-detects legacy v1 frames', () => {
  const frames = [];
  const body = Buffer.from(JSON.stringify({ legacy: true }));
  const header = Buffer.alloc(4); header.writeUInt32BE(body.length, 0);
  const parser = new FrameParser({ mode: 'auto', onFrame: (payload, type, meta) => frames.push({ payload, type, meta }) });
  parser.push(Buffer.concat([header, body]));
  assert.equal(frames.length, 1);
  assert.equal(frames[0].meta.mode, 'v1');
  assert.equal(frames[0].type, FRAME_TYPE.JSON);
  assert.equal(JSON.parse(frames[0].payload.toString()).legacy, true);
});

test('FrameParser rejects oversized and unknown frames', () => {
  const parser = new FrameParser({ mode: 'v2', maxFrameSize: 4 });
  const oversized = Buffer.alloc(5); oversized.writeUInt32BE(5, 0); oversized[4] = FRAME_TYPE.JSON;
  assert.throws(() => parser.push(oversized), /Frame too large/);
  parser.reset();
  const unknown = Buffer.alloc(5); unknown.writeUInt32BE(0, 0); unknown[4] = 250;
  assert.throws(() => parser.push(unknown), /Unknown frame type/);
});
