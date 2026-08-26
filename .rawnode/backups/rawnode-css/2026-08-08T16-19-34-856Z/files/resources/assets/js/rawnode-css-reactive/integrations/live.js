'use strict';
import { createCssLifecycleOwner } from './lifecycle.js';
export async function activate(context={}){const id=context.owner||`live:${context.componentId||context.navigationId||'component'}`;const owner=createCssLifecycleOwner(id,{target:context.root?.getRootNode?.()||document});context.css=owner;return()=>owner.dispose();}
export async function deactivate(context={}){return globalThis.RawNode?.css?.registry?.disposeOwner?.(context.owner||`live:${context.componentId||context.navigationId||'component'}`)||0;}
