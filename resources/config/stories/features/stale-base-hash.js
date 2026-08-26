'use strict';
import { ConfigStoryDefinition } from '../../../../src/config/studio/contracts/Definitions.js';
export default class StaleBaseHashConfigStory extends ConfigStoryDefinition {
  static id='features:stale-base-hash'; static target='feature-flags';
  static state=Object.freeze({environment:'testing',values:Object.freeze({features:Object.freeze({newCheckout:false,maintenanceMode:false,tenantOverrides:Object.freeze({})})})});
  static expected=Object.freeze({valid:true});
}
