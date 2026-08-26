'use strict';
import { EditorPublisherContract } from '#editor';
export default class StaticPagePublisher extends EditorPublisherContract {
  constructor() { super({ view: 'editor::published.article', formats: ["html", "markdown", "text", "json"], requireWorkflow: true, integrity: true }); }
}
