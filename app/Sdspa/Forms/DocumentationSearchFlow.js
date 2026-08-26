"use strict";
import { SdspaFormDefinition } from "#sdspa/studio/index.js";
export default class DocumentationSearchFlow extends SdspaFormDefinition {
    static id = "documentation-search";
    static method = "GET";
    static action = "/docs/search";
    static page = "documentation.search";
    static intercept = true;
    static multipart = false;
    static variables = { query: { type: "string", required: true, maxBytes: 2048 } };
}
