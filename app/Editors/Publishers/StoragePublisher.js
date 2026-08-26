'use strict';
import { EditorPublisherContract } from '#editor';
export default class StoragePublisher extends EditorPublisherContract {
  constructor() { super({ view: 'editor::published.article', formats: ["html", "markdown", "text", "json"], requireWorkflow: true, integrity: true, storage: 'public://public/editor-publications' }); }
}
