"use strict";
import { SdspaAssetDefinition } from "#sdspa/studio/index.js";
export default class DocumentationStyleAsset extends SdspaAssetDefinition {
    static id = "documentation-style";
    static type = "style";
    static url = "/assets/css/sdspa/documentation.css";
    static scope = "layout";
    static owner = "sdspa:layout";
    static required = true;
    static dependencies = [];
}
