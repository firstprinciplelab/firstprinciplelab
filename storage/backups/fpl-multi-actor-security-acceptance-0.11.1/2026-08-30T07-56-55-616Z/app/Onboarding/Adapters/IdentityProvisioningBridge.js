'use strict';
import { OnboardingPersistenceError } from '../Errors/OnboardingErrors.js';
export class IdentityProvisioningBridge {
  constructor(options={}) { this.identity=options.identity||null; this.repository=options.repository||this.identity?.repository||null; }
  async provision(input={}) {
    if(typeof this.identity?.acceptInvitation==='function') return await this.identity.acceptInvitation(input);
    if(typeof this.identity?.provisionInvitedMember==='function') return await this.identity.provisionInvitedMember(input);
    if(!this.repository) throw new OnboardingPersistenceError('Institutional identity provisioning is unavailable.');
    return await this.repository.transaction(async(repo)=>{
      const account=await findOrCreateAccount(repo,input);
      const membership=await findOrCreateMembership(repo,{...input,accountId:account.id});
      return {account,membership,created:account.created===true};
    });
  }
}
async function findOrCreateAccount(repo,input){
  let account=await repo.findAccountByEmail?.(input.email);
  if(account)return account;
  const person=await repo.createPerson?.({id:input.personId||`person:${input.invitationId}`,name:input.name||input.email,email:input.email,createdAt:new Date().toISOString()});
  account=await repo.createAccount?.({id:input.accountId||`account:${input.invitationId}`,personId:person?.id||null,email:input.email,status:'ACTIVE',createdAt:new Date().toISOString(),credentialVersion:1});
  return {...account,created:true};
}
async function findOrCreateMembership(repo,input){
  const existing=await repo.findMembership?.({organizationId:input.organizationId,accountId:input.accountId});
  if(existing)return existing;
  return await repo.createMembership?.({id:`membership:${input.organizationId}:${input.accountId}`,organizationId:input.organizationId,accountId:input.accountId,status:'ACTIVE',roles:[...(input.roles||[])],createdAt:new Date().toISOString()});
}
export default IdentityProvisioningBridge;
