
'use strict';
import rawnode from "../color-functions/index.js";

// moved import for rawnode

class Form {
    constructor(fields = []) {
        this.fields = fields.map(f => ({ ...f, value: f.initialValue || '', error: null }));
        this.activeIndex = 0;
        this.isRunning = false;
        this.resolve = null;
        this.reject = null;
    }

    _cleanup() {
        process.stdin.removeAllListeners('data');
        process.stdin.setRawMode(false);
        process.stdin.pause();
        process.stdout.write('\x1B[?25h'); // Show cursor
        console.clear();
    }

    _render() {
        let buffer = '\x1B[2J\x1B[0;0H'; // Clear screen and move to home

        this.fields.forEach((field, index) => {
            const isActive = index === this.activeIndex;
            const prefix = isActive ? rawnode.cyan('❯ ') : '  ';
            const label = rawnode.bold(field.label.padEnd(15));
            let valueDisplay;

            if (field.type === 'password') {
                valueDisplay = '*'.repeat(field.value.length);
            } else { // 'text'
                valueDisplay = field.value;
            }
            
            const styledValue = isActive ? rawnode.inverse(valueDisplay) : rawnode.dim(valueDisplay);
            buffer += `${prefix}${label} [ ${styledValue} ]`;

            if (field.error) {
                buffer += rawnode.red(`  <-- ${field.error}`);
            }
            buffer += '\n';
        });
        
        buffer += rawnode.gray('\n(Tab/Shift+Tab to navigate, Enter to submit, Ctrl+C to exit)');
        process.stdout.write(buffer);

        // Position the cursor inside the active field
        const activeField = this.fields[this.activeIndex];
        const cursorLine = this.activeIndex + 1;
        const cursorCol = 4 + 15 + 3 + activeField.value.length;
        process.stdout.write(`\x1B[${cursorLine};${cursorCol}H\x1B[?25h`); // Move and show cursor
    }

    _getNextField(direction) {
        let newIndex = this.activeIndex;
        do {
            newIndex = (newIndex + direction + this.fields.length) % this.fields.length;
        } while (this.fields[newIndex].type === 'submit');
        return newIndex;
    }
    
    _validateAll() {
        let isValid = true;
        this.fields.forEach(field => {
            if (field.validate) {
                const validationResult = field.validate(field.value);
                if (validationResult !== true) {
                    field.error = validationResult;
                    isValid = false;
                } else {
                    field.error = null;
                }
            }
        });
        return isValid;
    }

    _handleKeyPress(key) {
        if (!this.isRunning) return;
        const activeField = this.fields[this.activeIndex];

        switch (key) {
            case '\u0003': // Ctrl+C
                this.stop(true);
                break;
            case '\r': // Enter
                if (this._validateAll()) {
                    const results = this.fields.reduce((acc, field) => {
                        if (field.id) acc[field.id] = field.value;
                        return acc;
                    }, {});
                    this.stop(false, results);
                }
                break;
            case '\t': // Tab
                this.activeIndex = this._getNextField(1);
                break;
            case '\x1b[Z': // Shift+Tab
                this.activeIndex = this._getNextField(-1);
                break;
            case '\x7f': // Backspace
            case '\b':
                activeField.value = activeField.value.slice(0, -1);
                break;
            default:
                // Handle normal character input
                if (key >= ' ' && key <= '~') {
                    activeField.value += key;
                }
        }
        this._render();
    }

    start() {
        return new Promise((resolve, reject) => {
            this.resolve = resolve;
            this.reject = reject;
            this.isRunning = true;
            
            process.stdin.setRawMode(true);
            process.stdin.resume();
            process.stdin.setEncoding('utf8');
            process.stdin.on('data', (key) => this._handleKeyPress(key));
            
            this._render();
        });
    }

    stop(isAbort = false, resolutionValue = null) {
        if (!this.isRunning) return;
        this.isRunning = false;
        this._cleanup();
        if (isAbort) {
            this.reject(new Error('User aborted the form.'));
        } else {
            this.resolve(resolutionValue);
        }
    }
}

const createForm = (fields) => new Form(fields).start();
export default { createForm };
