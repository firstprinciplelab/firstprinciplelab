'use strict';
export class KeywordRouter { constructor(options = {}) { this.routes = new Map(); this.fallback = options.fallback || null; } on(keyword, handler) { this.routes.set(String(keyword).trim().toUpperCase(), handler); return this; } async dispatch(message, context = {}) { const keyword = message.body.trim().split(/\s+/)[0]?.toUpperCase() || ''; const handler = this.routes.get(keyword) || this.fallback; return handler ? handler(message, context) : null; } }
export default KeywordRouter;
