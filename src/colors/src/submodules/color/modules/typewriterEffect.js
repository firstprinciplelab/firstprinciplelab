
export default (text, interval = 100) => {
    let index = 0;

    const typingInterval = setInterval(() => {
        if (index < text.length) {
            process.stdout.write(text[index]);
            index++;
        } else {
            clearInterval(typingInterval);
            process.stdout.write("\n");
        }
    }, interval);
};
