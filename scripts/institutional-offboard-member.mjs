#!/usr/bin/env node
'use strict';
import { loadInstitutionalContext } from '../app/Identity/Runtime/contextLoader.js';
import config from '../config/institutional-onboarding.js';
import bootFirstPrincipleLabOnboarding from '../bootstrap/institutional-onboarding.js';
const argv=process.argv.slice(2);const value=(name)=>{const i=argv.indexOf(`--${name}`);return i>=0?argv[i+1]:null;};const membershipId=value('membership');const reason=value('reason');if(!membershipId||!reason||reason.length<20)throw new Error('Usage: --membership <id> --reason <at least 20 characters>');const context=await loadInstitutionalContext();const runtime=await bootFirstPrincipleLabOnboarding({...context,config});const result=await runtime.membership.offboard({membershipId,reason},{id:value('actor')||'cli:identity-admin'});process.stdout.write(`${JSON.stringify(result,null,2)}\n`);
