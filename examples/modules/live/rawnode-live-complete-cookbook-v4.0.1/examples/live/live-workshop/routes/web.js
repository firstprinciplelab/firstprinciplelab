"use strict";
import { Router } from "#Router";
import WorkshopCounter from "../app/Http/Live/WorkshopCounter.js";
import WorkshopTodos from "../app/Http/Live/WorkshopTodos.js";
import WorkshopContactForm from "../app/Http/Live/WorkshopContactForm.js";
import WorkshopDashboard from "../app/Http/Live/WorkshopDashboard.js";

Router.live("/workshop", WorkshopDashboard, {
    name: "workshop.index",
    page: true,
    sdspa: true,
    title: "RawNode Live Workshop",
    room: "public.workshop.dashboard",
});
Router.live("/workshop/counter", WorkshopCounter, {
    name: "workshop.counter",
    page: true,
    sdspa: true,
    title: "Workshop Counter",
    props: { count: 0, step: 1 },
});
Router.live("/workshop/todos", WorkshopTodos, {
    name: "workshop.todos",
    page: true,
    sdspa: true,
    title: "Workshop Todos",
});
Router.live("/workshop/contact", WorkshopContactForm, {
    name: "workshop.contact",
    page: true,
    sdspa: true,
    title: "Workshop Contact",
});
export default Router;
