'use strict';
export class CascadeProvenanceInspector { constructor(options={}){this.manager=options.manager;} inspect(input={}){const cascade=this.manager.cascade.inspect(input);const provenance=input.nodeId?this.manager.intelligence?.trace?.(input.nodeId):null;return Object.freeze({cascade,provenance});} } export default CascadeProvenanceInspector;
