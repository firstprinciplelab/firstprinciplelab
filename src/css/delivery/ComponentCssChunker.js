'use strict';
import { groupSheets, ownerParts } from './support.js';
export class ComponentCssChunker { chunk(sheets = []) { return groupSheets(sheets, (sheet) => { const owner = ownerParts(sheet.owner); return ['component','live','view-component'].includes(owner.kind) ? owner.value : sheet.component || null; }, 'component'); } }
export default ComponentCssChunker;
