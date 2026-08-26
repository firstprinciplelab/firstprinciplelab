'use strict';
import { EditorPublisherContract } from '#editor';
export default class HtmlPublisher extends EditorPublisherContract {
  constructor() { super({ view: 'editor::published.article', formats: ["html", "text", "json"], requireWorkflow: true, integrity: true }); }
}
