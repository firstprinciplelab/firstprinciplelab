export class HistoryState {
  constructor(options = {}) {
    this.history = options.history || history;
    this.namespace = options.namespace || '__rawnodeSdspa';
  }

  read(state = this.history.state) { return state?.[this.namespace] || null; }
  replace(page, uiState = {}, extra = {}) {
    const state = this._state(page, uiState, extra);
    this.history.replaceState({ ...(this.history.state || {}), [this.namespace]: state }, '', page.url || location.href);
    return state;
  }
  push(page, uiState = {}, extra = {}) {
    const state = this._state(page, uiState, extra);
    this.history.pushState({ [this.namespace]: state }, '', page.url || location.href);
    return state;
  }
  saveCurrent(uiState = {}) {
    const current = this.read();
    if (!current) return null;
    const next = { ...current, ui: uiState, savedAt: Date.now() };
    this.history.replaceState({ ...(this.history.state || {}), [this.namespace]: next }, '', location.href);
    return next;
  }
  _state(page, ui, extra) {
    return {
      version: 1,
      id: page.id,
      url: page.url || location.href,
      layout: { key: page.layout.key, build: page.layout.build, importMap: page.layout.importMap, target: page.layout.target, pageTarget: page.layout.pageTarget },
      title: page.title,
      fingerprint: page.fingerprint || null,
      ui,
      createdAt: Date.now(),
      ...extra,
    };
  }
}
export default HistoryState;
