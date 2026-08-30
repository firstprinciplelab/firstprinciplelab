'use strict';
import { OnboardingPersistenceError } from '../Errors/OnboardingErrors.js';
export class RawNodePasskeyBridge {
  constructor(auth, options={}) { this.auth=auth; this.rpId=options.rpId||null; this.rpName=options.rpName||'First Principle Lab'; this.origin=options.origin||null; this.required=options.required===true; }
  api(){return this.auth?.passkeys?.()||this.auth?.passkeys||this.auth?.webauthn?.()||this.auth?.webauthn||null;}
  assertAvailable(){const api=this.api();if(!api&&this.required)throw new OnboardingPersistenceError('RawNode Auth passkey capability is required but unavailable.');return api;}
  async registrationOptions(context={}){const api=this.assertAvailable();if(!api)return null;const method=api.registrationOptions||api.beginRegistration||api.createRegistrationOptions;if(typeof method!=='function')throw new OnboardingPersistenceError('RawNode passkey registration-options contract is unavailable.');return await method.call(api,{...context,rp:{id:this.rpId,name:this.rpName},origin:this.origin});}
  async verifyRegistration(context={}){const api=this.assertAvailable();const method=api?.verifyRegistration||api?.finishRegistration||api?.register;if(typeof method!=='function')throw new OnboardingPersistenceError('RawNode passkey registration verification is unavailable.');return await method.call(api,{...context,rpId:this.rpId,origin:this.origin});}
  async authenticationOptions(context={}){const api=this.assertAvailable();const method=api?.authenticationOptions||api?.beginAuthentication||api?.createAuthenticationOptions;if(typeof method!=='function')throw new OnboardingPersistenceError('RawNode passkey authentication-options contract is unavailable.');return await method.call(api,{...context,rpId:this.rpId,origin:this.origin});}
  async verifyAuthentication(context={}){const api=this.assertAvailable();const method=api?.verifyAuthentication||api?.finishAuthentication||api?.authenticate;if(typeof method!=='function')throw new OnboardingPersistenceError('RawNode passkey authentication verification is unavailable.');return await method.call(api,{...context,rpId:this.rpId,origin:this.origin});}
}
export default RawNodePasskeyBridge;
