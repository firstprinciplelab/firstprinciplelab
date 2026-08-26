
'use strict';
import colors from "../color-functions/index.js";


// This is the correct path from this file to the color-functions module.// moved import for colors

// --- Pre-defined Theme Palettes ---

const themes = {
    neon: {
        error: colors.fg('#ff0055').bold,
        warn: colors.fg('#ffff00'),
        info: colors.fg('#00ffff'),
        success: colors.fg('#57ff14'),
        debug: colors.fg('#f72585'),
        prompt: colors.fg('#7209b7'),
    },
    earth: {
        error: colors.fg('#c1121f'), // Blood red
        warn: colors.fg('#ffba08'), // Gold
        info: colors.fg('#0081a7'), // Cerulean blue
        success: colors.fg('#00a300'), // Forest green
        debug: colors.fg('#a52a2a'), // Brown
        prompt: colors.fg('#6b8e23'), // Olive drab
    },
    default: {
        error: colors.red.bold,
        warn: colors.yellow,
        info: colors.cyan,
        success: colors.green,
        debug: colors.magenta,
        prompt: colors.gray,
    }
};

/**
 * Creates a theme object with ready-to-use styling functions.
 * @param {string} [themeName='default'] - The name of the theme to use ('default', 'neon', 'earth').
 * @returns {object} An object with styling methods like .error(), .warn(), etc.
 */
function createTheme(themeName = 'default') {
    const selectedTheme = themes[themeName] || themes.default;

    // The status function is now part of the theme object itself
    selectedTheme.status = (statusType, message) => {
        if (selectedTheme[statusType]) {
            return selectedTheme[statusType](message);
        }
        return message; // Return unstyled if status is unknown
    };

    return selectedTheme;
}

export default { createTheme, themes };
