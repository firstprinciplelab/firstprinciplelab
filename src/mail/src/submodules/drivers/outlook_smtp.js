"use strict";

const { SmtpDriver } = require("./smtp");

class OutlookSmtpDriver extends SmtpDriver {
    constructor() {
        super();
        this._name = "outlook_smtp";
    }
}

module.exports = { OutlookSmtpDriver };


