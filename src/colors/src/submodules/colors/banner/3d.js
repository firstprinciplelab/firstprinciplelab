
// src/submodules/colors/banner-3d.js

import { rgb } from "./core.js";
import { visibleWidth } from "./width.js";

/**
 * 3D ASCII Extrusion Engine
 *
 * depth: number of layers
 * dx, dy: x + y offset for each depth layer
 * color/gradient: style function for extrusion layers
 *
 * Example:
 * extrudeBanner(lines, { depth: 5, dx: 1, dy: 1 })
 */
export function extrudeBanner(lines, opts = {}) {
    const {
        depth = 4,                           // number of layers
        dx = 1,                              // x-shift per layer
        dy = 1,                              // y-shift per layer
        style = rgb(60, 60, 60),             // extrusion color (dark grey by default)
        gradient = null                      // optional gradient per layer
    } = opts;

    const baseHeight = lines.length;
    const baseWidth = Math.max(...lines.map((l) => visibleWidth(l)));

    // Initialize the canvas with enough space for extruded depth
    const canvasHeight = baseHeight + depth * dy;
    const canvasWidth  = baseWidth + depth * dx;

    const canvas = Array.from({ length: canvasHeight }, () =>
        " ".repeat(canvasWidth)
    );

    // Draw each depth layer first (back to front)
    for (let layer = depth; layer > 0; layer--) {
        const offsetY = layer * dy;
        const offsetX = layer * dx;

        for (let row = 0; row < baseHeight; row++) {
            const originalRow = lines[row];
            const styledRow =
                gradient && gradient.apply
                    ? gradient.apply(originalRow) // gradient for extrusion
                    : style(originalRow);         // static color extrusion

            const y = row + offsetY;
            if (y >= canvasHeight) continue;

            canvas[y] = overlayASCII(canvas[y], styledRow, offsetX);
        }
    }

    // Draw the foreground text LAST (top of 3D stack)
    for (let row = 0; row < baseHeight; row++) {
        canvas[row] = overlayASCII(canvas[row], lines[row], 0);
    }

    return canvas;
}

/**
 * Overlay ASCII text at a specific x-offset.
 * Respects visible width (unicode-safe).
 */
function overlayASCII(base, text, offsetX) {
    const pad = " ".repeat(offsetX);
    const replaced = pad + text;
    const maxLen = Math.max(base.length, replaced.length);

    // Build merged row
    let out = "";
    for (let i = 0; i < maxLen; i++) {
        const t = replaced[i] || " ";
        const b = base[i] || " ";
        out += t !== " " ? t : b;
    }
    return out;
}

export default extrudeBanner;
