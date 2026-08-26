'use strict';
export class FederationInspector { constructor(options={}){this.federation=options.federation;} snapshot(){return this.federation.snapshot();} negotiate(host,application,context={}){return this.federation.negotiate(host,application,context);} doctor(options={}){return this.federation.inspect(options);} } export default FederationInspector;
