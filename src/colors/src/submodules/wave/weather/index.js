
export const weatherWave = (city = "New York", apiKey = "YOUR_API_KEY", interval = 2000, amplitude = 2, frequency = 0.2) => {
    let step = 0;

    const getWeatherData = async () => {
        return new Promise((resolve, reject) => {
            https
                .get(`https://api.openweathermap.org/data/2.5/weather?q=${city}&units=metric&appid=${apiKey}`, (res) => {
                    let data = "";
                    res.on("data", (chunk) => {
                        data += chunk;
                    });
                    res.on("end", () => {
                        try {
                            const weatherData = JSON.parse(data);
                            const temp = weatherData.main.temp;
                            const condition = weatherData.weather[0].description;
                            resolve({ temp, condition });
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
            const { temp, condition } = await getWeatherData();
            const waveText = `Weather in ${city}: ${temp}°C, ${condition}`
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
            console.error("Error fetching weather data:", error.message);
            clearInterval(intervalId);
        }
    }, interval);

    return () => clearInterval(intervalId); // Stop the animation
};
