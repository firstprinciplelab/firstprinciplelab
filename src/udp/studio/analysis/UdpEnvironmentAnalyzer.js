'use strict';
export class UdpEnvironmentAnalyzer {
  analyze(_registry, context = {}) {
    const issues = [];
    const environment = String(context.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
    const production = ['production','prod'].includes(environment);
    const settings = context.providerSettings || {};
    if (production && settings.strictConfig !== true) issues.push({ code:'UDP_STRICT_CONFIG_DISABLED', severity:'error', message:'UDP_STRICT_CONFIG should be enabled in production.' });
    if (production && settings.failFast !== true) issues.push({ code:'UDP_FAIL_FAST_DISABLED', severity:'warning', message:'UDP_FAIL_FAST is disabled in production.' });
    if (production && settings.required !== true) issues.push({ code:'UDP_PROVIDER_NOT_REQUIRED', severity:'warning', message:'UDP_REQUIRED is false in production.' });
    if (production && settings.autoListen === true && context.transportOwner !== true) issues.push({ code:'UDP_AUTO_LISTEN_REQUIRES_OWNER', severity:'info', message:'UDP auto-listen is configured but remains gated by the Console invocation context.' });
    return { ok: !issues.some((entry) => entry.severity === 'error'), issues, environment, production };
  }
}
export default UdpEnvironmentAnalyzer;
