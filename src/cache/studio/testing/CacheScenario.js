'use strict';
export class CacheScenario { constructor(options={}){this.subject=String(options.subject||'cache');this.story=String(options.story||'default');this.value=options.value||{};Object.freeze(this);} }
export default CacheScenario;
