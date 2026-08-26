'use strict';
import { scopeCss } from '../runtime/scope.js';
export function installReactiveStyleScoperBridge(styleScoper){if(!styleScoper||typeof styleScoper!=='object')return{installed:false,dispose(){}};const previous=styleScoper._scopeCss;styleScoper._scopeCss=(css,scopeId)=>scopeCss(css,String(scopeId).startsWith('[')?String(scopeId):`[${String(scopeId)}]`);return Object.freeze({installed:true,dispose(){if(previous)styleScoper._scopeCss=previous;else delete styleScoper._scopeCss;}});}
export default installReactiveStyleScoperBridge;
