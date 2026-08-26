
'use strict';
import rawnode from "../../color-functions/index.js";

// moved import for rawnode

/**
 * Creates a stylish, interactive prompt to get user input.
 * @param {string} promptText - The question or label for the prompt.
 * @param {object} [options={}] - Configuration options.
 * @param {string} [options.type='text'] - The input type ('text' or 'password').
 * @param {string} [options.placeholder=''] - Placeholder text to display when input is empty.
 * @param {function} [options.validate] - A function to validate the input. Should return true or an error message string.
 * @returns {Promise<string>} A promise that resolves with the user's final input.
 */
function interactiveInput(promptText = "Enter value:", options = {}) {
    return new Promise((resolve, reject) => {
        const {
            type = 'text',
            placeholder = '',
            validate,
        } = options;

        let value = '';
        let error = null;
        let isAborted = false;

        const render = () => {
            let displayValue = type === 'password' ? '*'.repeat(value.length) : value;
            if (value.length === 0 && placeholder) {
                displayValue = rawnode.dim.gray(placeholder);
            }

            const prompt = rawnode.bold.cyan(`❯ ${promptText} `);
            let errorMsg = error ? rawnode.red(`  (${error})`) : '';

            // Clear the line and redraw
            process.stdout.write(`\r\x1b[K${prompt}${displayValue}${errorMsg}`);
            
            // Reposition the cursor at the end of the input
            const cursorColumn = 4 + promptText.length + value.length;
            process.stdout.write(`\x1b[${cursorColumn}G`);
        };

        const cleanup = () => {
            process.stdin.removeListener('data', onKeyPress);
            process.stdin.setRawMode(false);
            process.stdin.pause();
            process.stdout.write('\x1B[?25h\n'); // Show cursor and move to new line
        };

        const onKeyPress = (key) => {
            if (isAborted) return;
            error = null; // Clear error on new input

            switch (key) {
                case '\u0003': // Ctrl+C
                    isAborted = true;
                    cleanup();
                    reject(new Error('User aborted the prompt.'));
                    return;
                case '\r': // Enter
                    if (validate) {
                        const validationResult = validate(value);
                        if (validationResult !== true) {
                            error = validationResult;
                            render();
                            return; // Don't submit
                        }
                    }
                    isAborted = true;
                    cleanup();
                    resolve(value);
                    return;
                case '\x7f': // Backspace
                case '\b':
                    value = value.slice(0, -1);
                    break;
                default:
                    if (key >= ' ' && key <= '~') {
                        value += key;
                    }
            }
            render();
        };

        process.stdin.setRawMode(true);
        process.stdin.resume();
        process.stdin.setEncoding('utf8');
        process.stdin.on('data', onKeyPress);
        
        process.stdout.write('\x1B[?25h'); // Ensure cursor is visible
        render();
    });
}

export default { interactiveInput };
