'use strict';

export default class ViewDocumentationPageModule {
  static id = 'rawnode-view-docs-page';
  static specifier = '/assets/js/docs/view/index.js';
  static scope = 'page';
  static required = true;
  static timeoutMs = 15_000;
  static describe() {
    return Object.freeze({ kind: 'sdspa-module', id: this.id, specifier: this.specifier, scope: this.scope, required: this.required, timeoutMs: this.timeoutMs });
  }
}
