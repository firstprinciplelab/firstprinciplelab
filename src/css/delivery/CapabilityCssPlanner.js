'use strict';
import { deepFreeze } from '../intelligence/support.js';
export class CapabilityCssPlanner { plan(chunks = [], capabilities = []) { const available = new Set(capabilities.map(String)); const selected = [], denied = []; for (const chunk of chunks) { const required = chunk.capabilities || []; if (required.every((item) => available.has(String(item)))) selected.push(chunk); else denied.push({ chunk: chunk.id, missing: required.filter((item) => !available.has(String(item))) }); } return deepFreeze({ selected, denied, capabilities: [...available] }); } }
export default CapabilityCssPlanner;
