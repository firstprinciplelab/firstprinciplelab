'use strict';
import { parseBoolean } from '../support/index.js';
export class ConfigCommandGuard {
  constructor(options={}){this.runtime=options.runtime??parseBoolean(process.env.CONFIG_STUDIO_RUNTIME_MUTATIONS,false);this.local=options.local??parseBoolean(process.env.CONFIG_STUDIO_LOCAL_MUTATIONS,false);this.distributed=options.distributed??parseBoolean(process.env.CONFIG_STUDIO_DISTRIBUTED_MUTATIONS,false);this.requireReason=options.requireReason??parseBoolean(process.env.CONFIG_STUDIO_REQUIRE_REASON,true);}
  assert({channel,reason,apply,remote=false}){if(remote)throw new Error('Remote Config Studio mutations are denied.');if(apply!==true)throw new Error('Config mutation requires --apply.');if(this.requireReason&&!String(reason||'').trim())throw new Error('Config mutation requires a non-empty reason.');if(this[channel]!==true)throw new Error(`Config Studio [${channel}] mutations are disabled.`);return true;}
}
export default ConfigCommandGuard;
