"use strict";

// routes/web.js

import { Router } from "#Router";

import registerReactiveIntroductionSdspaRoute from "./introduction.js";
import registerReactiveOverviewSdspaRoute  from "./overview.js";
import registerReactiveQuickStartSdspaRoute from "./quick-start.js";

registerReactiveIntroductionSdspaRoute(Router);
registerReactiveOverviewSdspaRoute(Router);
registerReactiveQuickStartSdspaRoute(Router);

export default Router;

