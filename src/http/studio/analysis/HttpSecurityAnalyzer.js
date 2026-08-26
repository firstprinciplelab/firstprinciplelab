'use strict';
export class HttpSecurityAnalyzer {
  analyze(context={}) {
    const definitions=context.contracts?.definitions||[];
    const settings=context.runtimeSettings||{};
    const production=String(context.environment||process.env.APP_ENV||process.env.NODE_ENV||'development').toLowerCase()==='production';
    const issues=[];
    for(const endpoint of definitions.filter((entry)=>entry.kind==='endpoint')){
      const mutating=['POST','PUT','PATCH','DELETE'].includes(endpoint.method);
      if(endpoint.session&&mutating&&!endpoint.csrf)issues.push(issue('HTTP_SESSION_MUTATION_WITHOUT_CSRF','error',endpoint.id,'Session-authenticated mutation lacks CSRF protection.'));
      if(endpoint.auth?.required&&endpoint.auth?.ability==null&&mutating)issues.push(issue('HTTP_MUTATION_ABILITY_MISSING','warning',endpoint.id,'Protected mutation does not declare an authorization ability.'));
      if(endpoint.endpointKind==='internal'&&endpoint.security?.expose===true)issues.push(issue('HTTP_INTERNAL_ENDPOINT_EXPOSED','error',endpoint.id,'Internal endpoint is marked publicly exposed.'));
      if(endpoint.endpointKind==='webhook'&&!endpoint.signature?.required)issues.push(issue('HTTP_WEBHOOK_SIGNATURE_MISSING','error',endpoint.id,'Webhook does not require signature verification.'));
      if(endpoint.request?.contentTypes?.includes('*/*'))issues.push(issue('HTTP_WILDCARD_CONTENT_TYPE','warning',endpoint.id,'Endpoint accepts wildcard content types.'));
    }
    const cors=settings.cors||{};
    if(cors.credentials===true&&(cors.origins==='*'||cors.origins?.includes?.('*')))issues.push(issue('HTTP_CORS_WILDCARD_CREDENTIALS','error',null,'Credentialed CORS cannot use wildcard origins.'));
    if(production&&settings.trustedProxy?.enabled&&settings.trustedProxy?.trust===true)issues.push(issue('HTTP_TRUST_PROXY_ALL','warning',null,'Production trusts all proxies.'));
    if(production&&settings.security?.headers?.hsts!==true&&settings.security?.hsts!==true)issues.push(issue('HTTP_HSTS_DISABLED','warning',null,'HSTS is disabled in production.'));
    return report(issues);
  }
}
function issue(code,severity,endpoint,message){return Object.freeze({code,severity,endpoint,message});}
function report(issues){const errors=issues.filter((entry)=>entry.severity==='error').length;return Object.freeze({ok:errors===0,errors,warnings:issues.length-errors,issues:Object.freeze(issues)});}
export default HttpSecurityAnalyzer;
