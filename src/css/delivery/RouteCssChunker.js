'use strict';
import { groupSheets, ownerParts } from './support.js';
export class RouteCssChunker { chunk(sheets = []) { return groupSheets(sheets, (sheet) => { const owner = ownerParts(sheet.owner); return owner.kind === 'route' || owner.kind === 'view' ? owner.value : sheet.route || null; }, 'route'); } }
export default RouteCssChunker;
