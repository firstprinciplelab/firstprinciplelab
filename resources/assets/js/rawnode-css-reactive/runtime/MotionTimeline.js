'use strict';
import { animate } from './Motion.js';
export class MotionTimeline {
  constructor(options={}){this.steps=[];this.running=[];this.state='idle';this.signal=options.signal||null;this.respectReducedMotion=options.respectReducedMotion!==false;}
  add(element,keyframes,options={}){this.steps.push({element,keyframes,options,at:options.at??this.steps.length});return this;}
  async play(context={}){if(this.state==='running')return this;this.state='running';const groups=new Map();for(const step of this.steps){const list=groups.get(step.at)||[];list.push(step);groups.set(step.at,list);}for(const [,steps] of [...groups].sort(([a],[b])=>Number(a)-Number(b))){if(this.signal?.aborted||context.signal?.aborted)break;const animations=steps.map((step)=>animate(step.element,typeof step.keyframes==='function'?step.keyframes(context):step.keyframes,{respectReducedMotion:this.respectReducedMotion,...step.options})).filter(Boolean);this.running.push(...animations);await Promise.allSettled(animations.map((item)=>item.finished||Promise.resolve()));}this.state='finished';return this;}
  cancel(){for(const item of this.running)try{item.cancel?.();}catch{}this.running.length=0;this.state='cancelled';return this;}
  async optimistic(manager,operationId,context={}){return manager?.begin?.({operationId,apply:()=>this.play(context),rollback:()=>{this.cancel();return this.reverse(context);}});}
  reverse(context={}){const reversed=new MotionTimeline({signal:this.signal,respectReducedMotion:this.respectReducedMotion});for(const step of [...this.steps].reverse())reversed.add(step.element,Array.isArray(step.keyframes)?[...step.keyframes].reverse():step.keyframes,{...step.options});return reversed.play(context);}
  snapshot(){return Object.freeze({state:this.state,steps:this.steps.length,running:this.running.length});}
}
export function timeline(options={}){return new MotionTimeline(options);}
export default MotionTimeline;
