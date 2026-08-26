'use strict';
import { ConfigObserverDefinition } from '../../../src/config/studio/contracts/Definitions.js';
export default class ConfigCommitObserver extends ConfigObserverDefinition {
  static id='config-commit'; static events=Object.freeze(['config:commit','config:reloaded']);
  static async handle(event,context={}){context.signal?.throwIfAborted?.();return{handled:true,event:event?.name||null,snapshotHash:event?.payload?.hash||null};}
}
