'use strict';
import { createCssLifecycleOwner } from './lifecycle.js';
export async function activate(context={}){const id=context.owner||`sdspa:${context.navigationId||'page'}`;const owner=createCssLifecycleOwner(id,{target:context.root?.getRootNode?.()||document});context.css=owner;return()=>owner.dispose();}
export async function deactivate(context={}){return globalThis.RawNode?.css?.registry?.disposeOwner?.(context.owner||`sdspa:${context.navigationId||'page'}`)||0;}
