'use strict';
const TRUE=new Set(['1','true','yes','on','enabled']);
const bool=(name,fallback=false)=>process.env[name]==null?fallback:TRUE.has(String(process.env[name]).trim().toLowerCase());
const int=(name,fallback,min=0,max=Number.MAX_SAFE_INTEGER)=>{const v=Number(process.env[name]);return Number.isSafeInteger(v)&&v>=min&&v<=max?v:fallback;};
const csv=(name,fallback=[])=>process.env[name]?String(process.env[name]).split(',').map((v)=>v.trim()).filter(Boolean):[...fallback];
const environment=String(process.env.APP_ENV||process.env.NODE_ENV||'development').toLowerCase();const production=['production','prod'].includes(environment);
const config=Object.freeze({
  enabled:bool('FPL_ONBOARDING_ENABLED',true), environment,
  driver:process.env.FPL_ONBOARDING_DRIVER||(production?'rawmongo':'memory'), requireTransactions:bool('FPL_ONBOARDING_REQUIRE_TRANSACTIONS',production),
  invitation:Object.freeze({secret:process.env.FPL_INVITATION_TOKEN_SECRET,issuer:process.env.FPL_INVITATION_TOKEN_ISSUER||'first-principle-lab',ttlMs:int('FPL_INVITATION_TTL_MS',7*86400000,60000),maxRoles:int('FPL_INVITATION_MAX_ROLES',12,1,64),baseUrl:process.env.FPL_INVITATION_BASE_URL||'http://localhost:3000',requireMail:bool('FPL_INVITATION_REQUIRE_MAIL',production)}),
  passkey:Object.freeze({required:bool('FPL_PASSKEY_REQUIRED',production),rpId:process.env.FPL_PASSKEY_RP_ID||'localhost',rpName:process.env.FPL_PASSKEY_RP_NAME||'First Principle Lab',origin:process.env.FPL_PASSKEY_ORIGIN||'http://localhost:3000'}),
  mfa:Object.freeze({required:bool('FPL_MFA_REQUIRED',production)}),
  stepUp:Object.freeze({secret:process.env.FPL_STEP_UP_RECEIPT_SECRET,challengeTtlMs:int('FPL_STEP_UP_CHALLENGE_TTL_MS',5*60000,60000),receiptTtlMs:int('FPL_STEP_UP_RECEIPT_TTL_MS',10*60000,60000)}),
  governance:Object.freeze({highRiskTransitions:Object.freeze(csv('FPL_HIGH_RISK_TRANSITIONS',['approve','publish','approve_release','release','classify_verified','classify_refuted','classify_inconclusive']))}),
  allowedRoles:Object.freeze(csv('FPL_INVITATION_ALLOWED_ROLES',[])),
  worker:Object.freeze({autoStart:bool('FPL_INVITATION_WORKER_AUTOSTART',false),pollMs:int('FPL_INVITATION_WORKER_POLL_MS',1000,100),batchSize:int('FPL_INVITATION_WORKER_BATCH_SIZE',25,1,500),leaseMs:int('FPL_INVITATION_WORKER_LEASE_MS',30000,1000),maxAttempts:int('FPL_INVITATION_MAX_ATTEMPTS',8,1,100)}),
  collections:Object.freeze({invitations:'fpl_invitations',assignments:'fpl_reviewer_assignments',conflicts:'fpl_conflict_declarations',challenges:'fpl_step_up_challenges',receipts:'fpl_step_up_receipts',audit:'fpl_onboarding_audit',outbox:'fpl_onboarding_outbox',lifecycle:'fpl_membership_lifecycle'}),
});
if(production){for(const [name,value] of [['FPL_INVITATION_TOKEN_SECRET',config.invitation.secret],['FPL_STEP_UP_RECEIPT_SECRET',config.stepUp.secret]])if(Buffer.byteLength(String(value||''))<32)throw new Error(`${name} must contain at least 32 bytes in production.`);}
export default config;
