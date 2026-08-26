'use strict';
import { createCssLifecycleOwner } from './lifecycle.js';
export async function activate(context={}){const owner=createCssLifecycleOwner(context.owner||`view:${context.descriptor?.id||context.navigationId||'page'}`,{target:context.root?.getRootNode?.()||document});context.css=owner;return()=>owner.dispose();}
export async function deactivate(context={}){return globalThis.RawNode?.css?.registry?.disposeOwner?.(context.owner||`view:${context.descriptor?.id||context.navigationId||'page'}`)||0;}
