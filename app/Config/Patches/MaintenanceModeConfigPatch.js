'use strict';
import { ConfigPatchDefinition } from '../../../src/config/studio/contracts/Definitions.js';
export default class MaintenanceModeConfigPatch extends ConfigPatchDefinition {
  static id='maintenance-mode';
  static operations=Object.freeze([Object.freeze({op:'set',path:'features.maintenanceMode',value:true})]);
  static policy=Object.freeze({requireSignature:true,requireNonce:true,requireBaseHash:true,requireSequence:true});
}
