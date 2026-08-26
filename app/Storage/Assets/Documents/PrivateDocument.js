"use strict";
import { StoredAssetDefinition } from "#fs";
export default class PrivateDocument extends StoredAssetDefinition {
    static definitionName = "PrivateDocument";
    static type = "document";
    static version = 1;
    disk() {
        return "private";
    }
    path() {
        return `documents/${this.data.tenantId}/${this.data.ownerId}/${this.data.filename}`;
    }
    visibility() {
        return "private";
    }
    variables() {
        return {
            unknown: "error",
            variables: {
                tenantId: "required|string|max:160",
                ownerId: "required|string|max:160",
                filename: "required|string|max:255",
            },
        };
    }
    policy() {
        return {
            allowedContentTypes: ["application/pdf", "text/plain"],
            allowedExtensions: ["pdf", "txt"],
            maxBytes: "100MiB",
            requireIntegrity: true,
            requireEncryption: true,
            requireTenant: true,
            quarantineOnFailure: true,
            retention: "7y",
        };
    }
    tags() {
        return ["document", "private"];
    }
    view() {
        return "storage::media.document";
    }
}
