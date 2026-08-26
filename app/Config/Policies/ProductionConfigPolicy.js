'use strict';
import { ConfigPolicyDefinition } from '../../../src/config/studio/contracts/Definitions.js';
export default class ProductionConfigPolicy extends ConfigPolicyDefinition {
  static id='production'; static environments=Object.freeze(['production']);
  static rules=Object.freeze({requireSignedSnapshots:true,requireSignedPatches:true,requireLastKnownGood:true,allowRuntimeMutation:false,allowLocalMutation:false});
}
