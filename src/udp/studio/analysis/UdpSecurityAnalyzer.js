'use strict';
const PLACEHOLDER = /(replace|changeme|example|default|secret-here|your[-_ ]?secret)/i;
export class UdpSecurityAnalyzer {
  analyze(registry, context = {}) {
    const issues = [];
    const settings = context.providerSettings || {};
    const servers = settings.servers || {};
    const production = context.production === true || ['production','prod'].includes(String(context.environment || settings.environment || '').toLowerCase());
    for (const [name, cfg] of Object.entries(servers)) {
      const handshake = cfg.handshake || {};
      const encryption = cfg.codec?.encryption || {};
      if (production && handshake.mode !== 'required') issues.push(issue('UDP_HANDSHAKE_REQUIRED','error',name,'Production UDP requires a cookie handshake.'));
      const secret = String(handshake.secret || '');
      if (handshake.mode !== 'off' && (secret.length < 32 || PLACEHOLDER.test(secret))) issues.push(issue('UDP_HANDSHAKE_SECRET_WEAK',production?'error':'warning',name,'UDP handshake secret must be independent, non-placeholder, and at least 32 bytes.'));
      if (production && encryption.required !== true) issues.push(issue('UDP_ENCRYPTION_REQUIRED','error',name,'Production UDP encryption should be required.'));
      if (encryption.required === true && encryption.enabled !== true) issues.push(issue('UDP_ENCRYPTION_CONFIGURATION_INVALID','error',name,'UDP encryption is required but disabled.'));
      if (production && cfg.codec?.allowLegacyJson === true) issues.push(issue('UDP_LEGACY_JSON_ENABLED','warning',name,'Legacy JSON remains enabled in production.'));
      if (cfg.observability?.capturePayloads === true || cfg.events?.includePayloads === true) issues.push(issue('UDP_PAYLOAD_CAPTURE_ENABLED','warning',name,'UDP payload capture may expose sensitive data.'));
      if (cfg.cluster?.enabled && cfg.cluster?.mode === 'redis-lease' && cfg.cluster?.failOpen === true) issues.push(issue('UDP_CLUSTER_FAIL_OPEN','error',name,'Redis lease clustering is configured to fail open.'));
    }
    for (const entry of registry.all()) {
      if (!['command','query'].includes(entry.kind)) continue;
      if (entry.security?.validatedPeer !== true) issues.push({ code:'UDP_VALIDATED_PEER_MISSING', severity:production?'error':'warning', definition:entry.id, message:`UDP operation [${entry.id}] does not require a validated peer.` });
      if (production && entry.security?.encryption !== 'required') issues.push({ code:'UDP_OPERATION_ENCRYPTION_MISSING', severity:'error', definition:entry.id, message:`UDP operation [${entry.id}] does not require encryption.` });
      if (entry.replay !== 'reject' && entry.mutates) issues.push({ code:'UDP_REPLAY_POLICY_WEAK', severity:production?'error':'warning', definition:entry.id, message:`Mutating UDP operation [${entry.id}] does not reject replay.` });
      if (entry.security?.antiAmplification === false && entry.response !== 'none') issues.push({ code:'UDP_OPERATION_AMPLIFICATION_UNSAFE', severity:'error', definition:entry.id, message:`UDP operation [${entry.id}] permits responses without anti-amplification policy.` });
    }
    return { ok: !issues.some((entry) => entry.severity === 'error'), issues };
  }
}
function issue(code,severity,server,message){return{code,severity,server,message};}
export default UdpSecurityAnalyzer;
