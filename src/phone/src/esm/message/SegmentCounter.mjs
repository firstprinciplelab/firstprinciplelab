
'use strict';

import { EncodingDetector } from './EncodingDetector.mjs';

export class SegmentCounter {
  static count(text) {
    const detection = EncodingDetector.detect(text);
    const single = detection.unicode ? 70 : 160;
    const multipart = detection.unicode ? 67 : 153;
    const segments = detection.units <= single ? 1 : Math.ceil(detection.units / multipart);
    return Object.freeze({ ...detection, segments, singleLimit: single, multipartLimit: multipart });
  }
}

export default SegmentCounter;
