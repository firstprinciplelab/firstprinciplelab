
// src/submodules/colors/fonts/index.js

import { BLOCK_FONT } from "./block.js";

// ------------------------------------------------------------
// FONT REGISTRY
// ------------------------------------------------------------

/**
 * Holds all available banner fonts.
 * Fonts are objects mapping characters → array of rows.
 */
export const FONT_REGISTRY = Object.create(null);

// Register built-in default font
FONT_REGISTRY["block"] = BLOCK_FONT;

// ------------------------------------------------------------
// THIN FONT (Minimal width, clean for compact banners)
// ------------------------------------------------------------
const THIN_FONT = {
    "A": [" /\ ", "/  \\", "----", "|  |", "|  |"],
    "B": ["|‾‾\\", "|__/","|‾‾\\","|__/"],
    "C": [" /‾‾", "|   ", "|   ", " \\__"],
    "D": ["|‾‾\\","|   |","|   |","|__/"],
    "E": ["|‾‾‾", "|__ ", "|   ", "|___"],
    "R": ["|‾‾\\","|__/","|\\  ","| \\ "],
    "W": ["|\\  /|","| \\/ |","|    |"],
    "N": ["|\\  |","| \\ |","|  \\|"],
    "O": [" /‾\\","|   |"," \\_/"],
    "D": ["|‾‾\\","|   |","|__/"],
    " ": ["  ","  ","  ","  "]
};
FONT_REGISTRY["thin"] = THIN_FONT;

// ------------------------------------------------------------
// SLANT FONT (Diagonal angle style)
// ------------------------------------------------------------
const SLANT_FONT = {
    "A": ["   /\\ ", "  /  \\", " / /\\ \\", "/ ____ \\", "/_/    \\_\\"],
    "R": [" ____  ", "|  _ \\", "| |_) |", "|  _ < ", "| |_) |", "|____/ "],
    "W": ["__      __","\\ \\    / /"," \\ \\  / / ","  \\ \\/ /  ","   \\__/   "],
    "N": [" _   _ ", "| \\ | |","|  \\| |","| . ` |","| |\\  |","|_| \\_|"],
    "O": ["  ___  "," / _ \\ ","| | | |","| | | |","| |_| |"," \\___/ "],
    "D": [" ____  ","|  _ \\ ","| | | |","| | | |","| |_| |","|____/ "],
    " ": ["  ","  ","  "]
};
FONT_REGISTRY["slant"] = SLANT_FONT;

// ------------------------------------------------------------
// ROMAN FONT (Elegant serif-like style)
// ------------------------------------------------------------
const ROMAN_FONT = {
    "A": ["   __ _ ", "  / _` |", " | (_| |", "  \\__,_|"],
    "R": [" _ __ ", "| '__|", "| |   ", "|_|   "],
    "W": ["__      __","\\ \\    / /"," \\ \\  / / ","  \\ \\/ /  ", "   \\__/   "],
    "N": [" _   _ ","| \\ | |","|  \\| |","| |\\  |","|_| \\_|"],
    "O": ["  ___  "," / _ \\ ","| | | |","| | | |","| |_| |"," \\___/ "],
    "D": [" ____  ","|  _ \\ ", "| | | |","| |_| |","|____/ "],
    " ": ["  ","  "]
};
FONT_REGISTRY["roman"] = ROMAN_FONT;


// ------------------------------------------------------------
// FONT API
// ------------------------------------------------------------

/**
 * Register a custom font at runtime.
 * 
 * @param {string} name - font name
 * @param {Object} fontObject - character → string[] rows
 */
export function registerFont(name, fontObject) {
    if (!fontObject || typeof fontObject !== "object") {
        throw new Error(`Invalid font object for font '${name}'.`);
    }
    FONT_REGISTRY[name] = fontObject;
}

/**
 * Retrieve font by name (fallback to block font)
 */
export function getFont(name = "block") {
    return FONT_REGISTRY[name] || FONT_REGISTRY["block"];
}
