
import tmp_couleurs from "../index.js";

const couleurs = tmp_couleurs(); // assuming you've set up `couleurs` with gradient support


export default (text,  color1 = "red", color2 = "white", interval = 500, stopBlinking = false) => {
    let currentColor = true;
    const colorFunc1 = couleurs[color1] || couleurs.red;
    const colorFunc2 = couleurs[color2] || couleurs.white;

    const blinkInterval = setInterval(() => {
        process.stdout.write(`\r${currentColor ? colorFunc1(text) : colorFunc2(text)}`);
        currentColor = !currentColor;
    }, interval);

    if(stopBlinking && stopBlinking === true) return;

    //Stop blinking after a specified duration
    setTimeout(() => clearInterval(blinkInterval), interval * 10);
};
