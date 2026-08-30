#!/usr/bin/env node
'use strict';
import { loadInstitutionalContext } from '../app/Identity/Runtime/contextLoader.js';
import config from '../config/institutional-onboarding.js';
import bootFirstPrincipleLabOnboarding from '../bootstrap/institutional-onboarding.js';
const context=await loadInstitutionalContext();const runtime=await bootFirstPrincipleLabOnboarding({...context,config});const diagnostics=await runtime.repository.diagnostics();const result={ok:true,environment:config.environment,driver:runtime.driver,passkeyAvailable:Boolean(runtime.passkeys.api()),mfaAvailable:Boolean(runtime.mfa.api()),invitationMailBound:Boolean(runtime.delivery.mail),diagnostics};process.stdout.write(`${JSON.stringify(result,null,2)}\n`);
