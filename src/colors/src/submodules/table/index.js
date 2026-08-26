
'use strict';
import rawnode from "../color-functions/index.js";

// moved import for rawnode

// Define border styles for the table
const borderStyles = {
    single: { t: '─', b: '─', l: '│', r: '│', tl: '┌', tr: '┐', bl: '└', br: '┘', j: '┼', tj: '┬', bj: '┴', lj: '├', rj: '┤' },
    double: { t: '═', b: '═', l: '║', r: '║', tl: '╔', tr: '╗', bl: '╚', br: '╝', j: '╬', tj: '╦', bj: '╩', lj: '╠', rj: '╣' },
    rounded: { t: '─', b: '─', l: '│', r: '│', tl: '╭', tr: '╮', bl: '╰', br: '╯', j: '┼', tj: '┬', bj: '┴', lj: '├', rj: '┤' },
    none: { t: ' ', b: ' ', l: ' ', r: ' ', tl: ' ', tr: ' ', bl: ' ', br: ' ', j: ' ', tj: ' ', bj: ' ', lj: ' ', rj: ' ' },
};

/**
 * Creates a beautifully formatted, styleable table from an array of objects.
 * @param {object[]} data - An array of objects to display in the table.
 * @param {object} [options={}] - Configuration and styling options.
 * @param {object} [options.headers] - An object mapping data keys to header labels (e.g., { userId: 'User ID' }).
 * @param {string} [options.borderStyle='single'] - The style of the table border ('single', 'double', 'rounded', 'none').
 * @param {string|object} [options.borderColor='gray'] - The color of the table border.
 * @param {string|object} [options.headerColor='yellow'] - The color of the header text.
 * @param {number} [options.cellPadding=1] - The space within each cell.
 * @param {object} [options.align] - An object mapping data keys to alignment ('left', 'center', 'right').
 * @returns {string} The complete table as a multi-line string.
 */
function table(data = [], options = {}) {
    if (!data.length) return '';

    const {
        headers,
        borderStyle = 'single',
        borderColor = 'gray',
        headerColor = 'yellow',
        cellPadding = 1,
        align = {},
    } = options;
    
    const border = borderStyles[borderStyle] || borderStyles.single;
    const keys = headers ? Object.keys(headers) : Object.keys(data[0]);
    const headerLabels = headers ? Object.values(headers) : keys;
    const padding = ' '.repeat(cellPadding);

    // Calculate maximum width for each column
    const colWidths = {};
    keys.forEach((key, i) => {
        const headerWidth = headerLabels[i].length;
        const dataWidth = Math.max(...data.map(row => String(row[key] || '').length));
        colWidths[key] = Math.max(headerWidth, dataWidth);
    });

    const alignText = (text, width, alignment) => {
        const diff = width - text.length;
        switch (alignment) {
            case 'right': return ' '.repeat(diff) + text;
            case 'center': return ' '.repeat(Math.floor(diff / 2)) + text + ' '.repeat(Math.ceil(diff / 2));
            default: return text.padEnd(width, ' ');
        }
    };
    
    const createRow = (items, isHeader = false) => {
        let content = '';
        keys.forEach(key => {
            const width = colWidths[key];
            const text = String(items[key] || (isHeader ? (headers ? headers[key] : key) : ''));
            const aligned = alignText(text, width, align[key]);
            const styled = isHeader ? rawnode.bold[headerColor](aligned) : aligned;
            content += `${padding}${styled}${padding}${border.l}`;
        });
        return `${border.l}${content.slice(0, -1)}${border.r}`;
    };

    const createSeparator = (pos) => {
        let line = '';
        keys.forEach(key => {
            line += border.t.repeat(colWidths[key] + cellPadding * 2) + pos.j;
        });
        return `${pos.l}${line.slice(0, -1)}${pos.r}`;
    };

    let output = [];
    // Top border
    output.push(rawnode[borderColor](createSeparator({ l: border.tl, r: border.tr, j: border.tj })));
    // Header
    output.push(rawnode[borderColor](createRow(headers ? {} : data[0], true)));
    // Header/data separator
    output.push(rawnode[borderColor](createSeparator({ l: border.lj, r: border.rj, j: border.j })));
    // Data rows
    data.forEach(row => {
        output.push(rawnode[borderColor](createRow(row, false)));
    });
    // Bottom border
    output.push(rawnode[borderColor](createSeparator({ l: border.bl, r: border.br, j: border.bj })));

    return output.join('\n');
}

export default { table };
