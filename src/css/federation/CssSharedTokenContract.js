'use strict';
import { deepFreeze } from '../intelligence/support.js';
export class CssSharedTokenContract {
  compare(required = {}, provided = {}) { const issues = []; for (const [name, rule] of Object.entries(required || {})) { if (!(name in provided)) { issues.push({ level: 'error', code: 'CSS_FEDERATION_TOKEN_MISSING', token: name }); continue; } const expected = typeof rule === 'string' ? rule : rule.type || 'any'; const actual = tokenType(provided[name]); if (expected !== 'any' && expected !== actual) issues.push({ level: 'error', code: 'CSS_FEDERATION_TOKEN_TYPE_MISMATCH', token: name, expected, actual }); if (rule?.enum && !rule.enum.includes(provided[name])) issues.push({ level: 'error', code: 'CSS_FEDERATION_TOKEN_VALUE_DENIED', token: name }); } return deepFreeze({ ok: !issues.some((issue) => issue.level === 'error'), issues }); }
}
function tokenType(value) { const text = String(value); if (/^#|^rgb|^hsl|^oklch|^color\(/i.test(text)) return 'color'; if (/^-?\d+(?:\.\d+)?(?:px|rem|em|%|vw|vh|ch|ex|cm|mm|in|pt|pc)$/i.test(text)) return 'dimension'; if (/^-?\d+(?:\.\d+)?(?:ms|s)$/i.test(text)) return 'duration'; return typeof value; }
export default CssSharedTokenContract;
