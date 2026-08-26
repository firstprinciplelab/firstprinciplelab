'use strict';
export class ReleaseInspector { constructor(options={}){this.designOps=options.designOps;} snapshot(){return this.designOps.snapshot();} release(id){return this.designOps.releases.get(id);} audit(options={}){return this.designOps.audit.list(options);} } export default ReleaseInspector;
