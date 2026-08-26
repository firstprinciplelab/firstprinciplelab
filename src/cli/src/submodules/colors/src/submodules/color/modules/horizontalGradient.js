module.exports = (startColor, endColor, text = "") => {
    // console.log("Running horizontal gradient"); // Check function execution
    if (!text.length) return text;

    const { length } = text;
    const gradientText = Array.from(text).map((char, i) => {
        const ratio = i / (length - 1);
        const r = Math.round(startColor.R * (1 - ratio) + endColor.R * ratio);
        const g = Math.round(startColor.G * (1 - ratio) + endColor.G * ratio);
        const b = Math.round(startColor.B * (1 - ratio) + endColor.B * ratio);
        return `\x1b[38;2;${r};${g};${b}m${char}\x1b[0m`;
    });

    // console.log("Gradient Text Array (Horizontal):", gradientText); // Debug output
    return gradientText.join("");
};