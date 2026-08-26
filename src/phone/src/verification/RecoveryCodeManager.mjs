'use strict';

import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
export class RecoveryCodeManager { generate(count = 8) { return Array.from({ length: count }, () => randomBytes(6).toString('hex').toUpperCase()); } hash(code) { return createHash('sha256').update(String(code).replace(/\s+/g, '').toUpperCase()).digest('hex'); } verify(code, hash) { const a = Buffer.from(this.hash(code)); const b = Buffer.from(String(hash)); return a.length === b.length && timingSafeEqual(a, b); } }
export default RecoveryCodeManager;
