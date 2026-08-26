// Default RGB Configuration
const defaultRGBConfig = { R: 255, G: 255, B: 255 }; // Default to white
let useColors = true; // Toggle for using colors (set to `false` to disable)

// Function to apply default RGB values
exports.applyDefaults = (R, G, B) => ({
    R: R !== undefined ? R : defaultRGBConfig.R,
    G: G !== undefined ? G : defaultRGBConfig.G,
    B: B !== undefined ? B : defaultRGBConfig.B,
});

// Function to generate RGB-styled string
exports.rgb = (R, G, B) => (string) => {
    try {
        // Apply default RGB values
        const { R: r, G: g, B: b } = exports.applyDefaults(R, G, B);

        // Validate RGB values
        if ([r, g, b].some((value) => value < 0 || value > 255)) {
            throw new Error("RGB values must be in the range 0-255.");
        }

        // Return the styled string or plain string if colors are disabled
        return useColors ? `\x1b[38;2;${r};${g};${b}m${string}\x1b[0m` : string;
    } catch (e) {
        return `Error generating colored text: ${e.message}`;
    }
};

// Function to toggle color usage
exports.setUseColors = (value) => {
    useColors = value;
};

module.exports = () => ({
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
    purple: (string) => `\x1b[0;35m${string}\x1b[0m`, // Alias for magenta

    // Extended Colors
    orange: (string) => this.rgb(255, 165, 0)(string),
    pink: (string) => this.rgb(255, 192, 203)(string),
    brown: (string) => this.rgb(165, 42, 42)(string),
    gray: (string) => this.rgb(128, 128, 128)(string),
    lightGray: (string) => this.rgb(211, 211, 211)(string),
    darkGray: (string) => this.rgb(169, 169, 169)(string),
    lightBlue: (string) => this.rgb(173, 216, 230)(string),
    darkBlue: (string) => this.rgb(0, 0, 139)(string),
    lightGreen: (string) => this.rgb(144, 238, 144)(string),
    darkGreen: (string) => this.rgb(0, 100, 0)(string),
    gold: (string) => this.rgb(255, 215, 0)(string),
    silver: (string) => this.rgb(192, 192, 192)(string),
    teal: (string) => this.rgb(0, 128, 128)(string),
    navy: (string) => this.rgb(0, 0, 128)(string),
    lavender: (string) => this.rgb(230, 230, 250)(string),
    peach: (string) => this.rgb(255, 218, 185)(string),
    coral: (string) => this.rgb(255, 127, 80)(string),
    crimson: (string) => this.rgb(220, 20, 60)(string),
    indigo: (string) => this.rgb(75, 0, 130)(string),
    violet: (string) => this.rgb(238, 130, 238)(string),
    khaki: (string) => this.rgb(240, 230, 140)(string),
    beige: (string) => this.rgb(245, 245, 220)(string),
    mint: (string) => this.rgb(189, 252, 201)(string),
    ivory: (string) => this.rgb(255, 255, 240)(string),
    salmon: (string) => this.rgb(250, 128, 114)(string),
    chocolate: (string) => this.rgb(210, 105, 30)(string),
    wheat: (string) => this.rgb(245, 222, 179)(string),
    plum: (string) => this.rgb(221, 160, 221)(string),
    lime: (string) => this.rgb(0, 255, 0)(string),
    skyBlue: (string) => this.rgb(135, 206, 235)(string),
    seaGreen: (string) => this.rgb(46, 139, 87)(string),
    olive: (string) => this.rgb(128, 128, 0)(string),
    maroon: (string) => this.rgb(128, 0, 0)(string),
    forestGreen: (string) => this.rgb(34, 139, 34)(string),
    royalBlue: (string) => this.rgb(65, 105, 225)(string),
    sand: (string) => this.rgb(194, 178, 128)(string),
    azure: (string) => this.rgb(240, 255, 255)(string),
    tan: (string) => this.rgb(210, 180, 140)(string),
    aquamarine: (string) => this.rgb(127, 255, 212)(string),
    sienna: (string) => this.rgb(160, 82, 45)(string),

    // Extended Colors
    gainsboro: (string) => this.rgb(220, 220, 220)(string),
    antiqueWhite: (string) => this.rgb(250, 235, 215)(string),
    snow: (string) => this.rgb(255, 250, 250)(string),
    linen: (string) => this.rgb(250, 240, 230)(string),
    fireBrick: (string) => this.rgb(178, 34, 34)(string),
    darkRed: (string) => this.rgb(139, 0, 0)(string),
    lightCoral: (string) => this.rgb(240, 128, 128)(string),
    hotPink: (string) => this.rgb(255, 105, 180)(string),
    deepPink: (string) => this.rgb(255, 20, 147)(string),
    darkOrange: (string) => this.rgb(255, 140, 0)(string),
    lightSalmon: (string) => this.rgb(255, 160, 122)(string),
    goldenrod: (string) => this.rgb(218, 165, 32)(string),
    lemonChiffon: (string) => this.rgb(255, 250, 205)(string),
    moccasin: (string) => this.rgb(255, 228, 181)(string),
    paleGreen: (string) => this.rgb(152, 251, 152)(string),
    springGreen: (string) => this.rgb(0, 255, 127)(string),
    lightSeaGreen: (string) => this.rgb(32, 178, 170)(string),
    mediumSeaGreen: (string) => this.rgb(60, 179, 113)(string),
    darkOliveGreen: (string) => this.rgb(85, 107, 47)(string),
    steelBlue: (string) => this.rgb(70, 130, 180)(string),
    dodgerBlue: (string) => this.rgb(30, 144, 255)(string),
    powderBlue: (string) => this.rgb(176, 224, 230)(string),
    midnightBlue: (string) => this.rgb(25, 25, 112)(string),
    slateBlue: (string) => this.rgb(106, 90, 205)(string),
    mediumPurple: (string) => this.rgb(147, 112, 219)(string),
    orchid: (string) => this.rgb(218, 112, 214)(string),
    thistle: (string) => this.rgb(216, 191, 216)(string),
    mediumVioletRed: (string) => this.rgb(199, 21, 133)(string),
    darkOrchid: (string) => this.rgb(153, 50, 204)(string),
    peru: (string) => this.rgb(205, 133, 63)(string),
    saddleBrown: (string) => this.rgb(139, 69, 19)(string),
    rosyBrown: (string) => this.rgb(188, 143, 143)(string),
    burlywood: (string) => this.rgb(222, 184, 135)(string),
    darkKhaki: (string) => this.rgb(189, 183, 107)(string),
    paleTurquoise: (string) => this.rgb(175, 238, 238)(string),
    darkTurquoise: (string) => this.rgb(0, 206, 209)(string),
    mediumAquamarine: (string) => this.rgb(102, 205, 170)(string),
    lightCyan: (string) => this.rgb(224, 255, 255)(string),
    cadetBlue: (string) => this.rgb(95, 158, 160)(string),

    goldMetallic: (string) => this.rgb(212, 175, 55)(string),
    oldGold: (string) => this.rgb(207, 181, 59)(string),
    brass: (string) => this.rgb(181, 166, 66)(string),
    paleVioletRed: (string) => this.rgb(219, 112, 147)(string),
    fuchsia: (string) => this.rgb(255, 0, 255)(string),
    byzantium: (string) => this.rgb(112, 41, 99)(string),
    emerald: (string) => this.rgb(80, 200, 120)(string),
    cerulean: (string) => this.rgb(0, 123, 167)(string),
    cobaltBlue: (string) => this.rgb(0, 71, 171)(string),
    venetianRed: (string) => this.rgb(200, 8, 21)(string),
    burntUmber: (string) => this.rgb(138, 51, 36)(string),
    auburn: (string) => this.rgb(165, 42, 42)(string),

    /// Augmentations 

      // Reset
      Color_Off: (string = 'coloring?') => `\x1b[0m${string.toString()}\x1b[0m`, //'\033[0m',       // Text Reset
      // Regular Colors
      Black: (string = 'coloring?') => `\x1b[0;30m${string.toString()}\x1b[0m`,//'\033[0;30m',        // Black
      Red: (string = 'coloring?') => `\x1b[0;31m${string.toString()}\x1b[0m`,//'\033[0;31m',          // Red
      Green: (string = 'coloring?') => `\x1b[0;32m${string.toString()}\x1b[0m`,//'\033[0;32m',        // Green
      Yellow: (string = 'coloring?') => `\x1b[0;33m${string.toString()}\x1b[0m`,//'\033[0;33m',       // Yellow
      Blue: (string = 'coloring?') => `\x1b[0;34m${string.toString()}\x1b[0m`,//'\033[0;34m',         // Blue
      Purple: (string = 'coloring?') => `\x1b[0;35m${string.toString()}\x1b[0m`,//'\033[0;35m',       // Purple
      Cyan: (string = 'coloring?') => `\x1b[0;36m${string.toString()}\x1b[0m`,//'\033[0;36m',         // Cyan
      White: (string = 'coloring?') => `\x1b[0;37m${string.toString()}\x1b[0m`,//'\033[0;37m',        // White

      // Bold
      BBlack: (string = 'coloring?') => `\x1b[1;30m${string.toString()}\x1b[0m`,// '\033[1;30m',       // Black
      BRed: (string = 'coloring?') => `\x1b[1;31m${string.toString()}\x1b[0m`,//'\033[1;31m',         // Red
      BGreen: (string = 'coloring?') => `\x1b[1;32m${string.toString()}\x1b[0m`,//'\033[1;32m',       // Green
      BYellow: (string = 'coloring?') => `\x1b[1;33m${string.toString()}\x1b[0m`,//'\033[1;33m',      // Yellow
      BBlue: (string = 'coloring?') => `\x1b[1;34m${string.toString()}\x1b[0m`,//'\033[1;34m',        // Blue
      BPurple: (string = 'coloring?') => `\x1b[1;35m${string.toString()}\x1b[0m`,//'\033[1;35m',      // Purple
      BCyan: (string = 'coloring?') => `\x1b[1;36m${string.toString()}\x1b[0m`,//'\033[1;36m',        // Cyan
      BWhite: (string = 'coloring?') => `\x1b[1;37m${string.toString()}\x1b[0m`,//'\033[1;37m',       // White

      // Underline
      UBlack: (string = 'coloring?') => `\x1b[4;30m${string.toString()}\x1b[0m`,//'\033[4;30m',       // Black
      URed: (string = 'coloring?') => `\x1b[4;31m${string.toString()}\x1b[0m`,//'\033[4;31m',         // Red
      UGreen: (string = 'coloring?') => `\x1b[4;32m${string.toString()}\x1b[0m`,//'\033[4;32m',       // Green
      UYellow: (string = 'coloring?') => `\x1b[4;33m${string.toString()}\x1b[0m`,//'\033[4;33m',      // Yellow
      UBlue: (string = 'coloring?') => `\x1b[4;34m${string.toString()}\x1b[0m`,//'\033[4;34m',        // Blue
      UPurple: (string = 'coloring?') => `\x1b[4;35m${string.toString()}\x1b[0m`,//'\033[4;35m',      // Purple
      UCyan: (string = 'coloring?') => `\x1b[4;36m${string.toString()}\x1b[0m`,//'\033[4;36m',        // Cyan
      UWhite: (string = 'coloring?') => `\x1b[4;37m${string.toString()}\x1b[0m`,//'\033[4;37m',       // White

      // Background
      On_Black: (string = 'coloring?') => `\x1b[40m${string.toString()}\x1b[0m`,//'\033[40m',       // Black
      On_Red: (string = 'coloring?') => `\x1b[41m${string.toString()}\x1b[0m`,//'\033[41m',         // Red
      On_Green: (string = 'coloring?') => `\x1b[42m${string.toString()}\x1b[0m`,//'\033[42m',       // Green
      On_Yellow: (string = 'coloring?') => `\x1b[43m${string.toString()}\x1b[0m`,//'\033[43m',      // Yellow
      On_Blue: (string = 'coloring?') => `\x1b[44m${string.toString()}\x1b[0m`,//'\033[44m',        // Blue
      On_Purple: (string = 'coloring?') => `\x1b[45m${string.toString()}\x1b[0m`,//'\033[45m',      // Purple
      On_Cyan: (string = 'coloring?') => `\x1b[46m${string.toString()}\x1b[0m`,//'\033[46m',        // Cyan
      On_White: (string = 'coloring?') => `\x1b[47m${string.toString()}\x1b[0m`,//'\033[47m',       // White

      // High Intensity
      IBlack: (string = 'coloring?') => `\x1b[0;90m${string.toString()}\x1b[0m`,//'\033[0;90m',       // Black
      IRed: (string = 'coloring?') => `\x1b[0;91m${string.toString()}\x1b[0m`,//'\033[0;91m',         // Red
      IGreen: (string = 'coloring?') => `\x1b[0;92m${string.toString()}\x1b[0m`,//'\033[0;92m',       // Green
      IYellow: (string = 'coloring?') => `\x1b[0;93m${string.toString()}\x1b[0m`,//'\033[0;93m',      // Yellow
      IBlue: (string = 'coloring?') => `\x1b[0;94m${string.toString()}\x1b[0m`,//'\033[0;94m',        // Blue
      IPurple: (string = 'coloring?') => `\x1b[0;95m${string.toString()}\x1b[0m`,//'\033[0;95m',      // Purple
      ICyan: (string = 'coloring?') => `\x1b[0;96m${string.toString()}\x1b[0m`,//'\033[0;96m',        // Cyan
      IWhite: (string = 'coloring?') => `\x1b[0;97m${string.toString()}\x1b[0m`,//'\033[0;97m',       // White

      // Bold High Intensity
      BIBlack: (string = 'coloring?') => `\x1b[1;90m${string.toString()}\x1b[0m`,//'\033[1;90m',      // Black
      BIRed: (string = 'coloring?') => `\x1b[1;91m${string.toString()}\x1b[0m`,//'\033[1;91m',        // Red
      BIGreen: (string = 'coloring?') => `\x1b[1;92m${string.toString()}\x1b[0m`,//'\033[1;92m',      // Green
      BIYellow: (string = 'coloring?') => `\x1b[1;93m${string.toString()}\x1b[0m`,//'\033[1;93m',     // Yellow
      BIBlue: (string = 'coloring?') => `\x1b[1;94m${string.toString()}\x1b[0m`,//'\033[1;94m',       // Blue
      BIPurple: (string = 'coloring?') => `\x1b[1;95m${string.toString()}\x1b[0m`,//'\033[1;95m',     // Purple
      BICyan: (string = 'coloring?') => `\x1b[1;96m${string.toString()}\x1b[0m`,//'\033[1;96m',       // Cyan
      BIWhite: (string = 'coloring?') => `\x1b[1;97m${string.toString()}\x1b[0m`,//'\033[1;97m',      // White

      // High Intensity backgrounds
      On_IBlack: (string = 'coloring?') => `\x1b[0;100m${string.toString()}\x1b[0m`,//'\033[0;100m',   // Black
      On_IRed: (string = 'coloring?') => `\x1b[0;101m${string.toString()}\x1b[0m`,//'\033[0;101m',     // Red
      On_IGreen: (string = 'coloring?') => `\x1b[0;102m${string.toString()}\x1b[0m`,//'\033[0;102m',   // Green
      On_IYellow: (string = 'coloring?') => `\x1b[0;103m${string.toString()}\x1b[0m`,//'\033[0;103m',  // Yellow
      On_IBlue: (string = 'coloring?') => `\x1b[0;104m${string.toString()}\x1b[0m`,//'\033[0;104m',    // Blue
      On_IPurple: (string = 'coloring?') => `\x1b[0;105m${string.toString()}\x1b[0m`,//'\033[0;105m',  // Purple
      On_ICyan: (string = 'coloring?') => `\x1b[0;106m${string.toString()}\x1b[0m`,//'\033[0;106m',    // Cyan
      On_IWhite: (string = 'coloring?') => `\x1b[0;107m${string.toString()}\x1b[0m`,//'\033[0;107m',   // White
      //
      Reset: (string = 'coloring?') => `\x1b[0m${string.toString()}\x1b[0m`,//'\e[0m',
      Bright: (string = 'coloring?') => `\x1b[1m${string.toString()}\x1b[0m`,
      Dim: (string = 'coloring?') => `\x1b[2m${string.toString()}\x1b[0m`,//'\e[2m',
      Underscore: (string = 'coloring?') => `\x1b[4m${string.toString()}\x1b[0m`,//'\e[4m',
      Blink: (string = 'coloring?') => `\x1b[5m${string.toString()}\x1b[0m`,//'\e[5m',
      Reverse: (string = 'coloring?') => `\x1b[7m${string.toString()}\x1b[0m`,//'\e[7m',
      Hidden: (string = 'coloring?') => `\x1b[8m${string.toString()}\x1b[0m`,//'\e[8m',

      FgBlack: (string = 'coloring?') => `\x1b[30m${string.toString()}\x1b[0m`,//'\e[30m',
      FgRed: (string = 'coloring?') => `\x1b[31m${string.toString()}\x1b[0m`,//'\e[31m',
      FgGreen: (string = 'coloring?') => `\x1b[32m${string.toString()}\x1b[0m`,//'\e[32m',
      FgYellow: (string = 'coloring?') => `\x1b[33m${string.toString()}\x1b[0m`,//'\e[33m',
      FgBlue: (string = 'coloring?') => `\x1b[34m${string.toString()}\x1b[0m`,//'\e[34m',
      FgMagenta: (string = 'coloring?') => `\x1b[35m${string.toString()}\x1b[0m`,//'\e[35m',
      FgCyan: (string = 'coloring?') => `\x1b[36m${string.toString()}\x1b[0m`,//'\e[36m',
      FgWhite: (string = 'coloring?') => `\x1b[37m${string.toString()}\x1b[0m`,//'\e[37m',

      BgBlack: (string = 'coloring?') => `\x1b[40m${string.toString()}\x1b[0m`,//'\e[40m',
      BgRed: (string = 'coloring?') => `\x1b[41m${string.toString()}\x1b[0m`,//'\e[41m',
      BgGreen: (string = 'coloring?') => `\x1b[42m${string.toString()}\x1b[0m`,//'\e[42m',
      BgYellow: (string = 'coloring?') => `\x1b[43m${string.toString()}\x1b[0m`,//'\e[43m',
      BgBlue: (string = 'coloring?') => `\x1b[44m${string.toString()}\x1b[0m`,//'\e[44m',
      BgMagenta: (string = 'coloring?') => `\x1b[45m${string.toString()}\x1b[0m`,//'\e[45m',
      BgCyan: (string = 'coloring?') => `\x1b[46m${string.toString()}\x1b[0m`,//'\e[46m',
      BgWhite: (string = 'coloring?') => `\x1b[47m${string.toString()}\x1b[0m`,//'\e[47m',
});

// module.exports =  () => ({
//   reset: (string) => `\x1b[0m${string}\x1b[0m`,
//   black: (string) => `\x1b[0;30m${string}\x1b[0m`,
//   red: (string) => `\x1b[0;31m${string}\x1b[0m`,
//   green: (string) => `\x1b[0;32m${string}\x1b[0m`,
//   yellow: (string) => `\x1b[0;33m${string}\x1b[0m`,
//   blue: (string) => `\x1b[0;34m${string}\x1b[0m`,
//   magenta: (string) => `\x1b[0;35m${string}\x1b[0m`,
//   cyan: (string) => `\x1b[0;36m${string}\x1b[0m`,
//   white: (string) => `\x1b[0;37m${string}\x1b[0m`,
//   bold: (string) => `\x1b[1m${string}\x1b[0m`,
//   italic: (string) => `\x1b[3m${string}\x1b[0m`,
//   underline: (string) => `\x1b[4m${string}\x1b[0m`,
//   strikethrough: (string) => `\x1b[9m${string}\x1b[0m`,
//   inverse: (string) => `\x1b[7m${string}\x1b[0m`,
//   hidden: (string) => `\x1b[8m${string}\x1b[0m`,
//   bgBlack: (string) => `\x1b[40m${string}\x1b[0m`,
//   bgRed: (string) => `\x1b[41m${string}\x1b[0m`,
//   bgGreen: (string) => `\x1b[42m${string}\x1b[0m`,
//   bgYellow: (string) => `\x1b[43m${string}\x1b[0m`,
//   bgBlue: (string) => `\x1b[44m${string}\x1b[0m`,
//   bgMagenta: (string) => `\x1b[45m${string}\x1b[0m`,
//   bgCyan: (string) => `\x1b[46m${string}\x1b[0m`,
//   bgWhite: (string) => `\x1b[47m${string}\x1b[0m`,
//   bgBold: (string) => `\x1b[1m${string}\x1b[0m`,
//   inverse: (string) => `\x1b[7m${string}\x1b[0m`,
//   hidden: (string) => `\x1b[8m${string}\x1b[0m`,
//   purple: (string) => `\x1b[0;35m${string}\x1b[0m`,

// });
