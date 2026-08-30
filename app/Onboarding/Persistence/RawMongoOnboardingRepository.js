'use strict';
import OnboardingRepository from './OnboardingRepository.js';
import { clone } from '../Support/canonical.js';
import { OnboardingConflictError, OnboardingPersistenceError } from '../Errors/OnboardingErrors.js';

export class RawMongoOnboardingRepository extends OnboardingRepository {
  constructor(database, options={}) {
    super(); if(!database) throw new TypeError('RawMongoOnboardingRepository requires a database.');
    this.database=database; this.requireTransactions=options.requireTransactions!==false;
    this.names={ invitations:'fpl_invitations', assignments:'fpl_reviewer_assignments', conflicts:'fpl_conflict_declarations', challenges:'fpl_step_up_challenges', receipts:'fpl_step_up_receipts', audit:'fpl_onboarding_audit', outbox:'fpl_onboarding_outbox', lifecycle:'fpl_membership_lifecycle', ...(options.collections||{}) };
  }
  c(name){return this.database.collection?.(this.names[name])||this.database.getCollection?.(this.names[name]);}
  async transaction(work){
    const withTransaction=this.database.withTransaction?.bind(this.database);
    if(withTransaction) return await withTransaction(async(session)=>await work(this.scoped(session)));
    const session=this.database.startSession?.();
    if(session?.withTransaction){try{return await session.withTransaction(async()=>await work(this.scoped(session)));}finally{await session.endSession?.();}}
    if(this.requireTransactions) throw new OnboardingPersistenceError('RawMongo transaction support is required.');
    return await work(this);
  }
  scoped(session){const copy=Object.create(this); copy.session=session; return copy;}
  opts(extra={}){return this.session?{...extra,session:this.session}:extra;}
  async createInvitation(v){await this.c('invitations').insertOne(clone(v),this.opts());return clone(v);}
  async updateInvitation(id,patch,expectedVersion=null){return await this.update('invitations',id,patch,expectedVersion);}
  async findInvitation(id){return await this.c('invitations').findOne({id:String(id)},this.opts());}
  async findInvitationByEmail(email,organizationId=null){return await this.c('invitations').findOne({email,...(organizationId?{organizationId}:{})},this.opts({sort:{createdAt:-1}}));}
  async listInvitations(filter={}){return await this.cursor('invitations',filter);}
  async createAssignment(v){await this.c('assignments').insertOne(clone(v),this.opts());return clone(v);}
  async updateAssignment(id,patch,expectedVersion=null){return await this.update('assignments',id,patch,expectedVersion);}
  async findAssignment(id){return await this.c('assignments').findOne({id:String(id)},this.opts());}
  async findActiveAssignment(filter={}){return await this.c('assignments').findOne({...filter,status:'ACTIVE'},this.opts({sort:{createdAt:-1}}));}
  async listAssignments(filter={}){return await this.cursor('assignments',filter);}
  async createConflict(v){await this.c('conflicts').insertOne(clone(v),this.opts());return clone(v);}
  async updateConflict(id,patch,expectedVersion=null){return await this.update('conflicts',id,patch,expectedVersion);}
  async findConflict(filter={}){return await this.c('conflicts').findOne(filter,this.opts({sort:{createdAt:-1}}));}
  async createChallenge(v){await this.c('challenges').insertOne(clone(v),this.opts());return clone(v);}
  async findChallenge(id){return await this.c('challenges').findOne({id:String(id)},this.opts());}
  async consumeChallenge(id,expectedVersion=null){return await this.update('challenges',id,{status:'CONSUMED',consumedAt:new Date().toISOString()},expectedVersion);}
  async upsertReceipt(alias,value){await this.c('receipts').updateOne({alias:String(alias)},{$set:{...clone(value),alias:String(alias)}},{...this.opts(),upsert:true});return await this.findReceipt(alias);}
  async findReceipt(alias){return await this.c('receipts').findOne({alias:String(alias)},this.opts());}
  async appendAudit(v){await this.c('audit').insertOne(clone(v),this.opts());return clone(v);}
  async listAudit(filter={}){return await this.cursor('audit',filter);}
  async appendOutbox(v){await this.c('outbox').insertOne(clone(v),this.opts());return clone(v);}
  async listOutbox(filter={}){return await this.cursor('outbox',filter);}
  async claimOutbox(options={}){
    const now=new Date(Number(options.now||Date.now())); const owner=String(options.owner||'worker'); const limit=Math.max(1,Number(options.limit)||50); const leaseMs=Math.max(1000,Number(options.leaseMs)||30000); const out=[];
    for(let i=0;i<limit;i++){
      const result=await this.c('outbox').findOneAndUpdate({$or:[{status:{$in:['PENDING','RETRY']},$or:[{nextAttemptAt:null},{nextAttemptAt:{$lte:now.toISOString()}}]},{status:'PROCESSING',leaseExpiresAt:{$lte:now.toISOString()}}]},{$set:{status:'PROCESSING',owner,claimedAt:now.toISOString(),leaseExpiresAt:new Date(now.getTime()+leaseMs).toISOString(),updatedAt:now.toISOString()},$inc:{fence:1}},{...this.opts(),sort:{createdAt:1},returnDocument:'after'});
      const value=result?.value??result; if(!value) break; out.push(value);
    } return out;
  }
  async completeOutbox(id,owner,fence){return await this.outbox(id,owner,fence,{$set:{status:'DELIVERED',deliveredAt:new Date().toISOString(),owner:null,leaseExpiresAt:null,updatedAt:new Date().toISOString()}});}
  async retryOutbox(id,owner,fence,error,nextAttemptAt){return await this.outbox(id,owner,fence,{$set:{status:'RETRY',lastError:String(error?.message||error||''),nextAttemptAt,owner:null,leaseExpiresAt:null,updatedAt:new Date().toISOString()},$inc:{attempts:1}});}
  async deadLetterOutbox(id,owner,fence,error){return await this.outbox(id,owner,fence,{$set:{status:'DEAD_LETTER',lastError:String(error?.message||error||''),failedAt:new Date().toISOString(),owner:null,leaseExpiresAt:null,updatedAt:new Date().toISOString()},$inc:{attempts:1}});}
  async appendLifecycle(v){await this.c('lifecycle').insertOne(clone(v),this.opts());return clone(v);}
  async update(table,id,patch,expectedVersion=null){const query={id:String(id),...(expectedVersion==null?{}:{version:Number(expectedVersion)})}; const result=await this.c(table).findOneAndUpdate(query,{$set:{...clone(patch),updatedAt:new Date().toISOString()},$inc:{version:1}},{...this.opts(),returnDocument:'after'}); const value=result?.value??result; if(!value&&expectedVersion!=null) throw new OnboardingConflictError(); return value||null;}
  async outbox(id,owner,fence,update){const result=await this.c('outbox').updateOne({id:String(id),status:'PROCESSING',owner,fence:Number(fence)},update,this.opts());return Number(result?.modifiedCount||0)===1;}
  async cursor(table,filter={}){const cursor=this.c(table).find(filter,this.opts()).sort?.({createdAt:-1});return await (cursor?.toArray?.()||[]);}
  async diagnostics(){const output={};for(const name of Object.keys(this.names))output[name]=await this.c(name).countDocuments?.({})??null;return output;}
}
export default RawMongoOnboardingRepository;
