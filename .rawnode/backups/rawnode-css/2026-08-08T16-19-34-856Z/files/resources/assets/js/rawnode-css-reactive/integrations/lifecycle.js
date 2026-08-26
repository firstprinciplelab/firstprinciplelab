'use strict';
import { createReactiveStyle } from '../runtime/ReactiveStyleRuntime.js';
import { styleRegistry } from '../runtime/StyleRegistry.js';
export function createCssLifecycleOwner(owner, defaults={}){const id=String(owner||`css-owner:${Date.now()}`);return Object.freeze({owner:id,style(strings,...values){return createReactiveStyle(strings,values,{...defaults,owner:id});},options(extra={}){return {...defaults,...extra,owner:id};},dispose(){return styleRegistry.disposeOwner(id);}});}
export default createCssLifecycleOwner;
