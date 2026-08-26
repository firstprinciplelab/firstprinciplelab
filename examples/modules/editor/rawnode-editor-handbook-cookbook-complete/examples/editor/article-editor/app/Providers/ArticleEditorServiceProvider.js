'use strict';

import ArticleCalloutBlock from '../Editor/Blocks/ArticleCalloutBlock.js';
import ArticleApiController from '../Http/Controllers/ArticleApiController.js';
import ArticleEditorController from '../Http/Controllers/ArticleEditorController.js';

/** Register application-owned Editor extensions before the Editor schema compiles. */
export class ArticleEditorServiceProvider {
  static dependencies = ['app'];
  static priority = 17;

  constructor(app) { this.app = app; }

  register() {
    this.app.singleton('article.editor.block.callout', () => ArticleCalloutBlock);
    this.app.tag?.('article.editor.block.callout', 'editor.block');

    this.app.singleton('article.controller.editor', () => new ArticleEditorController(this.app));
    this.app.singleton('article.controller.api', () => new ArticleApiController(this.app));
  }

  async boot() {
    const schema = this.app.resolve('editor.schema');
    if (!schema.hasBlock?.('article.callout')) {
      throw new Error('The article.callout block was not registered before Editor schema compilation.');
    }
  }
}

export default ArticleEditorServiceProvider;
