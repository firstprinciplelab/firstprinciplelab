//const couleurs = require('../')(); // assuming you've set up `couleurs` with gradient support


// const couleurs = require('../')();

// Function to convert HSV to RGB

  
module.exports =  () => ({
    reset: (string) => `\x1b[0m${string}\x1b[0m`,
    black: (string) => `\x1b[0;30m${string}\x1b[0m`,
    red: (string) => `\x1b[0;31m${string}\x1b[0m`,
    green: (string) => `\x1b[0;32m${string}\x1b[0m`,
    yellow: (string) => `\x1b[0;33m${string}\x1b[0m`,
    blue: (string) => `\x1b[0;34m${string}\x1b[0m`,
    magenta: (string) => `\x1b[0;35m${string}\x1b[0m`,
    cyan: (string) => `\x1b[0;36m${string}\x1b[0m`,
    white: (string) => `\x1b[0;37m${string}\x1b[0m`,
    bold: (string) => `\x1b[1m${string}\x1b[0m`,
    italic: (string) => `\x1b[3m${string}\x1b[0m`,
    underline: (string) => `\x1b[4m${string}\x1b[0m`,
    strikethrough: (string) => `\x1b[9m${string}\x1b[0m`,
    inverse: (string) => `\x1b[7m${string}\x1b[0m`,
    hidden: (string) => `\x1b[8m${string}\x1b[0m`,
    bgBlack: (string) => `\x1b[40m${string}\x1b[0m`,
    bgRed: (string) => `\x1b[41m${string}\x1b[0m`,
    bgGreen: (string) => `\x1b[42m${string}\x1b[0m`,
    bgYellow: (string) => `\x1b[43m${string}\x1b[0m`,
    bgBlue: (string) => `\x1b[44m${string}\x1b[0m`,
    bgMagenta: (string) => `\x1b[45m${string}\x1b[0m`,
    bgCyan: (string) => `\x1b[46m${string}\x1b[0m`,
    bgWhite: (string) => `\x1b[47m${string}\x1b[0m`,
   
      
    horizontalGradient: (string, startColor, endColor) => {
        const gradient = couleurs.interpolate(startColor, endColor);
        return string.split('').map(char => gradient(char)).join('');
    },
    verticalGradient: (string, startColor, endColor) => {
        const gradient = couleurs.interpolate(startColor, endColor);
        return string.split('\n').map(line => gradient(line)).join('\n');
    },
    radialGradient: (string, startColor, endColor) => {
        const gradient = couleurs.interpolate(startColor, endColor);
        return string.split('').map(char => gradient(char)).join('');
    },
    linearGradient: (string, startColor, endColor) => {
        const gradient = couleurs.interpolate(startColor, endColor);
        return string.split('').map(char => gradient(char)).join('');
    },
    rainbow: (string) => {
        const rainbowColors = [
            { R: 255, G: 0, B: 0 },
            { R: 255, G: 127, B: 0 },
            { R: 255, G: 255, B: 0 },
            { R: 0, G: 255, B: 0 },
            { R: 0, G: 0, B: 255 },
            { R: 75, G: 0, B: 130 },
            { R: 143, G: 0, B: 255 },
        ];
        let colorIndex = 0;
        return string.split('').map(char => {
            const color = rainbowColors[colorIndex];
            colorIndex = (colorIndex + 1) % rainbowColors.length;
            return couleurs.rgb(color.R, color.G, color.B)(char);
        }).join('');
    },
    rgb: (R, G, B) => (string) => `\x1b[38;2;${R};${G};${B}m${string}\x1b[0m`,
    bgRgb: (R, G, B) => (string) => `\x1b[48;2;${R};${G};${B}m${string}\x1b[0m`,
    hsl: (H, S, L) => (string) => `\x1b[38;2;${H};${S};${L}m${string}\x1b[0m`,
    bgHsl: (H, S, L) => (string) => `\x1b[48;2;${H};${S};${L}m${string}\x1b[0m`,
    hsv: (H, S, V) => (string) => `\x1b[38;2;${H};${S};${V}m${string}\x1b[0m`,
    bgHsv: (H, S, V) => (string) => `\x1b[48;2;${H};${S};${V}m${string}\x1b[0m`,
   
    
    // random: (string) => {
    //     const R = Math.floor(Math.random() * 256);
    //     const G = Math.floor(Math.random() * 256);
    //     const B = Math.floor(Math.random() * 256);
    //     return couleurs.rgb(R, G, B)(string);
    // },
    // rainbowRandom: (string) => {
    //     const R = Math.floor(Math.random() * 256);
    //     const G = Math.floor(Math.random() * 256);
    //     const B = Math.floor(Math.random() * 256);
    //     return couleurs.rainbow(couleurs.rgb(R, G, B)(string));
    // },
    // rainbowGradient: (string, startColor, endColor) => {
    //     const R = Math.floor(Math.random() * 256);
    //     const G = Math.floor(Math.random() * 256);
    //     const B = Math.floor(Math.random() * 256);
    //     return couleurs.rainbow(couleurs.rgb(R, G, B)(string));
    // },
    // gradient: (string, startColor, endColor) => {
    //     return couleurs.horizontalGradient(string, startColor, endColor);
    // },
    // teal: (string, startColor, endColor) => {
    //     return couleurs.horizontalGradient(string, startColor, endColor);
    // },
    inverse: (string) => `\x1b[7m${string}\x1b[0m`,
    hidden: (string) => `\x1b[8m${string}\x1b[0m`,

});