'use strict';

import { randomInt } from 'node:crypto';
export class VerificationCodeGenerator { constructor(options = {}) { this.digits = Math.max(4, Math.min(10, Number(options.digits) || 6)); } generate() { const min = 10 ** (this.digits - 1); return String(randomInt(min, 10 ** this.digits)); } }
export default VerificationCodeGenerator;
