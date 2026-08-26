
// src/submodules/colors/gradient-presets.js

import { gradient } from "./gradient.js";

// ------------------------------------------------------------
// Preset definitions — all in TrueColor (# hex values)
// ------------------------------------------------------------
const PRESETS = {
    sunset: [
        "#ff5f6d", // pink/red
        "#ffc371"  // golden
    ],

    neon: [
        "#39ff14", // electric green
        "#00eaff", // cyan neon
        "#ff00f4"  // magenta neon
    ],

    fire: [
        "#ff0000", // red
        "#ff8c00", // dark orange
        "#ffff00"  // yellow
    ],

    rawnode: [
        "#1e3a8a", // deep blue
        "#3b82f6", // bright blue
        "#60a5fa", // soft blue highlight
        "#3b82f6", // back to core blue
        "#1e3a8a"  // anchor deep blue
    ]
};

// ------------------------------------------------------------
// Internal: compile presets into callable functions
// ------------------------------------------------------------
function makePreset(stops) {
    const g = gradient(stops);
    return (text) => g.apply(text);
}

// ------------------------------------------------------------
// Public API: gradient.presets.<name>
// ------------------------------------------------------------
export const presets = {
    sunset: makePreset(PRESETS.sunset),
    neon: makePreset(PRESETS.neon),
    fire: makePreset(PRESETS.fire),
    rawnode: makePreset(PRESETS.rawnode),

    // For custom user presets
    create(stops) {
        return makePreset(stops);
    },

    // Introspection
    list() {
        return Object.keys(PRESETS);
    }
};

export default presets;
