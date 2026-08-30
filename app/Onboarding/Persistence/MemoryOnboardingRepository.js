'use strict';
import OnboardingRepository from './OnboardingRepository.js';
import { clone } from '../Support/canonical.js';
import { OnboardingConflictError, OnboardingPersistenceError } from '../Errors/OnboardingErrors.js';

export class MemoryOnboardingRepository extends OnboardingRepository {
  constructor(seed={}) {
    super();
    this.tables = {
      invitations: new Map((seed.invitations||[]).map((v)=>[v.id,clone(v)])),
      assignments: new Map((seed.assignments||[]).map((v)=>[v.id,clone(v)])),
      conflicts: new Map((seed.conflicts||[]).map((v)=>[v.id,clone(v)])),
      challenges: new Map((seed.challenges||[]).map((v)=>[v.id,clone(v)])),
      receipts: new Map((seed.receipts||[]).map((v)=>[v.alias||v.id,clone(v)])),
      audits: [...(seed.audits||[])].map((v)=>clone(v)),
      outbox: new Map((seed.outbox||[]).map((v)=>[v.id,clone(v)])),
      lifecycle: [...(seed.lifecycle||[])].map((v)=>clone(v)),
    };
    this.lock = Promise.resolve();
  }
  async transaction(work) {
    const prior=this.lock; let release; this.lock=new Promise((r)=>{release=r;}); await prior;
    const snapshot=cloneTables(this.tables);
    try { return await work(this); } catch(error) { this.tables=snapshot; throw error; } finally { release(); }
  }
  async createInvitation(value) { return this.insert('invitations',value); }
  async updateInvitation(id, patch, expectedVersion=null) { return this.update('invitations',id,patch,expectedVersion); }
  async findInvitation(id) { return this.get('invitations',id); }
  async findInvitationByEmail(email, organizationId=null) { return clone([...this.tables.invitations.values()].find((v)=>v.email===email && (!organizationId||v.organizationId===organizationId))||null); }
  async listInvitations(filter={}) { return this.list('invitations',filter); }
  async createAssignment(value) { return this.insert('assignments',value); }
  async updateAssignment(id, patch, expectedVersion=null) { return this.update('assignments',id,patch,expectedVersion); }
  async findAssignment(id) { return this.get('assignments',id); }
  async findActiveAssignment(filter={}) { return clone([...this.tables.assignments.values()].find((v)=>match(v,{...filter,status:'ACTIVE'}))||null); }
  async listAssignments(filter={}) { return this.list('assignments',filter); }
  async createConflict(value) { return this.insert('conflicts',value); }
  async updateConflict(id, patch, expectedVersion=null) { return this.update('conflicts',id,patch,expectedVersion); }
  async findConflict(filter={}) { return clone([...this.tables.conflicts.values()].filter((v)=>match(v,filter)).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)))[0]||null); }
  async createChallenge(value) { return this.insert('challenges',value); }
  async findChallenge(id) { return this.get('challenges',id); }
  async consumeChallenge(id, expectedVersion=null) { return this.update('challenges',id,{status:'CONSUMED',consumedAt:new Date().toISOString()},expectedVersion); }
  async upsertReceipt(alias, value) { this.tables.receipts.set(String(alias),clone({...value,alias})); return clone(this.tables.receipts.get(String(alias))); }
  async findReceipt(alias) { return clone(this.tables.receipts.get(String(alias))||null); }
  async appendAudit(value) { this.tables.audits.push(clone(value)); return clone(value); }
  async listAudit(filter={}) { return this.tables.audits.filter((v)=>match(v,filter)).map((v)=>clone(v)); }
  async appendOutbox(value) { return this.insert('outbox',value); }
  async listOutbox(filter={}) { return this.list('outbox',filter); }
  async claimOutbox(options={}) {
    const now=Number(options.now||Date.now()); const owner=String(options.owner||'worker'); const leaseMs=Math.max(1000,Number(options.leaseMs)||30000); const limit=Math.max(1,Number(options.limit)||50); const output=[];
    for (const record of [...this.tables.outbox.values()].sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt)))) {
      if (output.length>=limit) break;
      const due=['PENDING','RETRY'].includes(record.status) && (!record.nextAttemptAt||Date.parse(record.nextAttemptAt)<=now);
      const expired=record.status==='PROCESSING' && Date.parse(record.leaseExpiresAt||0)<=now;
      if (!due&&!expired) continue;
      const next={...record,status:'PROCESSING',owner,fence:(Number(record.fence)||0)+1,claimedAt:new Date(now).toISOString(),leaseExpiresAt:new Date(now+leaseMs).toISOString(),updatedAt:new Date(now).toISOString()};
      this.tables.outbox.set(record.id,next); output.push(clone(next));
    }
    return output;
  }
  async completeOutbox(id, owner, fence) { return this.outboxTransition(id,owner,fence,{status:'DELIVERED',deliveredAt:new Date().toISOString(),owner:null,leaseExpiresAt:null}); }
  async retryOutbox(id, owner, fence, error, nextAttemptAt) { return this.outboxTransition(id,owner,fence,{status:'RETRY',attempts:(Number(this.tables.outbox.get(id)?.attempts)||0)+1,lastError:String(error?.message||error||''),nextAttemptAt,owner:null,leaseExpiresAt:null}); }
  async deadLetterOutbox(id, owner, fence, error) { return this.outboxTransition(id,owner,fence,{status:'DEAD_LETTER',attempts:(Number(this.tables.outbox.get(id)?.attempts)||0)+1,lastError:String(error?.message||error||''),failedAt:new Date().toISOString(),owner:null,leaseExpiresAt:null}); }
  async appendLifecycle(value) { this.tables.lifecycle.push(clone(value)); return clone(value); }
  async diagnostics() { return Object.fromEntries(Object.entries(this.tables).map(([k,v])=>[k,v instanceof Map?v.size:v.length])); }
  insert(table,value) { const map=this.tables[table]; if(map.has(value.id)) throw new OnboardingPersistenceError(`Duplicate ${table} identity '${value.id}'.`); map.set(value.id,clone(value)); return clone(value); }
  get(table,id) { return clone(this.tables[table].get(String(id))||null); }
  list(table,filter={}) { return [...this.tables[table].values()].filter((v)=>match(v,filter)).map((v)=>clone(v)); }
  update(table,id,patch,expectedVersion=null) { const map=this.tables[table]; const current=map.get(String(id)); if(!current) return null; if(expectedVersion!=null&&Number(current.version)!==Number(expectedVersion)) throw new OnboardingConflictError(); const next={...current,...clone(patch),version:(Number(current.version)||0)+1,updatedAt:new Date().toISOString()}; map.set(String(id),next); return clone(next); }
  outboxTransition(id,owner,fence,patch) { const current=this.tables.outbox.get(String(id)); if(!current||current.status!=='PROCESSING'||current.owner!==owner||Number(current.fence)!==Number(fence)) return false; this.tables.outbox.set(String(id),{...current,...patch,updatedAt:new Date().toISOString()}); return true; }
}
function match(record,filter){return Object.entries(filter||{}).every(([k,v])=>v==null||record[k]===v);}
function cloneTables(t){return { invitations:new Map([...t.invitations].map(([k,v])=>[k,clone(v)])), assignments:new Map([...t.assignments].map(([k,v])=>[k,clone(v)])), conflicts:new Map([...t.conflicts].map(([k,v])=>[k,clone(v)])), challenges:new Map([...t.challenges].map(([k,v])=>[k,clone(v)])), receipts:new Map([...t.receipts].map(([k,v])=>[k,clone(v)])), audits:t.audits.map((v)=>clone(v)), outbox:new Map([...t.outbox].map(([k,v])=>[k,clone(v)])), lifecycle:t.lifecycle.map((v)=>clone(v)) };}
export default MemoryOnboardingRepository;
