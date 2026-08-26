'use strict';
import { groupSheets, ownerParts } from './support.js';
export class ThemeCssChunker { chunk(sheets = []) { return groupSheets(sheets, (sheet) => { const owner = ownerParts(sheet.owner); return owner.kind === 'theme' ? owner.value : sheet.theme || null; }, 'theme'); } }
export default ThemeCssChunker;
