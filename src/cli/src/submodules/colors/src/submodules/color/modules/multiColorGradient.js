module.exports = (colors = [], text = "") => {
    // console.log("Running multi-color gradient"); // Check function execution
    if (!text.length || colors.length < 2) return text;

    const numSegments = colors.length - 1;
    const segmentLength = Math.floor(text.length / numSegments);
    const gradientText = Array.from(text).map((char, i) => {
        const segmentIndex = Math.min(Math.floor(i / segmentLength), numSegments - 1); // Ensure within bounds
        const startColor = colors[segmentIndex];
        const endColor = colors[segmentIndex + 1] || startColor; // Fallback to startColor if endColor is undefined

        // Calculate the position within the current segment
        const segmentPos = (i % segmentLength) / segmentLength;
        const r = Math.round(startColor.R * (1 - segmentPos) + endColor.R * segmentPos);
        const g = Math.round(startColor.G * (1 - segmentPos) + endColor.G * segmentPos);
        const b = Math.round(startColor.B * (1 - segmentPos) + endColor.B * segmentPos);

        return `\x1b[38;2;${r};${g};${b}m${char}\x1b[0m`;
    });

    // console.log("Gradient Text Array (Multi-Color):", gradientText); // Debug output
    return gradientText.join("");
};