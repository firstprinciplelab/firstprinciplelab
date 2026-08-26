"use strict";
import { SdspaModuleDefinition } from "#sdspa/studio/index.js";
export default class LoginPageModule extends SdspaModuleDefinition {
    static id = "login-page";
    static specifier = "#sdspa-app/modules/login-page";
    static mount = "mount";
    static unmount = "unmount";
    static dependencies = [];
    static required = true;
    static timeoutMs = 15000;
    static owner = "sdspa:page";
}
