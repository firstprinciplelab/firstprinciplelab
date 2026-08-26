'use strict';
import { css as legacyCss } from '../reactive/libs/css.js';
import { createReactiveStyle } from './runtime/ReactiveStyleRuntime.js';
import { styleRegistry } from './runtime/StyleRegistry.js';
import { setStyleScheduler, flushStyleWrites, styleSchedulerSnapshot, subscribeStyleScheduler } from './runtime/StyleScheduler.js';
import { TokenRuntime, createTokens } from './design/TokenRuntime.js';
import { recipe } from './design/RecipeRuntime.js';
import { atomic } from './design/AtomicRuntime.js';
import { ThemeController, createThemeController } from './design/ThemeController.js';
import { DesignSystemWorkbench } from './design/DesignSystemWorkbench.js';
import * as environment from './runtime/EnvironmentSignals.js';
import { containerQuery } from './runtime/ContainerQueries.js';
import * as motion from './runtime/Motion.js';
import { MotionTimeline, timeline } from './runtime/MotionTimeline.js';
import { HotCssClient } from './hot/HotCssClient.js';
import { CssCoverageProfiler } from './coverage/CssCoverageProfiler.js';
import { CssRuntimeProfiler } from './profiling/CssRuntimeProfiler.js';
import { BrowserCascadeTracer } from './studio/BrowserCascadeTracer.js';
import { CssElementPicker } from './studio/CssElementPicker.js';
import { CssStudioRuntime } from './studio/CssStudioRuntime.js';
import { TransitionRegistry, transitionRegistry } from './transitions/TransitionRegistry.js';
import { TransitionCoordinator, createTransitionCoordinator } from './transitions/TransitionCoordinator.js';

export function css(strings,...values){if(Array.isArray(strings)&&strings.raw)return createReactiveStyle(strings,values,{});const options=strings&&typeof strings==='object'?strings:{};return(template,...interpolations)=>createReactiveStyle(template,interpolations,options);}
css.sheet=(strings,...values)=>Array.isArray(strings)&&strings.raw?createReactiveStyle(strings,values,{constructable:true}):(template,...interpolations)=>createReactiveStyle(template,interpolations,{...(strings||{}),constructable:true});
css.global=(strings,...values)=>Array.isArray(strings)&&strings.raw?createReactiveStyle(strings,values,{scope:false}):(template,...interpolations)=>createReactiveStyle(template,interpolations,{...(strings||{}),scope:false});
css.scope=(options={})=>(strings,...values)=>createReactiveStyle(strings,values,{...options,scope:true});
css.legacy=legacyCss;css.registry=styleRegistry;css.tokens=(options={})=>createTokens(options);css.recipe=recipe;css.atomic=atomic;css.theme=(options={})=>createThemeController(options);css.environment=environment;css.containerQuery=containerQuery;css.motion={...motion,MotionTimeline,timeline};css.transitions=transitionRegistry;

export{legacyCss,createReactiveStyle,styleRegistry,setStyleScheduler,flushStyleWrites,styleSchedulerSnapshot,subscribeStyleScheduler,TokenRuntime,createTokens,recipe,atomic,ThemeController,createThemeController,DesignSystemWorkbench,environment,containerQuery,motion,MotionTimeline,timeline,HotCssClient,CssCoverageProfiler,CssRuntimeProfiler,BrowserCascadeTracer,CssElementPicker,CssStudioRuntime,TransitionRegistry,transitionRegistry,TransitionCoordinator,createTransitionCoordinator};
export * from './runtime/EnvironmentSignals.js';export * from './runtime/ContainerQueries.js';export * from './runtime/Motion.js';export * from './runtime/MotionTimeline.js';export * from './runtime/StyleRegistry.js';export * from './runtime/StyleScheduler.js';export * from './design/TokenRuntime.js';export * from './design/RecipeRuntime.js';export * from './design/AtomicRuntime.js';export * from './design/ThemeController.js';export * from './design/DesignSystemWorkbench.js';export * from './coverage/CssCoverageProfiler.js';export * from './profiling/CssRuntimeProfiler.js';export * from './transitions/TransitionRegistry.js';export * from './transitions/TransitionCoordinator.js';export * from './hot/HotCssClient.js';export * from './studio/BrowserCascadeTracer.js';export * from './studio/CssElementPicker.js';export * from './studio/CssStudioRuntime.js';export * from './studio/CssStudioElement.js';export * from './integrations/index.js';

const studio=new CssStudioRuntime({autoTransitions:globalThis.__RAWNODE_CSS_CONFIG__?.transitions?.autoStart===true}).start();
const themeController=typeof document!=='undefined'?createThemeController({}):null;
const hot=typeof document!=='undefined'?new HotCssClient():null;
const runtime={css,legacyCss,createReactiveStyle,registry:styleRegistry,tokens:createTokens,recipe,atomic,theme:themeController,environment,containerQuery,motion:{...motion,MotionTimeline,timeline},transitions:transitionRegistry,createTransitionCoordinator,setScheduler:setStyleScheduler,flush:flushStyleWrites,studio,hot};
if(typeof globalThis!=='undefined'){globalThis.RawNode=globalThis.RawNode||{};globalThis.RawNode.css=runtime;globalThis.rawnode=globalThis.rawnode||{};globalThis.rawnode.css=runtime;}
export{runtime};export default runtime;
