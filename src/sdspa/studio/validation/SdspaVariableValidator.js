'use strict';
import { SdspaVariableContract } from '../contracts/SdspaVariableContract.js';
export class SdspaVariableValidator { validate(contract, values, options = {}) { return SdspaVariableContract.from(contract).validate(values, options); } }
export default SdspaVariableValidator;
