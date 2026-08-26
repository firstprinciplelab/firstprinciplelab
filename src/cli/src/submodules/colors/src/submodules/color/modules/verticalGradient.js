module.exports = (startColor, endColor, textLines = []) => {
    // console.log("Running vertical gradient"); // Check function execution
    if (!textLines.length) return "";

    const { length } = textLines;
    const gradientLines = textLines.map((line, i) => {
        const ratio = i / (length - 1);
        const r = Math.round(startColor.R * (1 - ratio) + endColor.R * ratio);
        const g = Math.round(startColor.G * (1 - ratio) + endColor.G * ratio);
        const b = Math.round(startColor.B * (1 - ratio) + endColor.B * ratio);
        return `\x1b[38;2;${r};${g};${b}m${line}\x1b[0m`;
    });

    // console.log("Gradient Lines Array (Vertical):", gradientLines); // Debug output
    return gradientLines.join("\n");
};