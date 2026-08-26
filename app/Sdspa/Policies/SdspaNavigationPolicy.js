"use strict";
export default class SdspaNavigationPolicy {
    async navigate({ request, page }) {
        return page?.security?.sameOrigin !== false && request != null;
    }
}
