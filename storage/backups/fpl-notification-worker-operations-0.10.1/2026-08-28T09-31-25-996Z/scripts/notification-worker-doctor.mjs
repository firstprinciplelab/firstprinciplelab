#!/usr/bin/env node
'use strict';

import { loadInstitutionalContext } from '../app/Identity/Runtime/contextLoader.js';
import bootInstitutionalRuntime from '../bootstrap/institutional.js';

const context = await loadInstitutionalContext();
const runtime = await bootInstitutionalRuntime({ ...context, startNotificationWorker: false });
const snapshot = await runtime.notifications.snapshot();
const issues = [];
if (snapshot.production && snapshot.driver !== 'rawmongo') issues.push('Production notification persistence is not RawMongo.');
if (!snapshot.sources.sources.length) issues.push('No durable outbox source is registered.');
if (!snapshot.channels.channels.some((channel) => channel.name === 'in-app' && channel.bound)) issues.push('The required in-app channel is not bound.');
if (snapshot.worker.config.heartbeatMs >= snapshot.worker.config.leaseMs && snapshot.worker.config.heartbeatMs > 0) issues.push('Worker heartbeat must be shorter than its claim lease.');
const result = { ok: issues.length === 0, issues, snapshot };
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
if (!result.ok) process.exitCode = 1;
