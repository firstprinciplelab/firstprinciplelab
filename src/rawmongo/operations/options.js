'use strict';

export const EXECUTION_OPTION_KEYS = Object.freeze([
  'session','requestId','wireRequestId','correlationId','operationId','traceId','spanId','tenantId',
  'signal','timeoutMS','timeoutMs','deadline','deadlineAt','serverSelectionTimeoutMS','waitQueueTimeoutMS',
  'socketTimeoutMS','connectTimeoutMS','readPreference','readConcern','writeConcern','retry','retries',
  'retryReads','retryWrites','retryBaseDelayMS','retryMaxDelayMS','moreToCome','exhaustAllowed',
  'lazyDocuments','documents','identifier','sequences','connection','server','pinnedServer','profile',
  'multiResponse','onResponse','retryBudget','commandDescriptorRegistry','operationRecord',
  'postCommitPolicy','postAckPolicy','cacheFailurePolicy','codecFailurePolicy','observerFailurePolicy',
  'destructiveIntentPolicy','destructiveIntent','intent','allowAll','auditReason','expectedMatchedCount',
  'resourceBudget','resourceBudgets','traceContext','flightRecorder','tracer',
]);

export function pickExecutionOptions(source = {}) {
  const output = {};
  if (!source || typeof source !== 'object') return output;
  for (const key of EXECUTION_OPTION_KEYS) if (source[key] !== undefined) output[key] = source[key];
  return output;
}

export function stripExecutionOptions(source = {}) {
  const output = { ...(source || {}) };
  for (const key of EXECUTION_OPTION_KEYS) delete output[key];
  return output;
}
