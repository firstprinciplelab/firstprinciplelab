'use strict';
import { FrameParser } from '../../utils/FrameParser.js';
export class V1FrameParser extends FrameParser { constructor(options = {}) { super({ ...options, mode: 'v1' }); } }
export default V1FrameParser;
