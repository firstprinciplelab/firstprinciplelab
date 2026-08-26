
'use strict';
import couleurs from "../core/index.js";


// src/submodules/blinking-text/index.js
// moved import for couleurs // assuming you've set up `couleurs` with gradient support

export default (text,  color1 = "red", color2 = "white", interval = 500, stopBlinking = false) => {
    let currentColor = true;
    let colorFunc1, colorFunc2;
    if(color1 && Array.isArray(color1)) {
        if(color1.length === 1) {
            colorFunc1 = couleurs.rgb(color1[0], 0, 0);
        }else if(color1.length === 2) {
            colorFunc1 = couleurs.rgb(color1[0], color1[1], 0);
        }else if(color1.length === 3) {
            colorFunc1 = couleurs.rgb(color1[0], color1[1], color1[2]);
        }else{
            throw new Error("Invalid color1 input: must be a string or an array of rgb color values");
        }
    }else{
        colorFunc1 = couleurs[color1] || couleurs.red;
    }

    if(color2 && Array.isArray(color2)) {
        if(color2.length === 1) {
            colorFunc2 = couleurs.rgb(color2[0], 0, 0);
        }else if(color2.length === 2) {
            colorFunc2 = couleurs.rgb(color2[0], color2[1], 0);
        }else if(color2.length === 3) {
            colorFunc2 = couleurs.rgb(color2[0], color2[1], color2[2]);
        }else{
            throw new Error("Invalid color2 input: must be a string or an array of rgb color values");
        }
    }else{
        colorFunc2 = couleurs[color2] || couleurs.white;
    }

    // colorFunc1 = couleurs[color1] || couleurs.red;
    // colorFunc2 = couleurs[color2] || couleurs.white;

    const blinkInterval = setInterval(() => {
        process.stdout.write(`\r${currentColor ? colorFunc1(text) : colorFunc2(text)}`);
        currentColor = !currentColor;
    }, interval);

    if(stopBlinking && stopBlinking === true) return;

    //Stop blinking after a specified duration
    setTimeout(() => clearInterval(blinkInterval), interval * 10);
};
