
'use strict'
import http from "http";
import https from "https";
import { parentPort } from "worker_threads";
import { URL } from "url";


// src/submodules/services/http-client/constant.js

export const contentTypes = () => ({
    ".mpeg": "video/mpeg",
    ".mp3": "audio/mpeg",
    ".mjs": "text/javascript",
    ".js": "text/javascript",
    ".jpeg": "image/jpeg",
    ".jpg": "image/jpeg",
    ".midi": "audio/midi",
    ".jsonld": "application/ld+json",
    ".json": "application/json",
    ".aac": "audio/aac",
    ".abw": "application/x-abiword",
    ".arc": "application/x-freearc",
    ".avi": "video/x-msvideo",
    ".azw": "application/vnd.amazon.ebook",
    ".bin": "application/octet-stream",
    ".bmp": "image/bmp",
    ".bz": "application/x-bzip",
    ".bz2": "application/x-bzip2",
    ".csh": "application/x-csh",
    ".css": "text/css",
    ".csv": "text/csv",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".eot": "application/vnd.ms-fontobject",
    ".epub": "application/epub+zip",
    ".gz": "application/gzip",
    ".gif": "image/gif",
    ".htm": "text/html",
    ".html": "text/html",
    ".ico": "image/vnd.microsoft.icon",
    ".ics": "text/calendar",
    ".jar": "application/java-archive",
    ".mpkg": "application/vnd.apple.installer+xml",
    ".odp": "application/vnd.oasis.opendocument.presentation",
    ".ods": "application/vnd.oasis.opendocument.spreadsheet",
    ".odt": "application/vnd.oasis.opendocument.text",
    ".oga": "audio/ogg",
    ".ogv": "video/ogg",
    ".ogx": "application/ogg",
    ".opus": "audio/opus",
    ".otf": "font/otf",
    ".png": "image/png",
    ".pdf": "application/pdf",
    ".php": "application/x-httpd-php",
    ".ppt": "application/vnd.ms-powerpoint",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".rar": "application/vnd.rar",
    ".rtf": "application/rtf",
    ".sh": "application/x-sh",
    ".svg": "image/svg+xml",
    ".swf": "application/x-shockwave-flash",
    ".tar": "application/x-tar",
    ".tif": "image/tiff",
    ".tiff": "image/tiff",
    ".ts": "video/mp2t",
    ".ttf": "font/ttf",
    ".txt": "text/plain",
    ".vsd": "application/vnd.visio",
    ".wav": "audio/wav",
    ".weba": "audio/webm",
    ".webm": "video/webm",
    ".webp": "image/webp",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".xhtml": "application/xhtml+xml",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".xml": "application/xml",
    ".xul": "application/vnd.mozilla.xul+xml",
    ".zip": "application/zip",
    ".3gp_67": "video/3gpp",
    ".3gp_68": "audio/3gpp",
    ".3g2_68": "video/3gpp2",
    ".3g2_69": "audio/3gpp",
    ".3gp": "video/3gpp",
    ".3g2": "video/3gpp2",
    ".7z": "application/x-7z-compressed",
    ".mp4": "video/mp4",
    ".m4v": "video/x-m4v",
    ".m4a": "audio/mp4",
    ".mov": "video/quicktime",
    ".flac": "audio/flac",
    ".wasm": "application/wasm",
    ".map": "application/json",
    ".webmanifest": "application/manifest+json",
    ".heic": "image/heic",
    ".heif": "image/heif",
    ".md": "text/markdown",
    ".yaml": "application/x-yaml",
    ".yml": "application/x-yaml",
});

export const miniContentTypes = () => ({
    ".mpeg": "video/mpeg",
    ".mp3": "audio/mpeg",
    ".mjs": "text/javascript",
    ".js": "text/javascript",
    ".jpeg": "image/jpeg",
    ".jpg": "image/jpeg",
    ".midi": "audio/midi",
    ".jsonld": "application/ld+json",
    ".json": "application/json",
    ".aac": "audio/aac",
    ".abw": "application/x-abiword",
    ".arc": "application/x-freearc",
    ".avi": "video/x-msvideo",
    ".azw": "application/vnd.amazon.ebook",
    ".bin": "application/octet-stream",
    ".bmp": "image/bmp",
    ".bz": "application/x-bzip",
    ".bz2": "application/x-bzip2",
    ".csh": "application/x-csh",
    ".css": "text/css",
    ".csv": "text/csv",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".eot": "application/vnd.ms-fontobject",
    ".epub": "application/epub+zip",
    ".gz": "application/gzip",
    ".gif": "image/gif",
    ".htm": "text/html",
    ".html": "text/html",
    ".ico": "image/vnd.microsoft.icon",
    ".ics": "text/calendar",
    ".jar": "application/java-archive",
    ".mpkg": "application/vnd.apple.installer+xml",
    ".odp": "application/vnd.oasis.opendocument.presentation",
    ".ods": "application/vnd.oasis.opendocument.spreadsheet",
    ".odt": "application/vnd.oasis.opendocument.text",
    ".oga": "audio/ogg",
    ".ogv": "video/ogg",
    ".ogx": "application/ogg",
    ".opus": "audio/opus",
    ".otf": "font/otf",
    ".png": "image/png",
    ".pdf": "application/pdf",
    ".php": "application/x-httpd-php",
    ".ppt": "application/vnd.ms-powerpoint",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.document",
    ".rar": "application/vnd.rar",
    ".rtf": "application/rtf",
    ".sh": "application/x-sh",
    ".svg": "image/svg+xml",
    ".swf": "application/x-shockwave-flash",
    ".tar": "application/x-tar",
    ".tif": "image/tiff",
    ".tiff": "image/tiff",
    ".ts": "video/mp2t",
    ".ttf": "font/ttf",
    ".txt": "text/plain",
    ".vsd": "application/vnd.visio",
    ".wav": "audio/wav",
    ".weba": "audio/webm",
    ".webm": "video/webm",
    ".webp": "image/webp",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".xhtml": "application/xhtml+xml",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".xml": "application/xml",
    ".xul": "application/vnd.mozilla.xul+xml",
    ".zip": "application/zip",
    ".3gp": "video/3gpp",
    ".3g2": "video/3gpp2",
    ".7z": "application/x-7z-compressed",
    ".mp4": "video/mp4",
    ".m4v": "video/x-m4v",
    ".m4a": "audio/mp4",
    ".mov": "video/quicktime",
    ".flac": "audio/flac",
    ".wasm": "application/wasm",
    ".map": "application/json",
    ".webmanifest": "application/manifest+json",
    ".heic": "image/heic",
    ".heif": "image/heif",
    ".md": "text/markdown",
    ".yaml": "application/x-yaml",
    ".yml": "application/x-yaml",
});

export const mainWorkerScript = () => `// moved import for { parentPort }// moved import for { URL }// moved import for http// moved import for https

function processResponseByContentType(buffer, contentType, url) {
    function getContentTypeCategory(mimeType) {
        if (!mimeType) return "unknown";
        if (mimeType.includes("json")) return "json";
        if (mimeType.includes("text/") || mimeType.includes("xml")) return "text";
        if (mimeType.includes("image/")) return "image";
        if (mimeType.includes("audio/")) return "audio";
        if (mimeType.includes("video/")) return "video";
        if (mimeType.includes("font/")) return "font";
        if (mimeType.includes("octet-stream") || mimeType.includes("zip")) return "binary";
        return "other";
    }

    const category = getContentTypeCategory(contentType);
    switch (category) {
        case "json":
            try {
                const text = buffer.toString();
                if ((text.startsWith("{") && text.endsWith("}")) || (text.startsWith("[") && text.endsWith("]"))) {
                    return JSON.parse(text);
                }
                return text;
            } catch {
                return buffer.toString();
            }
        case "text":
            return buffer.toString();
        default:
            return buffer;
    }
}

parentPort.on("message", async (task) => {
    try {
        const result = await performRequest(task);
        parentPort.postMessage({ id: task.id, result });
    } catch (error) {
        parentPort.postMessage({ id: task.id, error: error.message });
    }
});

function performRequest(task) {
    return new Promise((resolve, reject) => {
        const url = new URL(task.url);
        const protocol = url.protocol === "https:" ? https : http;

        const req = protocol.request(
            {
                hostname: url.hostname,
                port: url.port || (url.protocol === "https:" ? 443 : 80),
                path: url.pathname + url.search,
                method: task.method,
                headers: task.headers,
                timeout: task.timeout,
            },
            (res) => {
                const chunks = [];
                res.on("data", (chunk) => chunks.push(chunk));
                res.on("end", () => {
                    const buffer = Buffer.concat(chunks);
                    const processedData = processResponseByContentType(buffer, res.headers["content-type"], task.url);

                    resolve({
                        data: processedData,
                        status: res.statusCode,
                        ok: (res.statusCode | 0) >= 200 && (res.statusCode | 0) < 300,
                        headers: res.headers,
                        size: buffer.length,
                        contentType: res.headers["content-type"] || null,
                         url: task.url
                    });
                });
            }
        );

        req.on("error", reject);
        if (task.timeout && task.timeout > 0) {
            req.setTimeout(task.timeout, () => {
                req.destroy(new Error("Timeout"));
            });
        }
        if (task.body) req.write(task.body);
        req.end();
    });
}
`;


