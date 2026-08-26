
export const stockWave = (symbol = "AAPL", interval = 2000, amplitude = 2, frequency = 0.2) => {
    let step = 0;

    const getStockPrice = async () => {
        return new Promise((resolve, reject) => {
            https
                .get(`https://finnhub.io/api/v1/quote?symbol=${symbol}&token=cu8d491r01qhqu5cnrm0cu8d491r01qhqu5cnrmg`, (res) => {
                    let data = "";
                    res.on("data", (chunk) => {
                        data += chunk;
                    });
                    res.on("end", () => {
                        try {
                            const stockData = JSON.parse(data);
                            resolve(stockData.c); // Current price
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
            const price = await getStockPrice();
            const waveText = `${symbol}: $${price.toFixed(2)}`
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
            console.error("Error fetching stock price:", error.message);
            clearInterval(intervalId);
        }
    }, interval);

    return () => clearInterval(intervalId); // Return a function to stop the wave
};
