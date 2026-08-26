"use strict";
import { LiveComponent, action, form } from "#live";
export default class WorkshopContactForm extends LiveComponent {
    static key = "workshop-contact-form";
    static view = "live.workshop.contact-form";
    static explicitActions = true;
    static actions = { submit: action().validate(([payload]) => payload && typeof payload === "object") };
    async mount() {
        await super.mount({
            sent: false,
            form: form({ name: "", email: "", message: "" })
                .rules({ name: "required|string|max:80", email: "required|email", message: "required|string|max:1000" })
                .submit("submit")
                .toJSON(),
        });
    }
    submit(payload) {
        const contact = form({
            name: String(payload.name || ""),
            email: String(payload.email || ""),
            message: String(payload.message || ""),
        }).rules({ name: "required|string|max:80", email: "required|email", message: "required|string|max:1000" });
        if (!contact.validate()) {
            this.state.form = contact.toJSON();
            return;
        }
        this.state.sent = true;
        this.state.form = contact.toJSON();
        this.emit("workshop:contact-sent", { email: contact.get("email") });
    }
}
