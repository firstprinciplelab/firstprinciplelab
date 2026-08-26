'use strict';
import { FrontendStudioManager } from '../../../frontend/studio/FrontendStudioManager.js';
export async function diagnoseFrontend(root, options = {}) { const manager = new FrontendStudioManager({ root, config: options.config || {} }); try { return await manager.doctor(options); } finally { await manager.close(); } }
export default diagnoseFrontend;
