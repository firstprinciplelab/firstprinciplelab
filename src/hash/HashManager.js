'use strict';
import { HashManager } from './hash/index.js';
export { HashManager };
export function createHash(options = {}) { return new HashManager(options); }
export default HashManager;
