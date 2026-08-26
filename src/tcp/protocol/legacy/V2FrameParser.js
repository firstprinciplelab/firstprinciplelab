'use strict';
import { FrameParser } from '../../utils/FrameParser.js';
export class V2FrameParser extends FrameParser { constructor(options = {}) { super({ ...options, mode: 'v2' }); } }
export default V2FrameParser;
