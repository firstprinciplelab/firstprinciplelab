#!/usr/bin/env node
'use strict';
process.env.FPL_FILE_COMMISSIONING_MODE='acceptance';
const [{default:config},{default:CommissioningRunner},{default:Check}]=await Promise.all([import('../config/file-commissioning.js'),import('../app/Operations/Commissioning/CommissioningRunner.js'),import('../app/Operations/Commissioning/Files/Checks/DownloadIntentSecurityCheck.js')]);const {report,artifacts}=await new CommissioningRunner({config,checks:[new Check()]}).run();console.log(JSON.stringify({status:report.status,summary:report.summary,reportDirectory:artifacts.directory},null,2));process.exitCode=report.status==='PASS'?0:report.status==='BLOCKED'?2:1;
