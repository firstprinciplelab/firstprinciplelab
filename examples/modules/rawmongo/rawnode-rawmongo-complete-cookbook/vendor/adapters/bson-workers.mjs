'use strict';
import moduleValue from "../bson/src/enterprise/workers/index.js";
export default moduleValue;
export const {
  CodecWorkerPool,
  containsBsonValue,
  requiresMainThreadSerialization,
  unpackGraph
} = moduleValue;
