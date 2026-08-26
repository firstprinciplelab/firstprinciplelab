const fs = require("fs");
const path = require("path");

const colors = require("../colors");

// --- Helpers -------------------------------------------------

exports.die = (msg)  => {
    console.error(colors.BRed("Error:"), msg);
    process.exit(1);
}

exports.ensureDir = (dir) =>  {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

exports.toPascal = (name) =>  {
    return name.replace(/(?:^|[-_\/])([a-z])/g, (_, c) => c.toUpperCase()).replace(/[-_\/]/g, "") + "Controller";
}

exports.toComponentName = (name) =>  {
    return name.replace(/(?:^|[-_\/])([a-z])/g, (_, c) => c.toUpperCase()).replace(/[-_\/]/g, "");
}

exports.colors = colors;