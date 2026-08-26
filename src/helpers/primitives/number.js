'use strict';
export function clamp(value, minimum, maximum) { const number = Number(value); return Math.min(Number(maximum), Math.max(Number(minimum), number)); }
export function between(value, minimum, maximum, inclusive = true) { const number = Number(value); return inclusive ? number >= Number(minimum) && number <= Number(maximum) : number > Number(minimum) && number < Number(maximum); }
export function integer(value, fallback = 0, minimum = Number.MIN_SAFE_INTEGER, maximum = Number.MAX_SAFE_INTEGER) { const number = Number(value); return Number.isSafeInteger(number) && number >= minimum && number <= maximum ? number : fallback; }
export function finite(value, fallback = 0) { const number = Number(value); return Number.isFinite(number) ? number : fallback; }
export function percentage(value, total, precision = 2) { if (!Number(total)) return 0; const factor = 10 ** Math.max(0, Number(precision) || 0); return Math.round((Number(value) / Number(total)) * 100 * factor) / factor; }
export const normalizeNumber = finite;
