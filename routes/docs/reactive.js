"use strict";

// routes/web.js

import { Router } from "#Router";

import DocsReactiveController from "#controllers/DocsReactiveController.js";
import DocsReactiveReactivityController from "#controllers/DocsReactiveReactivityController.js";
import DocsReactiveDomXController from "#controllers/DocsReactiveDomXController.js";

import DocsReactiveBindingsController from "#controllers/DocsReactiveBindingsController.js";

Router.group({ prefix: "/docs/1.0/reactive", as: "docs.v1." }, () => {
    Router.get("/", [DocsReactiveController, "mainFeatures"]).name("reactive");
    Router.get("/main-features", [DocsReactiveController, "mainFeatures"]).name("main-features");
    Router.get("/getting-started", [DocsReactiveController, "gettingStarted"]).name("getting-started");
    Router.get("/reactivity", [DocsReactiveController, "reactivity"]).name("reactivity");
    Router.get("/directives", [DocsReactiveController, "directives"]).name("directives");
    Router.get("/filters", [DocsReactiveController, "filters"]).name("filters");
    Router.get("/helpers", [DocsReactiveController, "helpers"]).name("helpers");
    Router.get("/components", [DocsReactiveController, "components"]).name("components");
    Router.get("/slots", [DocsReactiveController, "slots"]).name("slots");
    Router.get("/controllers", [DocsReactiveController, "controllers"]).name("controllers");
    Router.get("/data-persistence", [DocsReactiveController, "dataPersistence"]).name("data-persistence");
    Router.get("/domx", [DocsReactiveController, "domx"]).name("domx");
    Router.get("/html", [DocsReactiveController, "html"]).name("html");
    Router.get("/isomorphism", [DocsReactiveController, "isomorphism"]).name("isomorphism");
    Router.get("/model", [DocsReactiveController, "model"]).name("model");
    Router.get("/offline-queue", [DocsReactiveController, "offlineQueue"]).name("offline-queue");
    Router.get("/plugins", [DocsReactiveController, "plugins"]).name("plugins");
    Router.get("/raw-fetch", [DocsReactiveController, "rawFetch"]).name("raw-fetch");
    Router.get("/router", [DocsReactiveController, "router"]).name("router");
    Router.get("/routing", [DocsReactiveController, "routing"]).name("routing");
    Router.get("/renderer", [DocsReactiveController, "renderer"]).name("renderer");
    Router.get("/service-providers", [DocsReactiveController, "serviceProviders"]).name("service-providers");
    Router.get("/store", [DocsReactiveController, "store"]).name("store");
    Router.get("/storage", [DocsReactiveController, "storage"]).name("storage");
    Router.get("/view", [DocsReactiveController, "view"]).name("view");
    Router.get("/mvc", [DocsReactiveController, "mvc"]).name("mvc");
});

Router.group({ prefix: "/docs/1.0/reactive/reactivity", as: "docs.v1." }, () => {
    Router.get("/", [DocsReactiveReactivityController, "index"]).name("reactive.reactivity");
    Router.get("/introduction", [DocsReactiveReactivityController, "introduction"]).name(
        "reactive.reactivity.introduction"
    );
    Router.get("/main-features", [DocsReactiveReactivityController, "mainFeatures"]).name(
        "reactive.reactivity.main-features"
    );
    Router.get("/getting-started", [DocsReactiveReactivityController, "gettingStarted"]).name(
        "reactive.reactivity.getting-started"
    );
    Router.get("/appendix", [DocsReactiveReactivityController, "appendix"]).name("reactive.reactivity.appendix");
    Router.get("/batching", [DocsReactiveReactivityController, "batching"]).name("reactive.reactivity.batching");
    Router.get("/best-practices", [DocsReactiveReactivityController, "bestPractices"]).name(
        "reactive.reactivity.best-practices"
    );
    Router.get("/collections", [DocsReactiveReactivityController, "collections"]).name(
        "reactive.reactivity.collections"
    );
    Router.get("/core-architecture-overview", [DocsReactiveReactivityController, "coreArchitectureOverview"]).name(
        "reactive.reactivity.core-architecture-overview"
    );
    Router.get("/core-philosophy", [DocsReactiveReactivityController, "corePhilosophy"]).name(
        "reactive.reactivity.core-philosophy"
    );
    Router.get("/dev-tools", [DocsReactiveReactivityController, "devTools"]).name("reactive.reactivity.dev-tools");
    Router.get("/effect-scope", [DocsReactiveReactivityController, "effectScope"]).name(
        "reactive.reactivity.effect-scope"
    );
    Router.get("/effects", [DocsReactiveReactivityController, "effects"]).name("reactive.reactivity.effects");
    Router.get("/install", [DocsReactiveReactivityController, "install"]).name("reactive.reactivity.install");
    Router.get("/installation-and-settup", [DocsReactiveReactivityController, "installationAndSettup"]).name(
        "reactive.reactivity.installation-and-settup"
    );
    Router.get("/plugin", [DocsReactiveReactivityController, "plugin"]).name("reactive.reactivity.plugin");
    Router.get("/proxy", [DocsReactiveReactivityController, "proxy"]).name("reactive.reactivity.proxy");
    Router.get("/reactive", [DocsReactiveReactivityController, "reactive"]).name("reactive.reactivity.reactive");
    Router.get("/real-world-recipes", [DocsReactiveReactivityController, "realWorldRecipes"]).name(
        "reactive.reactivity.real-world-Recipes"
    );
    Router.get("/refs", [DocsReactiveReactivityController, "refs"]).name("reactive.reactivity.refs");
    Router.get("/signals", [DocsReactiveReactivityController, "signals"]).name("reactive.reactivity.signals");
    Router.get("/scheduler", [DocsReactiveReactivityController, "scheduler"]).name("reactive.reactivity.scheduler");
    Router.get("/watchers", [DocsReactiveReactivityController, "watchers"]).name("reactive.reactivity.watchers");
    Router.get("/vue-compatibility", [DocsReactiveReactivityController, "vueCompatibility"]).name(
        "reactive.reactivity.vue-compatibility"
    );
    Router.get("/computed", [DocsReactiveReactivityController, "computed"]).name("reactive.reactivity.computed");
    Router.get("/integration", [DocsReactiveReactivityController, "integration"]).name(
        "reactive.reactivity.integration"
    );
});

// DOMX is a new rendering engine built on top of the reactive system, designed to provide a more efficient and flexible way to update the DOM. It is built on top of the reactive system, which allows it to automatically track dependencies and update the DOM when data changes. This makes it a powerful tool for building dynamic and responsive user interfaces.


Router.group({ prefix: "/docs/1.0/reactive/domx", as: "docs.v1." }, () => {
    Router.get("/", [DocsReactiveDomXController, "index"]).name("reactive.domx");
    Router.get("/introduction", [DocsReactiveDomXController, "introduction"]).name(
        "reactive.domx.introduction"
    );
    Router.get("/main-features", [DocsReactiveDomXController, "mainFeatures"]).name(
        "reactive.domx.main-features"
    );
    Router.get("/getting-started", [DocsReactiveDomXController, "gettingStarted"]).name(
        "reactive.domx.getting-started"
    );
    Router.get("/appendix", [DocsReactiveDomXController, "appendix"]).name("reactive.domx.appendix");
    Router.get("/best-practices", [DocsReactiveDomXController, "bestPractices"]).name(
        "reactive.domx.best-practices"
    );
   
    Router.get("/core-architecture-overview", [DocsReactiveDomXController, "coreArchitectureOverview"]).name(
        "reactive.domx.core-architecture-overview"
    );
    Router.get("/core-philosophy", [DocsReactiveDomXController, "corePhilosophy"]).name(
        "reactive.domx.core-philosophy"
    );
  
    Router.get("/installation-and-settup", [DocsReactiveDomXController, "installationAndSettup"]).name(
        "reactive.domx.installation-and-settup"
    );
    Router.get("/plugins", [DocsReactiveDomXController, "plugins"]).name("reactive.domx.plugins");

    Router.get("/real-world-recipes", [DocsReactiveDomXController, "realWorldRecipes"]).name(
        "reactive.domx.real-world-Recipes"
    );
  ;
    Router.get("/integration", [DocsReactiveDomXController, "integration"]).name(
        "reactive.domx.integration"
    );

    Router.get("/testing", [DocsReactiveDomXController, "testing"]).name(
        "reactive.domx.testing"
    );

    Router.get('/when-to-use-domx', [DocsReactiveDomXController, "whenToUseDomX"]).name("reactive.domx.when-to-use-domx");

    Router.get('/core-concepts', [DocsReactiveDomXController, "coreConcepts"]).name("reactive.domx.core-concepts");

    Router.get('/quick-start', [DocsReactiveDomXController, "quickStart"]).name("reactive.domx.quick-start");

    Router.get('/api-reference', [DocsReactiveDomXController, "apiReference"]).name("reactive.domx.api-reference");

    //Router.get('/configuration', [DocsReactiveDomXController, "configuration"]).name("reactive.domx.configuration");

    Router.get('/performance', [DocsReactiveDomXController, "performance"]).name("reactive.domx.performance");

    //Router.get('/security', [DocsReactiveDomXController, "security"]).name("reactive.domx.security");

    Router.get('/compatibility', [DocsReactiveDomXController, "compatibility"]).name("reactive.domx.compatibility");

    Router.get('/migration-guide', [DocsReactiveDomXController, "migrationGuide"]).name("reactive.domx.migration-guide");

    Router.get('/troubleshooting', [DocsReactiveDomXController, "troubleshooting"]).name("reactive.domx.troubleshooting");

     Router.get('/contributing', [DocsReactiveDomXController, "contributing"]).name("reactive.domx.contributing");

     Router.get('/release-notes', [DocsReactiveDomXController, "releaseNotes"]).name("reactive.domx.release-notes");
     Router.get('/faq', [DocsReactiveDomXController, "faq"]).name("reactive.domx.faq");
});




Router.group({ prefix: "/docs/1.0/reactive/bindings", as: "docs.v1." }, () => {
    Router.get("/", [DocsReactiveBindingsController, "index"]).name("reactive.bindings");
    Router.get("/introduction", [DocsReactiveBindingsController, "introduction"]).name(
        "reactive.bindings.introduction"
    );
    Router.get("/main-features", [DocsReactiveBindingsController, "mainFeatures"]).name(
        "reactive.bindings.main-features"
    );
    Router.get("/getting-started", [DocsReactiveBindingsController, "gettingStarted"]).name(
        "reactive.bindings.getting-started"
    );
    Router.get("/appendix", [DocsReactiveBindingsController, "appendix"]).name("reactive.bindings.appendix");
    Router.get("/best-practices", [DocsReactiveBindingsController, "bestPractices"]).name(
        "reactive.bindings.best-practices"
    );
   
    Router.get("/core-architecture-overview", [DocsReactiveBindingsController, "coreArchitectureOverview"]).name(
        "reactive.bindings.core-architecture-overview"
    );
    Router.get("/core-philosophy", [DocsReactiveBindingsController, "corePhilosophy"]).name(
        "reactive.bindings.core-philosophy"
    );
  
    Router.get("/installation-and-settup", [DocsReactiveBindingsController, "installationAndSettup"]).name(
        "reactive.bindings.installation-and-settup"
    );
    Router.get("/plugins", [DocsReactiveBindingsController, "plugins"]).name("reactive.bindings.plugins");

    Router.get("/real-world-recipes", [DocsReactiveBindingsController, "realWorldRecipes"]).name(
        "reactive.bindings.real-world-Recipes"
    );
  ;
    Router.get("/integration", [DocsReactiveBindingsController, "integration"]).name(
        "reactive.bindings.integration"
    );

    Router.get("/testing", [DocsReactiveBindingsController, "testing"]).name(
        "reactive.bindings.testing"
    );

    Router.get('/when-to-use-bindings', [DocsReactiveBindingsController, "whenToUseBindings"]).name("reactive.bindings.when-to-use-bindings");

    Router.get('/core-concepts', [DocsReactiveBindingsController, "coreConcepts"]).name("reactive.bindings.core-concepts");

    Router.get('/quick-start', [DocsReactiveBindingsController, "quickStart"]).name("reactive.bindings.quick-start");

    Router.get('/api-reference', [DocsReactiveBindingsController, "apiReference"]).name("reactive.bindings.api-reference");

    //Router.get('/configuration', [DocsReactiveBindingsController, "configuration"]).name("reactive.bindings.configuration");

    Router.get('/performance', [DocsReactiveBindingsController, "performance"]).name("reactive.bindings.performance");

    //Router.get('/security', [DocsReactiveBindingsController, "security"]).name("reactive.bindings.security");

    Router.get('/compatibility', [DocsReactiveBindingsController, "compatibility"]).name("reactive.bindings.compatibility");

    Router.get('/migration-guide', [DocsReactiveBindingsController, "migrationGuide"]).name("reactive.bindings.migration-guide");

    Router.get('/troubleshooting', [DocsReactiveBindingsController, "troubleshooting"]).name("reactive.bindings.troubleshooting");

     Router.get('/contributing', [DocsReactiveBindingsController, "contributing"]).name("reactive.bindings.contributing");

     Router.get('/release-notes', [DocsReactiveBindingsController, "releaseNotes"]).name("reactive.bindings.release-notes");
     Router.get('/faq', [DocsReactiveBindingsController, "faq"]).name("reactive.bindings.faq");
     Router.get('/configuration', [DocsReactiveBindingsController, "configuration"]).name("reactive.bindings.configuration");

     Router.get('/security', [DocsReactiveBindingsController, "security"]).name("reactive.bindings.security");
     Router.get('/core-architecture', [DocsReactiveBindingsController, "coreArchitecture"]).name("reactive.bindings.core-architecture");
});

export default Router;
