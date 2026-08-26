'use strict';
import { createCssLifecycleOwner } from './lifecycle.js';
import { TransitionCoordinator } from '../transitions/TransitionCoordinator.js';
let coordinator=null;
export function installLiveCssTransitions(options={}){coordinator ||= new TransitionCoordinator({sdspa:false,live:true,...options}).start();return coordinator;}
export async function activate(context={}){const id=context.owner||`live:${context.componentId||context.navigationId||'component'}`;const owner=createCssLifecycleOwner(id,{target:context.root?.getRootNode?.()||document});context.css=owner;return()=>owner.dispose();}
export async function optimisticMotion(context={},operationId,steps=[],options={}){const owner=context.css;if(!owner?.timeline)return null;const motion=owner.timeline(options);for(const step of steps)motion.add(step.element||context.root,step.keyframes,step.options||{});const manager=options.manager||context.optimistic||globalThis.RawNode?.live?.optimistic;return motion.optimistic(manager,operationId,context);}
export async function deactivate(context={}){return globalThis.RawNode?.css?.registry?.disposeOwner?.(context.owner||`live:${context.componentId||context.navigationId||'component'}`)||0;}
export function uninstallLiveCssTransitions(){coordinator?.stop?.();coordinator=null;}
