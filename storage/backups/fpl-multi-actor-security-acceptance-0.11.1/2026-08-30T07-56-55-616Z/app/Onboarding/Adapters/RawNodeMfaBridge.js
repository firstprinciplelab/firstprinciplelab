'use strict';
import { OnboardingPersistenceError } from '../Errors/OnboardingErrors.js';
export class RawNodeMfaBridge {
  constructor(auth, options={}){this.auth=auth;this.required=options.required===true;}
  api(){return this.auth?.mfa?.()||this.auth?.mfa||null;}
  assertAvailable(){const api=this.api();if(!api&&this.required)throw new OnboardingPersistenceError('RawNode Auth MFA capability is required but unavailable.');return api;}
  async beginEnrollment(context={}){const api=this.assertAvailable();const method=api?.beginEnrollment||api?.enroll||api?.createEnrollment;if(typeof method!=='function')throw new OnboardingPersistenceError('RawNode MFA enrollment contract is unavailable.');return await method.call(api,context);}
  async verifyEnrollment(context={}){const api=this.assertAvailable();const method=api?.verifyEnrollment||api?.confirmEnrollment||api?.verify;if(typeof method!=='function')throw new OnboardingPersistenceError('RawNode MFA verification contract is unavailable.');return await method.call(api,context);}
  async challenge(context={}){const api=this.assertAvailable();const method=api?.challenge||api?.beginChallenge||api?.createChallenge;if(typeof method!=='function')throw new OnboardingPersistenceError('RawNode MFA challenge contract is unavailable.');return await method.call(api,context);}
  async verifyChallenge(context={}){const api=this.assertAvailable();const method=api?.verifyChallenge||api?.verify||api?.authenticate;if(typeof method!=='function')throw new OnboardingPersistenceError('RawNode MFA challenge verification is unavailable.');return await method.call(api,context);}
}
export default RawNodeMfaBridge;
