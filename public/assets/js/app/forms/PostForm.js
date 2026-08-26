'use strict';

// resources/assets/js/app/forms/PostForm.js
export class PostForm {
  constructor(values = {}) { this.values = { ...values }; this.errors = Object.create(null); }
  validate() { this.errors = Object.create(null); return Object.freeze({ ok: true, errors: this.errors }); }
  toJSON() { return { ...this.values }; }
}
export default PostForm;
