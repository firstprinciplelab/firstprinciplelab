import createSecurityDefault, {
  createSecurity,
  SecurityDecision,
  SecurityPolicyBuilder,
  SecurityContext,
  SecurityServiceProvider,
  SecurityAuditVerifier,
  RawMongoQuarantineStore,
} from '../../types/security/index.js';

const security = createSecurity({ configuration: { profile: 'compat' } });
const same: typeof createSecurityDefault = createSecurityDefault;
const decision: Promise<SecurityDecision> = security.evaluate('users.read', new SecurityContext({ actor: { id: 'u1' } }));
const plan = new SecurityPolicyBuilder('users.read').use('authenticated');
security.define('users.read', plan);
void same;
void decision;
const verifier = new SecurityAuditVerifier({ key: 'type-test-key-type-test-key' });
const verified: Promise<Record<string, unknown>> = verifier.verify([]);
const mongoQuarantine = new RawMongoQuarantineStore({ collection() { return null; } });
const controls: unknown[] = security.controls();
void verified;
void mongoQuarantine;
void controls;
void SecurityServiceProvider;
