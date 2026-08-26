'use strict';
class BaseReporter {
  onRunStart(_m) {}
  onEvent(_e) {}
  onFileResult(_r) {}
  onRetry(_i) {}
  onRunComplete(_s) {}
}
module.exports = { BaseReporter };
