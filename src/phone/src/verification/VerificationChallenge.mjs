'use strict';
export class VerificationChallenge { constructor(data = {}) { Object.assign(this, data); } toJSON() { const { hash, ...safe } = this; return safe; } }
export default VerificationChallenge;
