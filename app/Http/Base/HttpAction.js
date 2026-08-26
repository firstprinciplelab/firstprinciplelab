'use strict';
export default class HttpAction {
  static dependencies = ['app'];
  constructor(app = null) { this.app = app; }
  resolve(key, fallback = null) { try { return this.app?.resolve?.(key) ?? fallback; } catch { return fallback; } }
}
