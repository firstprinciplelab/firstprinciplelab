'use strict';

// resources/assets/js/reactive/isomorphic/client/boot.js

import { router } from "../../providers/RouteServiceProvider.js";

export async function boot() {
  return router.resolve();
}

// Auto-boot when included as a module script
if (typeof window !== "undefined") {
  boot().catch((err) => {
    console.error("[RawnodeReactive Isomorphic Boot] error:", err);
  });
}
