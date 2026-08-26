'use strict';
import { groupSheets, ownerParts } from './support.js';
export class TenantCssChunker { chunk(sheets = []) { return groupSheets(sheets, (sheet) => { const owner = ownerParts(sheet.owner); return owner.kind === 'tenant' ? owner.value : sheet.tenant || null; }, 'tenant'); } }
export default TenantCssChunker;
