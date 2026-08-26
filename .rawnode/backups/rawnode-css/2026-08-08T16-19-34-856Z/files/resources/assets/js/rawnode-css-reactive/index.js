'use strict';
import { css as legacyCss } from '../reactive/libs/css.js';
import { createReactiveStyle } from './runtime/ReactiveStyleRuntime.js';
import { styleRegistry } from './runtime/StyleRegistry.js';
import { setStyleScheduler, flushStyleWrites, styleSchedulerSnapshot } from './runtime/StyleScheduler.js';
import { TokenRuntime, createTokens } from './design/TokenRuntime.js';
import * as environment from './runtime/EnvironmentSignals.js';
import * as motion from './runtime/Motion.js';
import { CssStudioRuntime } from './studio/CssStudioRuntime.js';

export function css(strings,...values){
  if(Array.isArray(strings)&&strings.raw)return createReactiveStyle(strings,values,{});
  const options=strings&&typeof strings==='object'?strings:{};
  return (template,...interpolations)=>createReactiveStyle(template,interpolations,options);
}
css.sheet=(strings,...values)=>Array.isArray(strings)&&strings.raw?createReactiveStyle(strings,values,{constructable:true}):(template,...interpolations)=>createReactiveStyle(template,interpolations,{...(strings||{}),constructable:true});
css.global=(strings,...values)=>Array.isArray(strings)&&strings.raw?createReactiveStyle(strings,values,{scope:false}):(template,...interpolations)=>createReactiveStyle(template,interpolations,{...(strings||{}),scope:false});
css.scope=(options={})=>(strings,...values)=>createReactiveStyle(strings,values,{...options,scope:true});
css.legacy=legacyCss;
css.registry=styleRegistry;
css.tokens=(options={})=>createTokens(options);
css.environment=environment;
css.motion=motion;

export { legacyCss, createReactiveStyle, styleRegistry, setStyleScheduler, flushStyleWrites, styleSchedulerSnapshot, TokenRuntime, createTokens, environment, motion, CssStudioRuntime };
export * from './runtime/EnvironmentSignals.js';
export * from './runtime/Motion.js';
export * from './runtime/StyleRegistry.js';
export * from './runtime/StyleScheduler.js';
export * from './design/TokenRuntime.js';
export * from './studio/CssStudioRuntime.js';
export * from './integrations/index.js';

const runtime={css,legacyCss,createReactiveStyle,registry:styleRegistry,tokens:createTokens,environment,motion,setScheduler:setStyleScheduler,flush:flushStyleWrites,studio:new CssStudioRuntime().start()};
if(typeof globalThis!=='undefined'){globalThis.RawNode=globalThis.RawNode||{};globalThis.RawNode.css=runtime;globalThis.rawnode=globalThis.rawnode||{};globalThis.rawnode.css=runtime;}
export { runtime };
export default runtime;
