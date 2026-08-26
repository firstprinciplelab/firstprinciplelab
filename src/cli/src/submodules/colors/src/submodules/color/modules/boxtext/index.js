module.exports = (text, style = "single", padding = 1, options = {}) => {
    const borderStyles = {
        single: { top: "─", side: "│", topLeft: "┌", topRight: "┐", bottomLeft: "└", bottomRight: "┘" },
        double: { top: "═", side: "║", topLeft: "╔", topRight: "╗", bottomLeft: "╚", bottomRight: "╝" },
        dashed: { top: "-", side: "|", topLeft: "+", topRight: "+", bottomLeft: "+", bottomRight: "+" },
        dotted: { top: ".", side: ":", topLeft: ":", topRight: ":", bottomLeft: ":", bottomRight: ":" },
        rounded: { top: "─", side: "│", topLeft: "╭", topRight: "╮", bottomLeft: "╰", bottomRight: "╯" },
        heavy: { top: "━", side: "┃", topLeft: "┏", topRight: "┓", bottomLeft: "┗", bottomRight: "┛" },
        doubleRounded: { top: "═", side: "║", topLeft: "╒", topRight: "╕", bottomLeft: "╘", bottomRight: "╛" },
    };

    const {
        textColor = "", 
        borderColor = "", 
        shadow = false,
        customCorners = {}, 
        gradient = false,
        paddingTop = padding,
        paddingBottom = padding,
        paddingLeft = padding,
        paddingRight = padding,
    } = options;

    const { top, side, topLeft, topRight, bottomLeft, bottomRight } = {
        ...borderStyles[style] || borderStyles.single,
        ...customCorners,
    };

    const applyColor = (str, color) => (color ? `${color}${str}\x1b[0m` : str);

    const lines = text.split("\n");
    const maxLength = Math.max(...lines.map(line => line.length));
    const boxWidth = maxLength + paddingLeft + paddingRight;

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

    const paddedLines = lines.map(line =>
        applyColor(side, borderColor) +
        " ".repeat(paddingLeft) +
        applyColor(line.padEnd(maxLength), textColor) +
        " ".repeat(paddingRight) +
        applyColor(side, borderColor)
    );

    const boxWithPadding = [
        topBorder,
        ...Array(paddingTop).fill(applyColor(side + " ".repeat(boxWidth) + side, borderColor)),
        ...paddedLines,
        ...Array(paddingBottom).fill(applyColor(side + " ".repeat(boxWidth) + side, borderColor)),
        bottomBorder,
    ];

    if (shadow) {
        boxWithPadding.push(" ".repeat(boxWidth + 2) + "\u2592");
    }

    return boxWithPadding.join("\n");
};

