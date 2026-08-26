"use strict";
import { StorageCollectionDefinition } from "#fs";
export default class ProductGallery extends StorageCollectionDefinition {
    constructor() {
        super({
            name: "product-gallery",
            assets: ["ProductImage"],
            disk: "public",
            prefix: "products",
            visibility: "public",
            tags: ["catalog"],
        });
    }
}
