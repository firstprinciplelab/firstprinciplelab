'use strict';

import { clone, deepFreeze } from '../support/index.js';

export class PhoneContent {
  constructor(input = {}) {
    if (typeof input === 'string') input = { text: input };
    this.text = input.text == null ? null : String(input.text);
    this.view = input.view == null ? null : String(input.view);
    this.markdown = input.markdown == null ? null : input.markdown;
    this.layout = input.layout == null ? null : String(input.layout);
    this.mmsCaption = input.mmsCaption == null ? null : String(input.mmsCaption);
    this.mmsCaptionView = input.mmsCaptionView == null ? null : String(input.mmsCaptionView);
    this.data = deepFreeze(clone(input.data || {}, { circular: 'throw' }));
    this.renderOptions = deepFreeze(clone(input.renderOptions || {}, { circular: 'throw' }));
    this.markdownOptions = deepFreeze(clone(input.markdownOptions || {}, { circular: 'throw' }));
    this.maxSegments = optionalInteger(input.maxSegments);
    this.maxBodyBytes = optionalInteger(input.maxBodyBytes);
    this.normalize = input.normalize !== false;
    Object.freeze(this);
  }

  static create(value = {}) { return value instanceof PhoneContent ? value : new PhoneContent(value); }
  toJSON() {
    return {
      text: this.text,
      view: this.view,
      markdown: typeof this.markdown === 'string' ? this.markdown : this.markdown ? '[markdown-definition]' : null,
      layout: this.layout,
      mmsCaption: this.mmsCaption,
      mmsCaptionView: this.mmsCaptionView,
      data: clone(this.data),
      maxSegments: this.maxSegments,
      maxBodyBytes: this.maxBodyBytes,
      normalize: this.normalize,
    };
  }
}

function optionalInteger(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

export default PhoneContent;
