
'use strict'; 

// app/Http/Controllers/DocsViewController.js

export default class DocsViewController {
     constructor(app = null) {
    this.app = app;
  }

   async index(req, res, next) {
        res.render("view.index");
    }

   async show(req, res, next) {
        res.render("view.main-features");
    }
     async  viewLabo(req, res, next) {
        res.render("view.main-features");
    }

   async home(req, res, next) {
        res.render("view.main-features");
    }

    async mainFeatures(req, res, next) {
        res.render("view.main-features");
    }
    async view(req, res, next) {
        res.render("view.view");
    }
    async directives(req, res, next) {
        res.render("view.directives");
    }

    async filters(req, res, next) {
        res.render("view.filters");
    }

   async helpers(req, res, next) {
        res.render("view.helpers");
    }
    async components(req, res, next) {
        res.render("view.components");
    }
    async slots(req, res, next) {
        res.render("view.slots");
    }

   async  gettingStarted(req, res, next) {
        res.render("view.getting-started");
    }
   async  reactivity(req, res, next) {
        res.render("view.reactivity");
    }

    async directives(req, res, next) {
        res.render("view.directives");
    }
}
