'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { frameV3 } from '../protocol/v3/FrameWriter.js';
import { V3FrameParser } from '../protocol/v3/FrameParser.js';
import { V3_KIND, V3_CODEC } from '../protocol/v3/FrameHeader.js';
import { StreamRegistry } from '../protocol/v3/StreamRegistry.js';

test('V3 frames survive arbitrary fragmentation and verify checksum', () => {
  const body = Buffer.from('enterprise-v3');
  const [header, payload] = frameV3(body, { kind: V3_KIND.BINARY, codec: V3_CODEC.BINARY, streamId: 7, messageId: 9 });
  const frames = [];
  const parser = new V3FrameParser({ onFrame: (value, meta) => frames.push({ value: Buffer.from(value), meta }) });
  const wire = Buffer.concat([header, payload]);
  for (const byte of wire) parser.push(Buffer.from([byte]));
  assert.equal(frames.length, 1);
  assert.equal(frames[0].value.toString(), 'enterprise-v3');
  assert.equal(frames[0].meta.streamId, 7);
});

test('V3 parser rejects checksum corruption', () => {
  const [header, payload] = frameV3(Buffer.from('safe'));
  payload[0] ^= 0xff;
  const parser = new V3FrameParser();
  assert.throws(() => parser.push(Buffer.concat([header, payload])), /CHECKSUM/);
});

test('StreamRegistry bounds and cancels multiplexed streams', () => {
  const registry = new StreamRegistry({ maxStreams: 1 });
  const stream = registry.open();
  assert.throws(() => registry.open(), (error) => error.code === 'TCP_STREAM_CAPACITY');
  assert.equal(registry.cancel(stream.id), true);
  assert.equal(registry.snapshot().active, 0);
});
