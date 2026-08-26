"use strict";
import { SdspaLayoutDefinition } from "#sdspa/studio/index.js";
export default class AuthenticationLayout extends SdspaLayoutDefinition {
    static id = "authentication";
    static version = "1.0.0";
    static view = "layouts.sdspa.authentication";
    static target = "#rn-layout";
    static pageTarget = "#app";
    static compatibilityKey = "authentication:v1";
    static regions = [];
    static assets = ["application-style"];
    static modules = [];
    static security = { sameOrigin: true, allowInlineScripts: false };
}
