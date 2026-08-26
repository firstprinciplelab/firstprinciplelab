import { createServer } from "./index.js";
import http from "node:http";

const app = createServer({ logging: false });

// Test Target: app.all
app.all("/universal", (req, res) => {
    res.json({ method: req.method, worked: true });
});

app.all("/*", (req, res) => {
	// Response
	res.json({ message: "ALL"});
});

// Control Target: app.get
app.get("/specific", (req, res) => {
    res.json({ method: req.method, specific: true });
});

await app.listen(3000);
// console.log("🌟 Server listening on 3000");

// // Tester Function
// const check = (method, path) => {
//     return new Promise((resolve) => {
//         const req = http.request({
//             port: 3000,
//             path: path,
//             method: method
//         }, (res) => {
//             let data = '';
//             res.on('data', c => data += c);
//             res.on('end', () => {
//                 const ok = res.statusCode === 200;
//                 console.log(`[${method.padEnd(6)}] ${path.padEnd(11)} : ${ok ? '✅ OK' : '❌ ' + res.statusCode}  -> ${data}`);
//                 resolve(ok);
//             });
//         });
//         req.on('error', e => { console.log('❌ Error', e); resolve(false); });
//         req.end();
//     });
// };

// console.log("\n--- TESTING app.all('/universal') ---");
// await check("GET", "/universal");
// await check("POST", "/universal");
// await check("PUT", "/universal");
// await check("DELETE", "/universal");
// await check("PATCH", "/universal");

// console.log("\n--- TESTING app.get('/specific') ---");
// await check("GET", "/specific");
// await check("POST", "/specific"); // Should fail (404 or 405)

// console.log("\n--- DONE ---");
// process.exit(0);
