'use strict';

import { LiveComponent, action, prop, form } from '#live';

export default class PageFeedback extends LiveComponent {
  static key = 'docs-page-feedback';
  static view = 'live.docs.page-feedback';
  static explicitActions = true;
  static props = {
    pageId: prop('string').required().immutable().maxBytes(128),
  };
  static actions = {
    submit: action(),
    reset: action(),
  };
  static syncAllow = ['feedback.data.rating', 'feedback.data.comment'];
  static syncMaxFields = 2;
  static syncMaxDepth = 4;
  static syncMaxValueBytes = 1024;

  async mount() {
    await super.mount({
      feedback: form({ rating: '', comment: '' })
        .rules({ rating: 'required|string|max:16', comment: 'string|max:500' })
        .submit('submit')
        .toJSON(),
      submitted: false,
      message: '',
    });
  }

  submit() {
    const rating = String(this.state.feedback?.data?.rating || '').trim();
    const comment = String(this.state.feedback?.data?.comment || '').trim().slice(0, 500);
    if (!['helpful', 'not-helpful'].includes(rating)) {
      this.error('feedback.rating', 'Select whether this page was helpful.');
      return false;
    }
    this.clearErrors();
    this.state.submitted = true;
    this.state.message = 'Thank you. Your feedback was recorded for this documentation session.';
    this.emit('docs:feedback-submitted', { pageId: this.props.pageId, rating, hasComment: comment.length > 0 });
    this.state.feedback.data.comment = '';
    return true;
  }

  reset() {
    this.clearErrors();
    this.state.feedback.data.rating = '';
    this.state.feedback.data.comment = '';
    this.state.submitted = false;
    this.state.message = '';
  }
}
