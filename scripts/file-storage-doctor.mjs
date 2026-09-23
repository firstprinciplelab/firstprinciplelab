#!/usr/bin/env node
'use strict';
import { getFileRuntime } from '../app/Files/Runtime/FileRuntime.js';
const runtime=await getFileRuntime();
const [overview,scannerHealth,probe,capacity]=await Promise.all([runtime.operations.overview(),runtime.scanners.health(),runtime.store.probe(),runtime.store.capacity()]);
const output={ok:overview.health.status!=='UNHEALTHY'&&overview.reconciliation.status!=='UNHEALTHY'&&scannerHealth.status!=='UNHEALTHY',driver:runtime.config.driver,storageDriver:runtime.config.storageDriver,repository:runtime.repository.constructor.name,store:runtime.store.constructor.name,probe,capacity:runtime.capacityPolicy.evaluate(capacity),scannerHealth,workerHealth:overview.health,reconciliation:overview.reconciliation,recovery:overview.recovery};
console.log(JSON.stringify(output,null,2));process.exitCode=output.ok?0:2;
