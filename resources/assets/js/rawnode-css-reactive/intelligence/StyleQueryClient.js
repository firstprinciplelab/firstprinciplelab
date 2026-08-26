'use strict';
import { BrowserStyleIR } from './BrowserStyleIR.js';
export class StyleQueryClient{constructor(options={}){this.ir=options.ir||new BrowserStyleIR(options);}query(input={}){return this.ir.query(input);}selector(selector,options={}){return this.query({...options,selector});}property(property,options={}){return this.query({...options,property});}capture(options={}){return this.ir.capture(options);}}export default StyleQueryClient;
