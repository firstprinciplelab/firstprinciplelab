
'use strict';
import rawnode from "../../color-functions/index.js";

// moved import for rawnode

class AdvancedMenu {
    constructor(config) {
        this.config = config;
        this.menuStack = []; // To handle submenus
        this.results = {};   // To store the state of toggles
        this.isRunning = false;
    }

    _initialize() {
        // Pre-populate results with initial toggle values
        const populateToggles = (items) => {
            if (!items) return;
            items.forEach(item => {
                if (item.type === 'toggle') {
                    this.results[item.id] = item.initialValue || false;
                }
                if (item.type === 'submenu' && item.submenu.items) {
                    populateToggles(item.submenu.items);
                }
            });
        };
        populateToggles(this.config.items);
        this.menuStack.push({ config: this.config, selectedIndex: 0 });
    }
    
    _cleanup() {
        process.stdin.removeAllListeners('data');
        process.stdin.setRawMode(false);
        process.stdin.pause();
        process.stdout.write('\x1B[?25h'); // Show cursor
        console.clear();
    }

    _render() {
        const { config, selectedIndex } = this.menuStack[this.menuStack.length - 1];
        const items = config.items || [];
        const selectedItem = items[selectedIndex];
        
        let buffer = '\x1B[?25l\x1B[2J\x1B[0;0H'; // Hide cursor and clear screen

        // Render Title and Breadcrumbs
        const breadcrumbs = this.menuStack.map(m => m.config.title).join(' > ');
        buffer += rawnode.bold.yellow(breadcrumbs) + '\n';
        buffer += rawnode.gray('─'.repeat(breadcrumbs.length)) + '\n\n';

        // Render Menu Items
        items.forEach((item, index) => {
            const isSelected = index === selectedIndex;
            const prefix = isSelected ? rawnode.cyan('❯ ') : '  ';
            let line = '';

            switch (item.type) {
                case 'toggle':
                    const state = this.results[item.id] ? rawnode.green('[x]') : '[ ]';
                    line = `${state} ${item.label}`;
                    break;
                case 'submenu':
                    line = `${item.label} ${rawnode.dim.cyan('►')}`;
                    break;
                case 'separator':
                    line = rawnode.dim.gray('─'.repeat(40));
                    break;
                case 'disabled':
                    line = rawnode.dim.gray(item.label);
                    break;
                default: // 'item'
                    line = item.label;
            }

            if (isSelected) {
                buffer += prefix + rawnode.cyan.inverse(line) + '\n';
            } else if (item.type !== 'separator') {
                buffer += prefix + line + '\n';
            } else {
                 buffer += '  ' + line + '\n';
            }
        });

        // Render Description Panel
        if (selectedItem && selectedItem.description) {
            buffer += '\n' + rawnode.gray('─'.repeat(40));
            buffer += '\n' + rawnode.italic(selectedItem.description);
        }

        process.stdout.write(buffer);
    }
    
    _getNextSelectable(startIndex, direction) {
        const { items } = this.menuStack[this.menuStack.length - 1].config;
        let newIndex = (startIndex + direction + items.length) % items.length;
        while (items[newIndex].type === 'separator' || items[newIndex].type === 'disabled') {
            newIndex = (newIndex + direction + items.length) % items.length;
        }
        return newIndex;
    }

    _handleKeyPress(key) {
        if (!this.isRunning) return;
        let { config, selectedIndex } = this.menuStack[this.menuStack.length - 1];

        if (key === '\u0003' || key === 'q') { // Ctrl+C or 'q'
            this.stop(true); // Abort
            return;
        }
        if (key === '\x1b[A') { // Up
            this.menuStack[this.menuStack.length - 1].selectedIndex = this._getNextSelectable(selectedIndex, -1);
        }
        if (key === '\x1b[B') { // Down
            this.menuStack[this.menuStack.length - 1].selectedIndex = this._getNextSelectable(selectedIndex, 1);
        }
        if (key === '\x1b[D' || key === '\x1b') { // Left or Escape to go back
            if (this.menuStack.length > 1) {
                this.menuStack.pop();
            }
        }
        if (key === '\r' || key === '\x1b[C') { // Enter or Right
            const item = config.items[selectedIndex];
            switch (item.type) {
                case 'item':
                    this.stop(false, { finalAction: item.id, results: this.results });
                    return;
                case 'toggle':
                    this.results[item.id] = !this.results[item.id];
                    break;
                case 'submenu':
                    this.menuStack.push({ config: item.submenu, selectedIndex: 0 });
                    break;
            }
        }
        this._render();
    }
    
    start() {
        return new Promise((resolve, reject) => {
            this.resolve = resolve;
            this.reject = reject;
            this.isRunning = true;
            
            this._initialize();
            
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
            this.reject(new Error('User aborted the menu.'));
        } else {
            this.resolve(resolutionValue);
        }
    }
}

const advancedMenu = (config) => new AdvancedMenu(config).start();
export default { advancedMenu };
