"use strict";

import { LiveComponent, action, form } from "#live";

const RULES = Object.freeze({
    name: "required|string|max:80",
    email: "required|email",
    message: "required|string|max:1000",
});

export default class WorkshopContactForm extends LiveComponent {
    static key = "workshop-contact-form";
    static view = "live.workshop.contact-form";
    static explicitActions = true;
    static syncAllow = ["form.data.*"];
    static actions = {
        submit: action().validate((_params, context) => {
            const data = context?.component?.state?.form?.data;
            return data && typeof data === "object" && !Array.isArray(data);
        }),
    };

    async mount() {
        await super.mount({
            sent: false,
            form: form({ name: "", email: "", message: "" })
                .rules(RULES)
                .submit("submit")
                .toJSON(),
        });
    }

    submit() {
        const payload = this.state.form?.data || {};
        const contact = form({
            name: String(payload.name || ""),
            email: String(payload.email || ""),
            message: String(payload.message || ""),
        }).rules(RULES);

        this.clearErrors();
        if (!contact.validate()) {
            this.state.sent = false;
            this.state.form = contact.toJSON();
            for (const [field, message] of Object.entries(contact.errors)) this.error(field, message);
            return false;
        }

        this.state.sent = true;
        this.state.form = contact.toJSON();
        this.emit("workshop:contact-sent", { email: contact.get("email") });
        return true;
    }
}
