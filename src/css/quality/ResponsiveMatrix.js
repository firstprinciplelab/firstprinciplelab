'use strict';
import { deepFreeze } from '../intelligence/support.js';
export class ResponsiveMatrix { constructor(options = {}) { this.maxCases = Math.max(1, Number(options.maxCases || 10_000)); } build(input = {}) { const axes = Object.entries(input).map(([name, values]) => [name, Array.isArray(values) ? values : [values]]); let cases = [{}]; for (const [name, values] of axes) { const next = []; for (const current of cases) for (const value of values) { next.push({ ...current, [name]: value }); if (next.length > this.maxCases) throw Object.assign(new RangeError('Responsive visual matrix limit exceeded.'), { code: 'CSS_VISUAL_MATRIX_LIMIT' }); } cases = next; } return deepFreeze({ axes: Object.fromEntries(axes), count: cases.length, cases }); } }
export default ResponsiveMatrix;
