'use strict';
import { ByteSize, bytes, parseBytes } from '../fluent/ByteSize.js';
export { ByteSize, bytes, parseBytes };
export function formatBytes(value, options = {}) { return new ByteSize(Number(value) || 0).format(options); }
