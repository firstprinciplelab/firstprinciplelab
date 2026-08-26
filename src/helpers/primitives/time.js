'use strict';
import { Duration, duration, parseDurationMs } from '../fluent/Duration.js';
export { Duration, duration, parseDurationMs };
export function now() { return new Date(); }
export function timestamp() { return Date.now(); }
export function deadline(value, options = {}) { const milliseconds = parseDurationMs(value, Number(value) || 0, options); return Object.freeze({ createdAt: Date.now(), deadlineAt: Date.now() + Math.max(0, milliseconds), timeoutMs: Math.max(0, milliseconds), remaining(nowValue = Date.now()) { return Math.max(0, this.deadlineAt - nowValue); }, expired(nowValue = Date.now()) { return this.deadlineAt <= nowValue; } }); }
export function unix(value = Date.now()) { return Math.floor(new Date(value).getTime() / 1_000); }
export function isExpired(value, at = Date.now()) { return new Date(value).getTime() <= new Date(at).getTime(); }
