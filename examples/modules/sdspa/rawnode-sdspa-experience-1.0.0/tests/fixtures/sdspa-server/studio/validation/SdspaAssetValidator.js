'use strict';
import { deepFreeze } from '../support/index.js';
export class SdspaAssetValidator {
  validate(asset = {}, options = {}) {
    const issues = [];
    if (!asset.id) issues.push(issue('error', 'SDSPA_ASSET_ID_REQUIRED', 'Asset id is required.'));
    if (!asset.url) issues.push(issue('error', 'SDSPA_ASSET_URL_REQUIRED', 'Asset URL is required.', { asset: asset.id || null }));
    if (!['style','module','script','image','font','preload','module-preload','preconnect','fetch','json','media'].includes(String(asset.type || ''))) issues.push(issue('error', 'SDSPA_ASSET_TYPE_INVALID', `Unsupported SDSPA asset type [${asset.type || ''}].`, { asset: asset.id || null }));
    if (!['application','core','shell','layout','page','region','component','transient','prefetch-only'].includes(String(asset.scope || ''))) issues.push(issue('error', 'SDSPA_ASSET_SCOPE_INVALID', `Unsupported SDSPA asset scope [${asset.scope || ''}].`, { asset: asset.id || null }));
    if (/^https?:\/\//i.test(asset.url) && options.sameOrigin !== false && !options.allowedOrigins?.some((origin) => String(asset.url).startsWith(origin))) issues.push(issue('error', 'SDSPA_ASSET_EXTERNAL_ORIGIN_DENIED', 'External asset origin is not allowlisted.', { asset: asset.id, url: asset.url }));
    return deepFreeze({ ok: !issues.some((entry) => entry.level === 'error'), issues });
  }
}
function issue(level, code, message, details = {}) { return { level, code, message, ...details }; }
export default SdspaAssetValidator;
