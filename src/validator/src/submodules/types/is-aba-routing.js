



const {assertString }= require('../helpers');
const { REGEX } = require('../regex');


exports.isAbaRouting = (str) => {
  assertString(str);

  if (!REGEX.isRoutingReg.test(str)) return false;

  let checkSumVal = 0;
  for (let i = 0; i < str.length; i++) {
    if (i % 3 === 0) checkSumVal += str[i] * 3;
    else if (i % 3 === 1) checkSumVal += str[i] * 7;
    else checkSumVal += str[i] * 1;
  }
  return (checkSumVal % 10 === 0);
}







