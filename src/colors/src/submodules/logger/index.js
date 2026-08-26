
'use strict';
import rawnode from "../color-functions/index.js";

// moved import for rawnode

// --- Configuration ---
const config = {
    levels: {
        error: { label: ' ERROR ', style: rawnode.bgRed.white.bold },
        warn: { label: ' WARN  ', style: rawnode.bgYellow.black.bold },
        info: { label: ' INFO  ', style: rawnode.bgBlue.white.bold },
        success: { label: 'SUCCESS', style: rawnode.bgGreen.white.bold },
        debug: { label: ' DEBUG ', style: rawnode.bgMagenta.white.bold },
        log: { label: '  LOG  ', style: rawnode.bgWhite.black.bold },
    },
    timestamp: {
        enabled: true,
        style: rawnode.gray,
    },
    prettyObjects: true,
};

// --- Helper for Pretty-Printing Objects ---

function syntaxHighlight(obj) {
    if (!config.prettyObjects || typeof obj !== 'object' || obj === null) {
        return obj;
    }
    
    const jsonString = JSON.stringify(obj, null, 2);
    
    return jsonString.replace(/("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g, (match) => {
        let style = rawnode.cyan; // Default for strings
        if (/^"/.test(match)) {
            if (/:$/.test(match)) {
                style = rawnode.white.bold; // Key
            } else {
                style = rawnode.lightGreen; // String value
            }
        } else if (/true|false/.test(match)) {
            style = rawnode.orange; // Boolean
        } else if (/null/.test(match)) {
            style = rawnode.magenta; // Null
        } else { // Number
            style = rawnode.lightBlue;
        }
        return style(match);
    });
}

// --- Logger Class ---

class Logger {
    constructor() {
        // Dynamically create methods like logger.info(), logger.error(), etc.
        for (const level in config.levels) {
            this[level] = (...args) => this._log(level, ...args);
        }
    }

    _log(level, ...args) {
        const { label, style } = config.levels[level];
        
        let timestamp = '';
        if (config.timestamp.enabled) {
            const now = new Date();
            timestamp = config.timestamp.style(`[${now.toLocaleTimeString()}] `);
        }
        
        const styledLabel = style(label);
        
        const formattedArgs = args.map(arg => 
            typeof arg === 'object' ? '\n' + syntaxHighlight(arg) : arg
        ).join(' ');

        console.log(`${timestamp}${styledLabel} ${formattedArgs}`);
    }

    /**
     * Creates a styled divider line in the console.
     * @param {string} [text] - Optional text to embed in the divider.
     * @param {object} [options={}] - Styling options.
     */
    divider(text = '', options = {}) {
        const { style = rawnode.dim.gray, length = 50 } = options;
        
        if (text) {
            const padding = Math.max(2, length - text.length - 2);
            const left = Math.floor(padding / 2);
            const right = Math.ceil(padding / 2);
            console.log(style('─'.repeat(left) + ` ${text} ` + '─'.repeat(right)));
        } else {
            console.log(style('─'.repeat(length)));
        }
    }

    /**
     * Allows reconfiguring the logger at runtime.
     * @param {object} newConfig - New configuration options to merge.
     */
    configure(newConfig) {
        Object.assign(config, newConfig);
    }
}

const logger = new Logger();
export default logger;
