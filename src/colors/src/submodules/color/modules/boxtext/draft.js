

const boxText = (text, style = "single", padding = 1, options = {}) => {
    // Define border characters based on the style
    const borderStyles = {
        single: { top: "─", side: "│", topLeft: "┌", topRight: "┐", bottomLeft: "└", bottomRight: "┘" },
        double: { top: "═", side: "║", topLeft: "╔", topRight: "╗", bottomLeft: "╚", bottomRight: "╝" },
        dashed: { top: "-", side: "|", topLeft: "+", topRight: "+", bottomLeft: "+", bottomRight: "+" },
        dotted: { top: ".", side: ":", topLeft: ":", topRight: ":", bottomLeft: ":", bottomRight: ":" },
        rounded: { top: "─", side: "│", topLeft: "╭", topRight: "╮", bottomLeft: "╰", bottomRight: "╯" },
        heavy: { top: "━", side: "┃", topLeft: "┏", topRight: "┓", bottomLeft: "┗", bottomRight: "┛" },
        doubleRounded: { top: "═", side: "║", topLeft: "╒", topRight: "╕", bottomLeft: "╘", bottomRight: "╛" },
    };

    // Destructure options with defaults
    const {
        textColor = "", // Text color
        borderColor = "", // Border color
        shadow = false, // Shadow option
        customCorners = {}, // Custom corner characters
        gradient = false, // Gradient color option
        paddingTop = padding, // Top padding
        paddingBottom = padding, // Bottom padding
        paddingLeft = padding, // Left padding
        paddingRight = padding, // Right padding
    } = options;

    const { top, side, topLeft, topRight, bottomLeft, bottomRight } = {
        ...borderStyles[style] || borderStyles.single,
        ...customCorners,
    };

    // Apply color functions if provided
    const applyColor = (str, color) => (color ? `${color}${str}\x1b[0m` : str);

    // Split the text into lines and calculate the longest line for box width
    const lines = text.split("\n");
    const maxLength = Math.max(...lines.map(line => line.length));

    // Calculate the width of the box (text length + padding)
    const boxWidth = maxLength + paddingLeft + paddingRight;

    // Create borders with or without gradient
    const createGradientBorder = (borderChar, length) => {
        let coloredBorder = "";
        for (let i = 0; i < length; i++) {
            const gradientColor = gradient ? couleurs().rgb(150 + i * 2, 50 + i * 3, 255 - i * 4) : borderColor;
            coloredBorder += applyColor(borderChar, gradientColor);
        }
        return coloredBorder;
    };

    const topBorder = applyColor(topLeft, borderColor) + createGradientBorder(top, boxWidth) + applyColor(topRight, borderColor);
    const bottomBorder = applyColor(bottomLeft, borderColor) + createGradientBorder(top, boxWidth) + applyColor(bottomRight, borderColor);

    // Create each line with padding and border
    const paddedLines = lines.map(line =>
        applyColor(side, borderColor) +
        " ".repeat(paddingLeft) +
        applyColor(line.padEnd(maxLength), textColor) +
        " ".repeat(paddingRight) +
        applyColor(side, borderColor)
    );

    // Build the final box with padding
    const boxWithPadding = [
        topBorder,
        ...Array(paddingTop).fill(applyColor(side + " ".repeat(boxWidth) + side, borderColor)), // Top padding
        ...paddedLines,
        ...Array(paddingBottom).fill(applyColor(side + " ".repeat(boxWidth) + side, borderColor)), // Bottom padding
        bottomBorder,
    ];

    // Optionally add shadow
    if (shadow) {
        boxWithPadding.push(" ".repeat(boxWidth + 2) + "\u2592"); // Adds a shadow effect with `░`
    }

    return boxWithPadding.join("\n");
};


// const boxText = (text, style = "single", padding = 1, options = {}) => {
//     // Define border characters based on the style
//     const borderStyles = {
//         single: { top: "─", side: "│", topLeft: "┌", topRight: "┐", bottomLeft: "└", bottomRight: "┘" },
//         double: { top: "═", side: "║", topLeft: "╔", topRight: "╗", bottomLeft: "╚", bottomRight: "╝" },
//         dashed: { top: "-", side: "|", topLeft: "+", topRight: "+", bottomLeft: "+", bottomRight: "+" },
//         dotted: { top: ".", side: ":", topLeft: ":", topRight: ":", bottomLeft: ":", bottomRight: ":" },
//         rounded: { top: "─", side: "│", topLeft: "╭", topRight: "╮", bottomLeft: "╰", bottomRight: "╯" },
//         heavy: { top: "━", side: "┃", topLeft: "┏", topRight: "┓", bottomLeft: "┗", bottomRight: "┛" },
//         doubleRounded: { top: "═", side: "║", topLeft: "╒", topRight: "╕", bottomLeft: "╘", bottomRight: "╛" },
//     };

//     // Destructure options with defaults
//     const {
//         textColor = "", // Text color
//         borderColor = "", // Border color
//         shadow = false, // Shadow option
//         customCorners = {}, // Custom corner characters
//         gradient = false, // Gradient color option
//         paddingTop = padding, // Top padding
//         paddingBottom = padding, // Bottom padding
//         paddingLeft = padding, // Left padding
//         paddingRight = padding, // Right padding
//     } = options;

//     const { top, side, topLeft, topRight, bottomLeft, bottomRight } = {
//         ...borderStyles[style] || borderStyles.single,
//         ...customCorners,
//     };

//     // Apply color functions if provided
//     const applyColor = (str, color) => (color ? `${color}${str}\x1b[0m` : str);

//     // Create borders with or without gradient
//     const createGradientBorder = (borderChar, length) => {
//         let coloredBorder = "";
//         for (let i = 0; i < length; i++) {
//             const gradientColor = gradient ? couleurs().rgb(150 + i * 2, 50 + i * 3, 255 - i * 4) : borderColor;
//             coloredBorder += applyColor(borderChar, gradientColor);
//         }
//         return coloredBorder;
//     };

//     const topBorder = applyColor(topLeft, borderColor) + createGradientBorder(top, maxLength + paddingLeft + paddingRight) + applyColor(topRight, borderColor);
//     const bottomBorder = applyColor(bottomLeft, borderColor) + createGradientBorder(top, maxLength + paddingLeft + paddingRight) + applyColor(bottomRight, borderColor);

//     const paddedLines = lines.map(line =>
//         applyColor(side, borderColor) +
//         " ".repeat(paddingLeft) +
//         applyColor(line.padEnd(maxLength), textColor) +
//         " ".repeat(paddingRight) +
//         applyColor(side, borderColor)
//     );

//     // Build the final box with padding
//     const boxWithPadding = [
//         topBorder,
//         ...Array(paddingTop).fill(applyColor(side + " ".repeat(boxWidth) + side, borderColor)), // Top padding
//         ...paddedLines,
//         ...Array(paddingBottom).fill(applyColor(side + " ".repeat(boxWidth) + side, borderColor)), // Bottom padding
//         bottomBorder,
//     ];

//     // Optionally add shadow
//     if (shadow) {
//         boxWithPadding.push(" ".repeat(boxWidth + 2) + "\u2592"); // Adds a shadow effect with `░`
//     }

//     return boxWithPadding.join("\n");
// };


// const boxText = (text, style = "single", padding = 1) => {
//     // Define border characters based on the style
//     const borderStyles = {
//         single: { top: "─", side: "│", topLeft: "┌", topRight: "┐", bottomLeft: "└", bottomRight: "┘" },
//         double: { top: "═", side: "║", topLeft: "╔", topRight: "╗", bottomLeft: "╚", bottomRight: "╝" },
//         dashed: { top: "-", side: "|", topLeft: "+", topRight: "+", bottomLeft: "+", bottomRight: "+" },
//         dotted: { top: ".", side: ":", topLeft: ":", topRight: ":", bottomLeft: ":", bottomRight: ":" },
//         rounded: { top: "─", side: "│", topLeft: "╭", topRight: "╮", bottomLeft: "╰", bottomRight: "╯" },
//         heavy: { top: "━", side: "┃", topLeft: "┏", topRight: "┓", bottomLeft: "┗", bottomRight: "┛" },
//         wavy: { top: "~", side: "|", topLeft: "~", topRight: "~", bottomLeft: "~", bottomRight: "~" },
//         thickThin: { top: "━", side: "│", topLeft: "┍", topRight: "┑", bottomLeft: "┕", bottomRight: "┙" },

//         // New styles
//         doubleRounded: { top: "═", side: "║", topLeft: "╒", topRight: "╕", bottomLeft: "╘", bottomRight: "╛" },
//         zigzag: { top: "/\\", side: "!", topLeft: "/", topRight: "\\", bottomLeft: "\\", bottomRight: "/" },
//         star: { top: "*", side: "*", topLeft: "*", topRight: "*", bottomLeft: "*", bottomRight: "*" },
//         arrow: { top: ">", side: "|", topLeft: "<", topRight: ">", bottomLeft: "<", bottomRight: ">" },
//         curly: { top: "-", side: "|", topLeft: "{", topRight: "}", bottomLeft: "{", bottomRight: "}" },
//     };

//     const { top, side, topLeft, topRight, bottomLeft, bottomRight } = borderStyles[style] || borderStyles.single;

//     // Calculate padding and box dimensions
//     const paddingStr = " ".repeat(padding);
//     const lines = text.split("\n");
//     const maxLength = Math.max(...lines.map(line => line.length));
//     const boxWidth = maxLength + padding * 2;

//     // Create the top, bottom, and side lines
//     const topBorder = `${topLeft}${top.repeat(boxWidth / (top.length || 1))}${topRight}`;
//     const bottomBorder = `${bottomLeft}${top.repeat(boxWidth / (top.length || 1))}${bottomRight}`;
//     const boxedText = lines.map(line => `${side}${paddingStr}${line.padEnd(maxLength)}${paddingStr}${side}`);

//     // Join all parts into a full box
//     return [topBorder, ...boxedText, bottomBorder].join("\n");
// };




// const boxText = (text, style = "single", padding = 1) => {
//     // Define border characters based on the style
//     const borderStyles = {
//         single: { top: "─", side: "│", topLeft: "┌", topRight: "┐", bottomLeft: "└", bottomRight: "┘" },
//         double: { top: "═", side: "║", topLeft: "╔", topRight: "╗", bottomLeft: "╚", bottomRight: "╝" },
//         dashed: { top: "-", side: "|", topLeft: "+", topRight: "+", bottomLeft: "+", bottomRight: "+" },
//         dotted: { top: ".", side: ":", topLeft: ":", topRight: ":", bottomLeft: ":", bottomRight: ":" },
//         rounded: { top: "─", side: "│", topLeft: "╭", topRight: "╮", bottomLeft: "╰", bottomRight: "╯" },
//         heavy: { top: "━", side: "┃", topLeft: "┏", topRight: "┓", bottomLeft: "┗", bottomRight: "┛" },
//         wavy: { top: "~", side: "|", topLeft: "~", topRight: "~", bottomLeft: "~", bottomRight: "~" },
//         thickThin: { top: "━", side: "│", topLeft: "┍", topRight: "┑", bottomLeft: "┕", bottomRight: "┙" },
//     };

//     const { top, side, topLeft, topRight, bottomLeft, bottomRight } = borderStyles[style] || borderStyles.single;

//     // Calculate padding and box dimensions
//     const paddingStr = " ".repeat(padding);
//     const lines = text.split("\n");
//     const maxLength = Math.max(...lines.map(line => line.length));
//     const boxWidth = maxLength + padding * 2;

//     // Assemble the box
//     const topBorder = `${topLeft}${top.repeat(boxWidth)}${topRight}`;
//     const bottomBorder = `${bottomLeft}${top.repeat(boxWidth)}${bottomRight}`;
//     const boxedText = lines.map(line => `${side}${paddingStr}${line.padEnd(maxLength)}${paddingStr}${side}`);

//     // Join all parts into a full box
//     return [topBorder, ...boxedText, bottomBorder].join("\n");
// };
//    // Add the boxText function
//    const boxText = (text, style = "single", padding = 1) => {
//     const borderStyles = {
//         single: { top: "─", side: "│", topLeft: "┌", topRight: "┐", bottomLeft: "└", bottomRight: "┘" },
//         double: { top: "═", side: "║", topLeft: "╔", topRight: "╗", bottomLeft: "╚", bottomRight: "╝" },
//         dashed: { top: "-", side: "|", topLeft: "+", topRight: "+", bottomLeft: "+", bottomRight: "+" },
//         dotted: { top: ".", side: ":", topLeft: ":", topRight: ":", bottomLeft: ":", bottomRight: ":" }
//     };

//     const { top, side, topLeft, topRight, bottomLeft, bottomRight } = borderStyles[style] || borderStyles.single;

//     const paddingStr = " ".repeat(padding);
//     const lines = text.split("\n");
//     const maxLength = Math.max(...lines.map(line => line.length));
//     const boxWidth = maxLength + padding * 2;

//     const topBorder = `${topLeft}${top.repeat(boxWidth)}${topRight}`;
//     const bottomBorder = `${bottomLeft}${top.repeat(boxWidth)}${bottomRight}`;
//     const boxedText = lines.map(line => `${side}${paddingStr}${line.padEnd(maxLength)}${paddingStr}${side}`);

//     return [topBorder, ...boxedText, bottomBorder].join("\n");
// };
