"use strict";

// routes/web.js

import { Router } from "#Router";

import ServersController from "#controllers/ServersController.js";
import HTTPServerController from "#controllers/HTTPServerController.js";

Router.group({ prefix: "/docs/1.0/servers", as: "docs.v1." }, () => {
    Router.get("/", [ServersController, "index"]).name("servers");
    Router.get("/main-features", [ServersController, "mainFeatures"]).name("main-features");
    Router.get("/getting-started", [ServersController, "gettingStarted"]).name("getting-started");
    Router.get("/http", [ServersController, "http"]).name("http");
    Router.get("/websocket", [ServersController, "websocket"]).name("websocket");
    Router.get("/tcp", [ServersController, "tcp"]).name("tcp");
    Router.get("/udp", [ServersController, "udp"]).name("udp");
    Router.get("/unified", [ServersController, "unified"]).name("unified");
});

// HTTP
Router.group({ prefix: "/docs/1.0/servers/http", as: "docs.v1.servers.http" }, () => {
    Router.get("/", [HTTPServerController, "index"]).name("servers.http");
    Router.get("/main-features", [HTTPServerController, "mainFeatures"]).name("main-features");
    Router.get("/getting-started", [HTTPServerController, "gettingStarted"]).name("getting-started");
    Router.get("/http/request", [HTTPServerController, "request"]).name("request");
    Router.get("/http/response", [HTTPServerController, "response"]).name("response");
    Router.get("/http/routing", [HTTPServerController, "routing"]).name("routing");
    Router.get("/http/middleware", [HTTPServerController, "middleware"]).name("middleware");
});


export default Router;
