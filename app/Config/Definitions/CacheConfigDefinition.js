'use strict';
import { ConfigModuleDefinition } from '../../../src/config/studio/contracts/ConfigModuleDefinition.js';
export default class CacheConfigDefinition extends ConfigModuleDefinition {
  static id='cache'; static namespace='cache'; static source='config/cache.js'; static coverage='partial';
  static values=Object.freeze({enabled:Object.freeze({type:'boolean',required:false,lifecycle:'restart',mutableBy:Object.freeze(['source','local'])}),redis:Object.freeze({type:'object',required:false,lifecycle:'restart'})});
  static dependencies=Object.freeze(['redis']);
}
