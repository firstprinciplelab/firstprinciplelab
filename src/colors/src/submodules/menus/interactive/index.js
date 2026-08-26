
'use strict';
import rawnode from "../../color-functions/index.js";

// moved import for rawnode

/**
 * Renders a flicker-free, interactive menu and returns the user's selection.
 * @param {string[]} menuItems - An array of strings for the menu options.
 * @param {object} [options={}] - Configuration options for the menu.
 * @param {string} [options.title] - An optional title to display above the menu.
 * @param {string|object} [options.selectedColor='cyan'] - The color for the selected item.
 * @param {string} [options.indicator='❯'] - The character to indicate the selected item.
 * @returns {Promise<{selectedIndex: number, selectedItem: string}>} A promise that resolves with the user's choice.
 */
function interactiveMenu(menuItems = [], options = {}) {
    return new Promise((resolve, reject) => {
        const {
            title,
            selectedColor = 'cyan',
            indicator = '❯',
        } = options;

        let selectedIndex = 0;
        let isRunning = true;

        const renderMenu = () => {
            let buffer = '';
            // Hide cursor and clear screen
            buffer += '\x1B[?25l\x1B[2J\x1B[0;0H'; 

            if (title) {
                buffer += rawnode.bold.yellow(title) + '\n\n';
            }

            menuItems.forEach((item, index) => {
                const prefix = index === selectedIndex ? rawnode[selectedColor](indicator + ' ') : '  ';
                const styledItem = index === selectedIndex ? rawnode[selectedColor].inverse(item) : item;
                buffer += prefix + styledItem + '\n';
            });
            
            buffer += rawnode.gray('\n(Use arrow keys to navigate, Enter to select)');
            process.stdout.write(buffer);
        };

        const cleanup = () => {
            process.stdin.removeListener('data', onKeyPress);
            process.stdin.setRawMode(false);
            process.stdin.pause();
            process.stdout.write('\x1B[?25h'); // Show cursor
        };

        const onKeyPress = (key) => {
            if (!isRunning) return;

            if (key === '\u0003') { // Ctrl+C
                isRunning = false;
                cleanup();
                reject(new Error('User aborted the menu.'));
                return;
            }
            if (key === '\x1b[A') { // Up arrow
                selectedIndex = (selectedIndex - 1 + menuItems.length) % menuItems.length;
            }
            if (key === '\x1b[B') { // Down arrow
                selectedIndex = (selectedIndex + 1) % menuItems.length;
            }
            if (key === '\r') { // Enter key
                isRunning = false;
                cleanup();
                console.clear();
                resolve({ selectedIndex, selectedItem: menuItems[selectedIndex] });
                return;
            }
            renderMenu();
        };

        process.stdin.setRawMode(true);
        process.stdin.resume();
        process.stdin.setEncoding('utf8');
        process.stdin.on('data', onKeyPress);

        renderMenu();
    });
}

export default { interactiveMenu };
