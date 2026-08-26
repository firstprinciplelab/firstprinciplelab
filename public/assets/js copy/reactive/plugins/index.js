'use strict';

// resources/assets/js/reactive/plugins/index.js
/**
 * VanillaBlade Plugins Index
 * --------------------------
 * Centralized installation of various plugins for the Reactive framework.
 */

// Import prototype extension plugins

import { installRouterLink } from "./router-link.js";
import { installAnimate } from "./animate.js";
import { installSanitize } from "./sanitize.js";
import { installForms } from "./forms.js";

// Import usage-based plugins
import { domxTransitions } from "./transitions.js";
import { domxInstrument } from "./instrument.js";

// 🔥 FIX: Import 'use' directly, it is not a method of '$'
import { $, use } from "../libs/domx.js"; 

export function bootPlugins() {
    // 1. Install Prototype Extensions (adds methods to $(el))
    installRouterLink();
    installAnimate();
    installSanitize();
    installForms();
    
    // 2. Install Hook Plugins (via use())
    // Auto-transitions for enter/leave
    use(domxTransitions({ auto: false })); 
    
    // Profiler instrumentation (optional, good for dev)
    if (location.search.includes('debug')) {
        use(domxInstrument());
    }
    
    console.log("🔌 VanillaBlade Plugins Active");
}