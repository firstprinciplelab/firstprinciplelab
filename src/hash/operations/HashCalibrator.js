'use strict';

import { performance } from 'node:perf_hooks';
import { toOwnedBuffer, zeroize } from '../enc/Encoding.js';
import { hashError } from '../errors/HashError.js';

/**
 * Hardware-aware password-cost calibrator. It executes through the same
 * scheduler/executor as production requests while never mutating live policy.
 */
export class HashCalibrator {
  constructor(manager) {
    if (!manager?.derive) throw new TypeError('HashCalibrator requires a Hash manager');
    this.manager = manager;
  }

  async calibrate(options = {}) {
    const algorithm = normalizeAlgorithm(options.algorithm || options.algo || 'scrypt');
    if (algorithm === 'scrypt') return this.scrypt(options);
    if (algorithm === 'pbkdf2') return this.pbkdf2(options);
    throw hashError('UnsupportedAlgorithmError', `Calibration is not available for ${algorithm}`);
  }

  async scrypt(options = {}) {
    const policy = this.manager.resolvePolicy(options.profile || 'balanced');
    const limits = policy.limits.scrypt;
    const targetMs = finite(options.targetMs ?? options.target, 250, 1, 60_000);
    const samples = integer(options.samples, 2, 1, 20);
    const minLn = integer(options.minLn, Math.max(10, limits.minLn), limits.minLn, limits.maxLn);
    const maxLn = integer(options.maxLn, Math.min(20, limits.maxLn), minLn, limits.maxLn);
    const r = integer(options.r, policy.scrypt.r, limits.minR, limits.maxR);
    const p = integer(options.p, policy.scrypt.p, limits.minP, limits.maxP);
    const dkLen = integer(options.dkLen, policy.scrypt.dkLen, policy.limits.minHashBytes, policy.limits.maxHashBytes);
    const password = toOwnedBuffer(options.password || 'rawnode-hash-calibration');
    const salt = Buffer.alloc(integer(options.saltLen, policy.scrypt.saltLen, policy.limits.minSaltBytes, policy.limits.maxSaltBytes), 0x5a);
    const measurements = [];
    let recommendation = minLn;

    try {
      for (let ln = minLn; ln <= maxLn; ln++) {
        const sampleMs = [];
        for (let index = 0; index < samples; index++) {
          let derived;
          const started = performance.now();
          try {
            derived = await this.manager.derive({
              algorithm: 'scrypt',
              password,
              salt,
              params: { ln, N: 2 ** ln, r, p, dkLen },
            }, {
              operation: 'hash.calibrate.scrypt',
              mode: options.executionMode,
              timeoutMs: options.timeoutMs || Math.max(30_000, targetMs * 20),
              bytes: password.length + salt.length,
            });
          } finally {
            sampleMs.push(performance.now() - started);
            zeroize(derived);
          }
        }
        const stats = summarize(sampleMs);
        measurements.push({ ln, estimatedMemoryBytes: 128 * (2 ** ln) * r, ...stats });
        if (stats.medianMs <= targetMs) recommendation = ln;
        else break;
      }
    } finally {
      zeroize(password, salt);
    }

    return Object.freeze({
      algorithm: 'scrypt',
      targetMs,
      samples,
      recommendation: Object.freeze({ ln: recommendation, r, p, dkLen, saltLen: salt.length }),
      measurements: Object.freeze(measurements.map(Object.freeze)),
      generatedAt: new Date().toISOString(),
    });
  }

  async pbkdf2(options = {}) {
    const policy = this.manager.resolvePolicy(options.profile || 'balanced');
    const limits = policy.limits.pbkdf2;
    const targetMs = finite(options.targetMs ?? options.target, 250, 1, 60_000);
    const samples = integer(options.samples, 2, 1, 20);
    const minIterations = integer(options.minIterations, limits.minIterations, 1, limits.maxIterations);
    const maxIterations = integer(options.maxIterations, limits.maxIterations, minIterations, limits.maxIterations);
    const step = integer(options.step, 50_000, 1, maxIterations);
    const dkLen = integer(options.dkLen, policy.pbkdf2.dkLen, policy.limits.minHashBytes, policy.limits.maxHashBytes);
    const digest = String(options.digest || policy.pbkdf2.digest || 'sha256');
    const password = toOwnedBuffer(options.password || 'rawnode-hash-calibration');
    const salt = Buffer.alloc(integer(options.saltLen, policy.pbkdf2.saltLen, policy.limits.minSaltBytes, policy.limits.maxSaltBytes), 0x5a);
    const measurements = [];
    let recommendation = minIterations;

    try {
      for (let iter = minIterations; iter <= maxIterations; iter += step) {
        const sampleMs = [];
        for (let index = 0; index < samples; index++) {
          let derived;
          const started = performance.now();
          try {
            derived = await this.manager.derive({
              algorithm: 'pbkdf2', password, salt,
              params: { iter, dkLen, digest },
            }, {
              operation: 'hash.calibrate.pbkdf2',
              mode: options.executionMode,
              timeoutMs: options.timeoutMs || Math.max(30_000, targetMs * 20),
              bytes: password.length + salt.length,
            });
          } finally {
            sampleMs.push(performance.now() - started);
            zeroize(derived);
          }
        }
        const stats = summarize(sampleMs);
        measurements.push({ iterations: iter, ...stats });
        if (stats.medianMs <= targetMs) recommendation = iter;
        else break;
      }
    } finally {
      zeroize(password, salt);
    }

    return Object.freeze({
      algorithm: 'pbkdf2',
      targetMs,
      samples,
      recommendation: Object.freeze({ iter: recommendation, dkLen, digest, saltLen: salt.length }),
      measurements: Object.freeze(measurements.map(Object.freeze)),
      generatedAt: new Date().toISOString(),
    });
  }
}

function summarize(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const sum = sorted.reduce((total, value) => total + value, 0);
  const middle = Math.floor(sorted.length / 2);
  const medianMs = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return { minMs: sorted[0], medianMs, averageMs: sum / sorted.length, maxMs: sorted.at(-1) };
}
function integer(value, fallback, min, max) { const n = Number(value); return Number.isSafeInteger(n) && n >= min && n <= max ? n : fallback; }
function finite(value, fallback, min, max) { const n = Number(value); return Number.isFinite(n) && n >= min && n <= max ? n : fallback; }
function normalizeAlgorithm(value) { const name = String(value).toLowerCase(); return name === 'pbkdf2-sha256' ? 'pbkdf2' : name; }
export default HashCalibrator;
