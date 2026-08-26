'use strict'; 

// app/Http/Controllers/DocsReactiveController.js
export default class DocsReactiveController {
    constructor(...args) {
        Object.assign(this, ...args);
    }

    index(req, res, next) {
        res.render("reactive.index", { title: "Docs", datum: 'This is a user', email: 'l9TQ5@example.com', forum: () => 'This is a forum' }, { forceServerSpa: true });
    }
    async mainFeatures(req, res, next) {
        res.render("reactive.main-features", { title: "Docs" }, { forceServerSpa: true });
    }
    async components(req, res, next) {
        res.render("reactive.components", { title: "Docs" }, { forceServerSpa: true });
    }
    async controllers (req, res, next) {
        res.render("reactive.controllers", { title: "Docs" }, { forceServerSpa: true });
    }
    async dataPersistence (req, res, next) {
        res.render("reactive.data-persistence", { title: "Docs" }, { forceServerSpa: true });
    }
    async directives (req, res, next) {
        res.render("reactive.directives", { title: "Docs" }, { forceServerSpa: true });
    }
    async domx (req, res, next) {
        res.render("reactive.domx", { title: "Docs" }, { forceServerSpa: true });
    }
    async filters (req, res, next) {
        res.render("reactive.filters", { title: "Docs" }, { forceServerSpa: true });
    }
    async helpers (req, res, next) {
        res.render("reactive.helpers", { title: "Docs" }, { forceServerSpa: true });
    }
    async slots (req, res, next) {
        res.render("reactive.slots", { title: "Docs" }, { forceServerSpa: true });
    }
    async html (req, res, next) {
        res.render("reactive.html", { title: "Docs" }, { forceServerSpa: true });
    }
    async isomorphism (req, res, next) {
        res.render("reactive.isomorphism", { title: "Docs" }, { forceServerSpa: true });
    }
    async model (req, res, next) {
        res.render("reactive.model", { title: "Docs" }, { forceServerSpa: true });
    }
    async offlineQueue (req, res, next){
        res.render("reactive.offline-queue", { title: "Docs" }, { forceServerSpa: true });
    }

    async plugins (req, res, next) {
        res.render("reactive.plugins", { title: "Docs" }, { forceServerSpa: true });
    }
    async rawFetch (req, res, next) {
        res.render("reactive.raw-fetch", { title: "Docs" }, { forceServerSpa: true });
    }
    async reactivity (req, res, next) {
        res.render("reactive.reactivity", { title: "Docs" }, { forceServerSpa: true });
    }
    async renderer (req, res, next) {
        res.render("reactive.renderer", { title: "Docs" }, { forceServerSpa: true });
    }
    async routing (req, res, next) {
        res.render("reactive.routing", { title: "Docs" }, { forceServerSpa: true });
    }
    async serviceProviders (req, res, next) {
        res.render("reactive.service-providers", { title: "Docs" }, { forceServerSpa: true });
    }
    async store (req, res, next) {
        res.render("reactive.store", { title: "Docs" }, { forceServerSpa: true });
    }
    async storage (req, res, next) {
        res.render("reactive.storage", { title: "Docs" }, { forceServerSpa: true });
    }
    async view (req, res, next) {
        res.render("reactive.view", { title: "Docs" }, { forceServerSpa: true });
    }
    async gettingStarted (req, res, next) {
        res.render("reactive.getting-started", { title: "Docs" }, { forceServerSpa: true });
    }
    async mvc (req, res, next) {
        res.render("reactive.mvc", { title: "Docs" }, { forceServerSpa: true });
    }
    async router (req, res, next) {
        res.render("reactive.router", { title: "Docs" }, { forceServerSpa: true });
    }
}
