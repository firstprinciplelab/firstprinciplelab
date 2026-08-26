'use strict';
import { createCssLifecycleOwner } from './lifecycle.js';
import { TransitionCoordinator } from '../transitions/TransitionCoordinator.js';
let coordinator=null;
export function installSdspaCssTransitions(options={}){coordinator ||= new TransitionCoordinator({sdspa:true,live:false,...options}).start();return coordinator;}
export async function activate(context={}){const id=context.owner||`sdspa:${context.navigationId||'page'}`;const owner=createCssLifecycleOwner(id,{target:context.root?.getRootNode?.()||document});context.css=owner;if(context.cssEnter){const motion=owner.timeline(context);for(const step of context.cssEnter)motion.add(step.element||context.root,step.keyframes,step.options||{});await motion.play(context);}return()=>owner.dispose();}
export async function leave(context={},steps=context.cssLeave||[]){const owner=context.css;if(!owner?.timeline)return;const motion=owner.timeline(context);for(const step of steps)motion.add(step.element||context.root,step.keyframes,step.options||{});return motion.play(context);}
export async function deactivate(context={}){await leave(context);return globalThis.RawNode?.css?.registry?.disposeOwner?.(context.owner||`sdspa:${context.navigationId||'page'}`)||0;}
export function uninstallSdspaCssTransitions(){coordinator?.stop?.();coordinator=null;}
