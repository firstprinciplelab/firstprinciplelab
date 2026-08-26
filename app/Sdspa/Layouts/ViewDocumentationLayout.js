'use strict';

export default class ViewDocumentationLayout {
  static id = 'rawnode.docs.vuexy.vertical';
  static view = 'layouts.docs';
  static target = '#rn-layout';
  static pageTarget = '#app';
  static regions = Object.freeze(['#layout-menu', '#docs-toc-nav', '#docs-mobile-toc-nav']);
  static describe() {
    return Object.freeze({ kind: 'sdspa-layout', id: this.id, view: this.view, target: this.target, pageTarget: this.pageTarget, regions: this.regions });
  }
}
