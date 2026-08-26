module.exports =  ({
    total = 100,
    current = 0,
    length = 30,
    completeChar = "█",
    incompleteChar = "-",
    color = { R: 0, G: 255, B: 0 },  // Default green for progress
    bgColor = { R: 100, G: 100, B: 100 }, // Gray for background
    endColor = { R: 0, G: 128, B: 255 }, // Blue for gradient end
    displayPercentage = true,
    gradient = false,
    patternInterval = 0, // Set a pattern interval, e.g., 2
    animation = false,
} = {}) => {
    const applyColor = (text, { R, G, B }) => `\x1b[38;2;${R};${G};${B}m${text}\x1b[0m`;

    const getGradientColor = (progressIndex) => {
        const factor = progressIndex / length;
        const r = Math.round(color.R * (1 - factor) + endColor.R * factor);
        const g = Math.round(color.G * (1 - factor) + endColor.G * factor);
        const b = Math.round(color.B * (1 - factor) + endColor.B * factor);
        return { R: r, G: g, B: b };
    };

    const calculateProgress = () => {
        const percentage = (current / total) * 100;
        const progressLength = Math.round((current / total) * length);
        const remainingLength = length - progressLength;

        // Construct progress and remaining parts
        let progress = "";
        for (let i = 0; i < progressLength; i++) {
            const char = patternInterval && i % patternInterval === 0 ? completeChar : incompleteChar;
            const charColor = gradient ? getGradientColor(i) : color;
            progress += applyColor(char, charColor);
        }

        const remaining = applyColor(incompleteChar.repeat(remainingLength), bgColor);
        let bar = `${progress}${remaining}`;

        // Add percentage display
        if (displayPercentage) {
            bar += ` ${Math.round(percentage)}%`;
        }

        return bar;
    };

    const animate = () => {
        const frames = ["|", "/", "-", "\\"];
        let index = 0;
        const interval = setInterval(() => {
            process.stdout.write(`\r${frames[index++ % frames.length]} ${calculateProgress()}`);
            current = (current + 1) % total;
        }, 100);
        return () => clearInterval(interval);
    };

    return {
        update(newCurrent) {
            current = newCurrent <= total ? newCurrent : total;
            console.clear();
            console.log(calculateProgress());
        },
        startAnimation() {
            if (animation) return animate();
        },
        stopAnimation(stopFunc) {
            if (animation && stopFunc) stopFunc();
        },
    };
};