module.exports = (text, style = "single", padding = 1, options = {}) => {
    const borderStyles = {
        single: { top: "─", side: "│", topLeft: "┌", topRight: "┐", bottomLeft: "└", bottomRight: "┘" },
        double: { top: "═", side: "║", topLeft: "╔", topRight: "╗", bottomLeft: "╚", bottomRight: "╝" },
        dashed: { top: "-", side: "|", topLeft: "+", topRight: "+", bottomLeft: "+", bottomRight: "+" },
        rounded: { top: "─", side: "│", topLeft: "╭", topRight: "╮", bottomLeft: "╰", bottomRight: "╯" },
    };

    const { textColor = couleurs().white, borderColor = couleurs().cyan, gradient = false, paddingLeft = padding, paddingRight = padding, paddingTop = padding, paddingBottom = padding } = options;

    const { top, side, topLeft, topRight, bottomLeft, bottomRight } = borderStyles[style] || borderStyles.single;

    const lines = text.split("\n");
    const maxLength = Math.max(...lines.map((line) => line.length));
    const boxWidth = maxLength + paddingLeft + paddingRight;

    const createGradientBorder = (borderChar, length) => {
        let coloredBorder = "";
        for (let i = 0; i < length; i++) {
            const gradientColor = gradient ? couleurs().rgb(150 + i * 2, 50 + i * 3, 255 - i * 4) : borderColor;
            coloredBorder += gradientColor(borderChar);
        }
        return coloredBorder;
    };

    const topBorder = borderColor(topLeft) + createGradientBorder(top, boxWidth) + borderColor(topRight);
    const bottomBorder = borderColor(bottomLeft) + createGradientBorder(top, boxWidth) + borderColor(bottomRight);

    const paddedLines = lines.map((line) => `${borderColor(side)}${" ".repeat(paddingLeft)}${textColor(line.padEnd(maxLength))}${" ".repeat(paddingRight)}${borderColor(side)}`);

    const box = [
        topBorder,
        ...Array(paddingTop).fill(borderColor(side) + " ".repeat(boxWidth) + borderColor(side)),
        ...paddedLines,
        ...Array(paddingBottom).fill(borderColor(side) + " ".repeat(boxWidth) + borderColor(side)),
        bottomBorder,
    ];

    return box.join("\n");
}

