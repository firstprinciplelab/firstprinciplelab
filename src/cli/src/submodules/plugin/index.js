// plugin entry point

const tempale = require("../template");
const {colors, ensureDir} = require('../utils')
const fs = require("fs");
const path = require("path");
module.exports = () => {
    {
        // Convert raw Name (may contain hyphens/underscores) into PascalCase
        const pluginBase = Name.split(/[-_/]+/) // split on '-', '_', or '/'
            .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
            .join("");
        const className = `${pluginBase}Plugin`;

        // Ensure plugins/<name> directory exists
        const pluginDir = path.join(process.cwd(), "plugins", Name.toLowerCase());
        ensureDir(pluginDir);

        // Write out index.js
        const file = path.join(pluginDir, "index.js");
        const content = tempale(className);

        fs.writeFileSync(file, content);
        console.log(colors.green(`Created plugin: ${file}`)); //`Created plugin: ${file}`);
    }
}