"use strict";
import { StoredAssetDefinition } from "#fs";
export default class LessonVideo extends StoredAssetDefinition {
    static definitionName = "LessonVideo";
    static type = "video";
    static version = 1;
    disk() {
        return "private";
    }
    path() {
        return `lessons/${this.data.lessonId}/${this.data.filename}`;
    }
    visibility() {
        return "protected";
    }
    variables() {
        return {
            unknown: "error",
            variables: {
                lessonId: "required|string|max:160",
                filename: "required|string|max:255",
                tenantId: "required|string|max:160",
            },
        };
    }
    policy() {
        return {
            allowedContentTypes: ["video/mp4", "video/webm"],
            allowedExtensions: ["mp4", "webm"],
            maxBytes: "2GiB",
            requireIntegrity: true,
            requireEncryption: true,
            requireTenant: true,
            quarantineOnFailure: true,
        };
    }
    variants() {
        return [
            { name: "poster", processor: "video-poster", required: true },
            { name: "web", processor: "video", options: { profile: "web" } },
        ];
    }
    tags() {
        return ["education", "video"];
    }
    view() {
        return "storage::media.video";
    }
}
