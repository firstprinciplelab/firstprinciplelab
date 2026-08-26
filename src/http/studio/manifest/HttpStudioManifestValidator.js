'use strict';
import { hmacSha256, safeEqualHex, stableStringify } from '../support/index.js';
export class HttpStudioManifestValidator {
  validate(manifest, options={}) {
    const issues=[];
    if(!manifest||typeof manifest!=='object')issues.push({code:'HTTP_MANIFEST_INVALID',severity:'error',message:'HTTP manifest must be an object.'});
    if(manifest?.protocol!=='http')issues.push({code:'HTTP_MANIFEST_PROTOCOL_INVALID',severity:'error',message:'HTTP manifest protocol must be http.'});
    if(!manifest?.buildId)issues.push({code:'HTTP_MANIFEST_BUILD_ID_MISSING',severity:'error',message:'HTTP manifest buildId is missing.'});
    if(options.requireSignature===true&&!manifest?.signature)issues.push({code:'HTTP_MANIFEST_SIGNATURE_MISSING',severity:'error',message:'HTTP manifest signature is required.'});
    if(manifest?.signature&&options.key){const unsigned={...manifest};delete unsigned.signature;const expected=hmacSha256(options.key,stableStringify(unsigned));if(!safeEqualHex(expected,manifest.signature))issues.push({code:'HTTP_MANIFEST_SIGNATURE_INVALID',severity:'error',message:'HTTP manifest signature is invalid.'});}
    if(options.current&&manifest?.buildId!==options.current?.buildId)issues.push({code:'HTTP_MANIFEST_DRIFT',severity:'error',message:'Stored HTTP manifest differs from the current contract.'});
    const errors=issues.filter((entry)=>entry.severity==='error').length;
    return{ok:errors===0,errors,warnings:issues.length-errors,issues};
  }
}
export default HttpStudioManifestValidator;
