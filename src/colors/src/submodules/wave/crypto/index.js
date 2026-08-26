
export const cryptoWave = (crypto = "bitcoin", currency = "usd", interval = 5000, amplitude = 2, frequency = 0.2) => {
    let step = 0;

    const getCryptoPrice = async () => {
        return new Promise((resolve, reject) => {
            https
                .get(`https://api.coingecko.com/api/v3/simple/price?ids=${crypto}&vs_currencies=${currency}`, (res) => {
                    let data = "";
                    res.on("data", (chunk) => {
                        data += chunk;
                    });
                    res.on("end", () => {
                        try {
                            const priceData = JSON.parse(data);
                            const price = priceData[crypto][currency];
                            resolve(price);
                        } catch (error) {
                            reject(error);
                        }
                    });
                })
                .on("error", (err) => reject(err));
        });
    };

    const intervalId = setInterval(async () => {
        try {
            const price = await getCryptoPrice();
            const waveText = `Crypto: ${crypto.toUpperCase()} - $${price}`
                .split("")
                .map((char, i) => {
                    const offset = Math.round(amplitude * Math.sin(frequency * (i + step)));
                    return `\x1b[${offset > 0 ? `${offset}A` : `${-offset}B`}${char}\x1b[0m`;
                })
                .join("");

            console.clear();
            process.stdout.write(`\r${waveText}\x1b[0m`);
            step++;
        } catch (error) {
            console.error("Error fetching cryptocurrency price:", error.message);
            clearInterval(intervalId);
        }
    }, interval);

    return () => clearInterval(intervalId); // Stop the animation
};
