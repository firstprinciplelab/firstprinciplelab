'use strict';
import { BlockingConflictError } from '../Errors/OnboardingErrors.js';
export class ConflictOfInterestPolicy {
  assertMayReview(declaration) { if (declaration?.blocks?.() || ['POTENTIAL','CONFIRMED','RECUSED'].includes(String(declaration?.status||'').toUpperCase())) throw new BlockingConflictError(); return true; }
  normalizeStatus(status) { const value=String(status||'NONE').toUpperCase(); if (!['NONE','POTENTIAL','CONFIRMED','RECUSED','RESOLVED'].includes(value)) throw new TypeError(`Unsupported conflict status '${value}'.`); return value; }
}
export default ConflictOfInterestPolicy;
