"use strict";
export default class WarmSdspaPage {
    async handle(event, { app } = {}) {
        const view = app?.resolve?.("view.cache");
        if (event?.view) await view?.warm?.([event.view]);
    }
}
