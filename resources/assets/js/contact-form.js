"use strict";
export function mountContactForm(RawNode, component) {
    const form = RawNode.forms().register("contact", {
        componentId: component.getAttribute("data-rn-cid"),
        root: component.querySelector('[data-rn-live-form="contact"]'),
        initial: { name: "", email: "", message: "" },
        allowed: ["name", "email", "message"],
        action: "submit",
        syncAction: null,
    });
    return () => RawNode.forms().remove(form.id);
}
