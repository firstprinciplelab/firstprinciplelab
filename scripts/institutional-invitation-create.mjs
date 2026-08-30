#!/usr/bin/env node
'use strict';
import { loadInstitutionalContext } from '../app/Identity/Runtime/contextLoader.js';
import config from '../config/institutional-onboarding.js';
import bootFirstPrincipleLabOnboarding from '../bootstrap/institutional-onboarding.js';
const args=Object.fromEntries(process.argv.slice(2).map((v,i,a)=>v.startsWith('--')?[v.slice(2),a[i+1]&&!a[i+1].startsWith('--')?a[i+1]:true]:null).filter(Boolean));if(!args.email||!args.roles)throw new Error('Usage: --email <email> --roles <comma-list> [--name <name>] [--organization <id>]');const context=await loadInstitutionalContext();const runtime=await bootFirstPrincipleLabOnboarding({...context,config});const actor={id:String(args.actor||'cli:onboarding-admin'),organizationId:String(args.organization||config.organizationId||'first-principle-lab')};const result=await runtime.invitations.create({organizationId:actor.organizationId,email:args.email,name:args.name,roles:String(args.roles).split(',')},actor);process.stdout.write(`${JSON.stringify({invitation:result.invitation,token:config.environment==='production'?'[not printed in production]':result.token},null,2)}\n`);
