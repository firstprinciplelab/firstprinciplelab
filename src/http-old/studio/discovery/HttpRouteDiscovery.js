'use strict';
import { projectDiagnostic } from '../support/index.js';
export class HttpRouteDiscovery {
  constructor(options={}){this.router=options.router||null;}
  discover(router=this.router){const source=router?.list?.({handlers:false})||router?.routes||[];return Object.freeze(source.map((route)=>projectDiagnostic(route,{maxDepth:6,maxNodes:2000})));}
}
export default HttpRouteDiscovery;
