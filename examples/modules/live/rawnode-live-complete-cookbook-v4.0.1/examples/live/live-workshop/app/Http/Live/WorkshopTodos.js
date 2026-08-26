"use strict";
import { LiveComponent, action } from "#live";
export default class WorkshopTodos extends LiveComponent {
    static key = "workshop-todos";
    static view = "live.workshop.todos";
    static explicitActions = true;
    static actions = {
        add: action().validate(([title]) => typeof title === "string" && title.trim().length > 0),
        toggle: action(),
        remove: action(),
    };
    static syncAllow = ["draft"];
    async mount(props = {}) {
        await super.mount({ draft: "", todos: Array.isArray(props.todos) ? props.todos : [] });
    }
    add(title = this.state.draft) {
        const clean = String(title).trim().slice(0, 120);
        this.state.todos.push({ id: `todo-${this.state.todos.length + 1}`, title: clean, done: false });
        this.state.draft = "";
    }
    toggle(id) {
        const todo = this.state.todos.find((entry) => entry.id === String(id));
        if (todo) todo.done = !todo.done;
    }
    remove(id) {
        this.state.todos = this.state.todos.filter((entry) => entry.id !== String(id));
    }
}
