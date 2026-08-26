"use strict";
import { StoredAssetDefinition } from "#fs";
export default class ProductImage extends StoredAssetDefinition {
    static definitionName = "ProductImage";
    static type = "image";
    static version = 1;
    disk() {
        return "public";
    }
    path() {
        return `products/${this.data.productId}/${this.data.filename}`;
    }
    visibility() {
        return "public";
    }
    variables() {
        return {
            unknown: "error",
            variables: {
                productId: "required|string|max:160",
                filename: "required|string|max:255",
                tenantId: { type: "string", nullable: true },
            },
        };
    }
    policy() {
        return {
            allowedContentTypes: ["image/jpeg", "image/png", "image/webp"],
            allowedExtensions: ["jpg", "jpeg", "png", "webp"],
            maxBytes: "25MiB",
            rejectMimeMismatch: true,
            rejectActiveSvg: true,
            requireIntegrity: true,
            quarantineOnFailure: true,
        };
    }
    variants() {
        return [
            {
                name: "thumbnail",
                required: true,
                processor: "image",
                options: { width: 320, height: 320, fit: "cover" },
            },
            { name: "web", processor: "image", options: { width: 1600, fit: "inside" } },
        ];
    }
    metadata() {
        return { domain: "catalog", kind: "product-image" };
    }
    tags() {
        return ["catalog", "product", "image"];
    }
    view() {
        return "storage::assets.show";
    }
}
