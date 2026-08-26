"use strict";
import Router from "#Router";
import FullPageDashboard from "../../24-full-page/app/Http/Live/FullPageDashboard.js";
Router.live("/workspace/overview", FullPageDashboard, {
    name: "workspace.overview",
    page: true,
    sdspa: true,
    title: "Overview",
    props: { title: "Overview" },
});
Router.live("/workspace/activity", FullPageDashboard, {
    name: "workspace.activity",
    page: true,
    sdspa: true,
    title: "Activity",
    props: { title: "Activity" },
});
