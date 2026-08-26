const http = require("http");

let requestCount = 0;

const server = http.createServer((req, res) => {
    requestCount++;
    res.end("Hello World");
});

server.listen(3000, () => {
    console.log("Server is running on http://localhost:3000");
});

module.exports = { requestCount };
