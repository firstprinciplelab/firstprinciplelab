"use strict";

// app/Http/Controllers/DocsReactiveReactivityController.js

/**
 * HTTP Controller scaffold.
 *
 * Router example:
 *   import DocsReactiveReactivityController from "#controllers/DocsReactiveReactivityController.js"
 *   router.get('/your-path', [DocsReactiveReactivityController, 'index']);
 */
export default class DocsReactiveReactivityController {
    constructor(app) {
        this.app = app;
    }

    async index(req, res, next) {
        return res.render("reactive.reactivity.index", { title: "Docs" }, { forceServerSpa: true });
    }
    async mainFeatures(req, res, next) {
        return res.render("reactive.reactivity.main-features", { title: "Docs" }, { forceServerSpa: true });
    }
    async reactivity(req, res, next) {
        return res.render("reactive.reactivity.main-features", { title: "Docs" }, { forceServerSpa: true });
    }
    async introduction(req, res, next) {
        return res.render("reactive.reactivity.introduction", { title: "Docs" }, { forceServerSpa: true });
    }

    async gettingStarted(req, res, next) {
        return res.render("reactive.reactivity.getting-started", { title: "Docs" }, { forceServerSpa: true });
    }
    async appendix(req, res, next) {
        return res.render("reactive.reactivity.appendix", { title: "Docs" }, { forceServerSpa: true });
    }

    async batching(req, res, next) {
        return res.render("reactive.reactivity.batching", { title: "Docs" }, { forceServerSpa: true });
    }
    async bestPractices(req, res, next) {
        return res.render("reactive.reactivity.best-practices", { title: "Docs" }, { forceServerSpa: true });
    }

    async collections(req, res, next) {
        return res.render("reactive.reactivity.collections", { title: "Docs" }, { forceServerSpa: true });
    }

    async coreArchitectureOverview(req, res, next) {
        return res.render(
            "reactive.reactivity.core-architecture-overview",
            { title: "Docs" },
            { forceServerSpa: true }
        );
    }

    async corePhilosophy(req, res, next) {
        return res.render("reactive.reactivity.core-philosophy", { title: "Docs" }, { forceServerSpa: true });
    }
    async devTools(req, res, next) {
        return res.render("reactive.reactivity.dev-tools", { title: "Docs" }, { forceServerSpa: true });
    }
    async effectScope(req, res, next) {
        return res.render("reactive.reactivity.effect-scope", { title: "Docs" }, { forceServerSpa: true });
    }
    async effects(req, res, next) {
        return res.render("reactive.reactivity.effects", { title: "Docs" }, { forceServerSpa: true });
    }
    async install(req, res, next) {
        return res.render("reactive.reactivity.install", { title: "Docs" }, { forceServerSpa: true });
    }

    async installationAndSettup(req, res, next) {
        return res.render("reactive.reactivity.installation-and-settup", { title: "Docs" }, { forceServerSpa: true });
    }
    async plugin(req, res, next) {
        return res.render("reactive.reactivity.plugin", { title: "Docs" }, { forceServerSpa: true });
    }

    async proxy(req, res, next) {
        return res.render("reactive.reactivity.proxy", { title: "Docs" }, { forceServerSpa: true });
    }
    async reactive(req, res, next) {
        return res.render("reactive.reactivity.reactive", { title: "Docs" }, { forceServerSpa: true });
    }

    async realWorldRecipes(req, res, next) {
        return res.render("reactive.reactivity.real-world-recipes", { title: "Docs" }, { forceServerSpa: true });
    }
    async refs(req, res, next) {
        return res.render("reactive.reactivity.refs", { title: "Docs" }, { forceServerSpa: true });
    }

    async scheduler(req, res, next) {
        return res.render("reactive.reactivity.scheduler", { title: "Docs" }, { forceServerSpa: true });
    }
    async signals(req, res, next) {
        return res.render("reactive.reactivity.signals", { title: "Docs" }, { forceServerSpa: true });
    }

    async watchers(req, res, next) {
        return res.render("reactive.reactivity.watchers", { title: "Docs" }, { forceServerSpa: true });
    }

    async vueCompatibility(req, res, next) {
        return res.render("reactive.reactivity.vue-compatibility", { title: "Docs" }, { forceServerSpa: true });
    }

    async computed (req, res, next) {
        return res.render("reactive.reactivity.computed", { title: "Docs" }, { forceServerSpa: true });
    }
    async integration (req, res, next) {
        return res.render("reactive.reactivity.integration", { title: "Docs" }, { forceServerSpa: true });
    }
}
