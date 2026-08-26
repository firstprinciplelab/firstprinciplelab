"use strict";
import Router from "#Router";
import FullPageDashboard from "#Live/FullPageDashboard.js";
Router.live("/live/dashboard", FullPageDashboard, {
    name: "live.dashboard",
    page: true,
    sdspa: false,
    title: "Live Dashboard",
    props: { title: "Live Dashboard" },
});
