"use strict";
import { LiveComponent, action, form } from "#live";
export default class ContactForm extends LiveComponent {
    static key = "contact-form";
    static explicitActions = true;
    static actions = { submit: action().validate((params) => params.length === 0) };
    static syncAllow = ["contact.*"];
    async mount(props = {}) {
        await super.mount({
            contact: form({ name: String(props.name || ""), email: String(props.email || ""), message: "" })
                .rules({
                    name: "required|string|min:2|max:80",
                    email: "required|email|max:160",
                    message: "required|string|min:10|max:2000",
                })
                .submit("submit"),
            sent: false,
        });
    }
    submit() {
        const contact = this.state.contact;
        if (!contact.validate()) {
            for (const [field, message] of Object.entries(contact.errors)) this.error(field, message);
            return false;
        }
        this.clearErrors();
        this.state.sent = true;
        return true;
    }
    async renderInner() {
        return `<form><input name="name" value="${escape(this.state.contact.get("name"))}"><button>Send</button></form>`;
    }
}
function escape(value) {
    return String(value).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}
