'use strict';
import { EditorPublisherContract } from '#editor';
export default class MarkdownPublisher extends EditorPublisherContract {
  constructor() { super({ view: 'editor::published.markdown', formats: ["markdown", "html", "text", "json"], requireWorkflow: true, integrity: true }); }
}
