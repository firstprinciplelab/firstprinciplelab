"use strict";

const { SmtpDriver } = require("./smtp");

class GmailSmtpDriver extends SmtpDriver {
    constructor() {
        super();
        this._name = "gmail_smtp";
    }
}

module.exports = { GmailSmtpDriver };


