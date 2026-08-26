'use strict';
import { ConfigModuleDefinition } from '../../../src/config/studio/contracts/ConfigModuleDefinition.js';
export default class FeatureFlagsConfigDefinition extends ConfigModuleDefinition {
  static id='feature-flags'; static version='1.0.0'; static namespace='features'; static source='config/features.js'; static coverage='complete';
  static values=Object.freeze({
    newCheckout:Object.freeze({type:'boolean',required:true,default:false,lifecycle:'reloadable',mutableBy:Object.freeze(['source','local','runtime','distributed'])}),
    maintenanceMode:Object.freeze({type:'boolean',required:true,default:false,lifecycle:'reloadable',mutableBy:Object.freeze(['local','runtime','distributed'])}),
    tenantOverrides:Object.freeze({type:'object',required:false,default:Object.freeze({}),lifecycle:'reloadable',scope:'tenant',mutableBy:Object.freeze(['runtime','distributed']),maxBytes:1048576}),
  });
  static mutation=Object.freeze({allow:Object.freeze(['features.newCheckout','features.maintenanceMode','features.tenantOverrides.**']),deny:Object.freeze([]),requireReason:true,requireBaseHash:true,requireSequence:true});
  static policies=Object.freeze({tenantResolverRequired:true,distributedPatchSignatureRequired:true});
}
