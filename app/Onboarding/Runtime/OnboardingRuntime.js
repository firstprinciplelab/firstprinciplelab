'use strict';
import MemoryOnboardingRepository from '../Persistence/MemoryOnboardingRepository.js';
import RawMongoOnboardingRepository from '../Persistence/RawMongoOnboardingRepository.js';
import InvitationTokenService from '../Security/InvitationTokenService.js';
import OnboardingCsrf from '../Security/OnboardingCsrf.js';
import InvitationPolicy from '../Policies/InvitationPolicy.js';
import ReviewerAssignmentPolicy from '../Policies/ReviewerAssignmentPolicy.js';
import ConflictOfInterestPolicy from '../Policies/ConflictOfInterestPolicy.js';
import IdentityProvisioningBridge from '../Adapters/IdentityProvisioningBridge.js';
import RawNodePasskeyBridge from '../Adapters/RawNodePasskeyBridge.js';
import RawNodeMfaBridge from '../Adapters/RawNodeMfaBridge.js';
import InvitationService from '../Services/InvitationService.js';
import ReviewerAssignmentService from '../Services/ReviewerAssignmentService.js';
import ConflictDeclarationService from '../Services/ConflictDeclarationService.js';
import StepUpService from '../Services/StepUpService.js';
import WorkflowSeparationOfDutyGuard from '../Services/WorkflowSeparationOfDutyGuard.js';
import MembershipLifecycleService from '../Services/MembershipLifecycleService.js';
import OnboardingApplicationService from '../Services/OnboardingApplicationService.js';
import InvitationDeliveryService from '../Notifications/InvitationDeliveryService.js';
import InvitationOutboxSource from '../Notifications/InvitationOutboxSource.js';

let runtime=null; let booting=null;
export async function bootOnboardingRuntime(options={}){
  if(runtime&&!options.refresh)return runtime;if(booting)return await booting;
  booting=(async()=>{
    const config=options.config||{};const production=['production','prod'].includes(String(config.environment||process.env.NODE_ENV||'development').toLowerCase());const driver=String(config.driver||process.env.FPL_ONBOARDING_DRIVER||(production?'rawmongo':'memory')).toLowerCase();
    if(production&&driver==='memory')throw new Error('Memory onboarding persistence is forbidden in production.');
    const repository=options.repository||(driver==='rawmongo'?new RawMongoOnboardingRepository(options.database,{requireTransactions:config.requireTransactions!==false,collections:config.collections}):new MemoryOnboardingRepository());
    const identity=options.institutional?.identity||options.identity; const auth=options.institutional?.bindings?.auth||options.auth; const mail=options.mail||options.institutional?.bindings?.mail||null;
    const passkeys=new RawNodePasskeyBridge(auth,{rpId:config.passkey?.rpId,rpName:config.passkey?.rpName,origin:config.passkey?.origin,required:production&&config.passkey?.required!==false});
    const mfa=new RawNodeMfaBridge(auth,{required:production&&config.mfa?.required!==false});
    const tokenService=new InvitationTokenService({secret:config.invitation?.secret||process.env.FPL_INVITATION_TOKEN_SECRET,ttlMs:config.invitation?.ttlMs,issuer:config.invitation?.issuer});
    const csrf=new OnboardingCsrf({secret:config.csrf?.secret||process.env.FPL_ONBOARDING_CSRF_SECRET||(!production?config.invitation?.secret:null),ttlMs:config.csrf?.ttlMs});
    const invitationPolicy=new InvitationPolicy({allowedRoles:config.allowedRoles||[],maxRoles:config.invitation?.maxRoles});
    const provisioning=new IdentityProvisioningBridge({identity});
    const invitations=new InvitationService({repository,policy:invitationPolicy,tokens:tokenService,provisioning,ttlMs:config.invitation?.ttlMs});
    const assignmentPolicy=new ReviewerAssignmentPolicy();
    const assignments=new ReviewerAssignmentService({repository,identity,policy:assignmentPolicy});
    const conflictPolicy=new ConflictOfInterestPolicy();
    const conflicts=new ConflictDeclarationService({repository,policy:conflictPolicy}); conflicts.policy=conflictPolicy;
    const stepUp=new StepUpService({repository,passkeys,mfa,secret:config.stepUp?.secret||process.env.FPL_STEP_UP_RECEIPT_SECRET,ttlMs:config.stepUp?.challengeTtlMs,receiptTtlMs:config.stepUp?.receiptTtlMs});
    const guard=new WorkflowSeparationOfDutyGuard({assignments,conflicts,stepUp,highRiskTransitions:config.governance?.highRiskTransitions});
    const membership=new MembershipLifecycleService({identity,onboarding:repository,assignments});
    const delivery=new InvitationDeliveryService({mail,tokens:tokenService,baseUrl:config.invitation?.baseUrl||process.env.FPL_INVITATION_BASE_URL,requireMail:production&&config.invitation?.requireMail!==false});
    const outboxSource=new InvitationOutboxSource(repository,delivery);
    const application=new OnboardingApplicationService({repository,invitations,assignments,conflicts,stepUp,membership,passkeys,mfa});
    runtime=Object.freeze({driver,config,repository,identity,auth,passkeys,mfa,tokens:tokenService,csrf,invitations,assignments,conflicts,stepUp,guard,membership,delivery,outboxSource,application});
    return runtime;
  })().finally(()=>{booting=null;});return await booting;
}
export async function getOnboardingRuntime(options={}){return runtime||await bootOnboardingRuntime(options);}
export function setOnboardingRuntime(value){runtime=value;return runtime;}
export async function closeOnboardingRuntime(){await runtime?.repository?.close?.();runtime=null;}
export default bootOnboardingRuntime;
