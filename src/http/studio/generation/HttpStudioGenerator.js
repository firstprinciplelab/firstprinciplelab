'use strict';
import path from 'node:path';
import { rootOf } from '../support/index.js';
import HttpGenerationTransaction from './HttpGenerationTransaction.js';
import HttpStudioTemplates from './HttpStudioTemplates.js';
export class HttpStudioGenerator {
  constructor(options={}){this.app=options.app||null;this.root=path.resolve(options.root||rootOf(this.app));this.templates=options.templates||new HttpStudioTemplates();this.transaction=options.transaction||new HttpGenerationTransaction({root:this.root});}
  async generate(kind,name,options={}){if(!name)throw new TypeError('HTTP generator name is required.');const artifacts=this.templates.render(kind,name,options);const plan=await this.transaction.plan(artifacts,{force:options.force===true,diff:options.diff===true});if(options.dryRun===true)return{ok:plan.conflicts.length===0,dryRun:true,kind,name,...plan};return await this.transaction.apply(plan);}
}
export default HttpStudioGenerator;
