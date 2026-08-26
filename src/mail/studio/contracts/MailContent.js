'use strict';

const { clone, isPlainObject } = require('../support');

class MailContent {
  constructor(options = {}) {
    const source = isPlainObject(options) ? options : {};
    this.view = source.view ?? source.htmlView ?? null;
    this.markdown = source.markdown ?? source.markdownView ?? null;
    this.textView = source.textView ?? null;
    this.subjectView = source.subjectView ?? null;
    this.preheaderView = source.preheaderView ?? null;
    this.html = source.html ?? null;
    this.text = source.text ?? null;
    this.subject = source.subject ?? null;
    this.preheader = source.preheader ?? null;
    this.layout = source.layout ?? null;
    this.data = Object.freeze({ ...(source.data || source.context || {}) });
    this.markdownOptions = Object.freeze({ ...(source.markdownOptions || {}) });
    this.renderOptions = Object.freeze({ ...(source.renderOptions || {}) });
    this.textFallback = source.textFallback !== false;
    Object.freeze(this);
  }

  static create(options = {}) { return options instanceof MailContent ? options : new MailContent(options); }

  toJSON() {
    return clone({
      view: this.view,
      markdown: this.markdown,
      textView: this.textView,
      subjectView: this.subjectView,
      preheaderView: this.preheaderView,
      html: this.html,
      text: this.text,
      subject: this.subject,
      preheader: this.preheader,
      layout: this.layout,
      data: this.data,
      markdownOptions: this.markdownOptions,
      renderOptions: this.renderOptions,
      textFallback: this.textFallback,
    });
  }
}

module.exports = MailContent;
module.exports.MailContent = MailContent;
