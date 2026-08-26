
'use strict'
exports.isRegExp = (obj) => Object.prototype.toString.call(obj) === '[object RegExp]';
exports.checkHost = (host, matches) =>  {
  for (let i = 0; i < matches.length; i++) {
    let match = matches[i];
    if (host === match || (isRegExp(match) && match.test(host))) {
      return true;
    }
  }
  return false;
}


