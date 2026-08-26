'use strict';

export default class ViewDocumentationApplication {
  static id = 'view-documentation';
  static basePath = '/docs/1.x/view';
  static layout = 'rawnode.docs.vuexy.vertical';
  static target = '#app';
  static layoutTarget = '#rn-layout';
  static formats = Object.freeze(['docs']);
  static integrations = Object.freeze(['view', 'sdspa', 'reactive', 'live', 'editor']);
  static describe() {
    return Object.freeze({
      kind: 'sdspa-application', id: this.id, basePath: this.basePath,
      layout: this.layout, target: this.target, layoutTarget: this.layoutTarget,
      formats: this.formats, integrations: this.integrations,
    });
  }
}
