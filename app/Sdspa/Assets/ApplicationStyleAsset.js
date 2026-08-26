"use strict";
import { SdspaAssetDefinition } from "#sdspa/studio/index.js";
export default class ApplicationStyleAsset extends SdspaAssetDefinition {
    static id = "application-style";
    static type = "style";
    static url = "/assets/css/sdspa/application.css";
    static scope = "application";
    static owner = "sdspa:application";
    static required = true;
    static dependencies = [];
}
