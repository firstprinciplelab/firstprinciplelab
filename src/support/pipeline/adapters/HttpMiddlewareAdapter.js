'use strict';

import { MiddlewareCompiler } from '../../MiddlewareCompiler.js';

export class HttpMiddlewareAdapter {
  constructor(container, options = {}) { this.compiler = new MiddlewareCompiler(container, options); }
  compile(stack, destination) { return this.compiler.compile(stack, destination); }
}
export default HttpMiddlewareAdapter;
