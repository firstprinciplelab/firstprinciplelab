'use strict';
import { createReactiveStyle } from '../runtime/ReactiveStyleRuntime.js';
export function installReactiveCss(runtime={}){runtime.createStyle=createReactiveStyle;runtime.reactive=true;return runtime;}
export default installReactiveCss;
