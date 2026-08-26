"use strict";
import { SdspaFormDefinition } from "#sdspa/studio/index.js";
export default class LoginFlow extends SdspaFormDefinition {
    static id = "login";
    static method = "POST";
    static action = "/login";
    static page = "auth.login";
    static intercept = true;
    static multipart = false;
    static variables = {
        email: { type: "email", required: true, maxBytes: 320 },
        password: { type: "string", required: true, sensitive: true, maxBytes: 4096 },
    };
}
