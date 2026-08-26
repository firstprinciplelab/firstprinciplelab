'use strict';

let application = null;
export class CodeHighlighterFacade {
  static setApplication(app) { application = app; return this; }
  static resolve() {
    const manager = application?.resolve?.('code-highlighter') || application?.container?.resolve?.('code-highlighter') || globalThis.app?.resolve?.('code-highlighter');
    if (!manager) throw new Error('CodeHighlighter facade root is not available.');
    return manager;
  }
}
export const CodeHighlighter = new Proxy(CodeHighlighterFacade, {
  get(target, property, receiver) {
    if (Reflect.has(target, property)) return Reflect.get(target, property, receiver);
    const manager = target.resolve(); const value = Reflect.get(manager, property, manager); return typeof value === 'function' ? value.bind(manager) : value;
  },
});
export const Highlighter = CodeHighlighter;
export default CodeHighlighter;
