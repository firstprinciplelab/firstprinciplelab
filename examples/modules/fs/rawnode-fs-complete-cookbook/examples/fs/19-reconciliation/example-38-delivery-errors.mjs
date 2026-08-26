import assert from 'node:assert/strict';
import {
  RNFSAdmissionRejectedError, RNFSDeadlineExceededError, RNFSIntegrityError, RNFSOperationAbortedError,
  RNFSPartialCommitError, RNFSPreconditionFailedError, DeliveryState,
} from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const rows = [
    ['invalid URI','RNFS_BAD_REQUEST',400,false,DeliveryState.NOT_ADMITTED,'fix the URI; never retry unchanged'],
    ['traversal','RNFS_BAD_REQUEST',400,false,DeliveryState.NOT_ADMITTED,'reject input and record a security signal'],
    ['not found','RNFS_NOT_FOUND',404,false,DeliveryState.EXECUTING,'return 404 or reconcile stale metadata'],
    ['read-only','RNFS_READONLY',403,false,DeliveryState.NOT_ADMITTED,'select a writable mount'],
    ['unsupported capability','RNFS_CAPABILITY_UNSUPPORTED',501,false,DeliveryState.NOT_ADMITTED,'inspect capabilities and choose another flow'],
    ['authorization','RNFS_FORBIDDEN',403,false,DeliveryState.NOT_ADMITTED,'do not retry without changed authorization'],
    ['timeout',new RNFSDeadlineExceededError().code,504,true,DeliveryState.CANCELLED,'retry only when delivery proves no ambiguous write'],
    ['cancellation',new RNFSOperationAbortedError().code,499,false,DeliveryState.CANCELLED,'stop work and clean resources'],
    ['queue capacity',new RNFSAdmissionRejectedError().code,503,true,DeliveryState.NOT_ADMITTED,'back off before retry'],
    ['integrity failure',new RNFSIntegrityError().code,422,false,DeliveryState.ACKNOWLEDGED,'quarantine and investigate'],
    ['precondition failure',new RNFSPreconditionFailedError().code,412,false,DeliveryState.SERVER_REJECTED,'refresh version and resolve conflict'],
    ['network failure','RNFS_NETWORK_ERROR',502,true,DeliveryState.OUTCOME_UNKNOWN,'inspect delivery before retrying mutations'],
    ['partial failure',new RNFSPartialCommitError().code,500,false,DeliveryState.OUTCOME_UNKNOWN,'run reconciliation; do not repeat blindly'],
    ['outcome unknown','RNFS_ERROR',500,false,DeliveryState.OUTCOME_UNKNOWN,'verify provider state and reconcile'],
  ].map(([error,code,status,retryable,delivery,recommendedAction]) => ({ error,code,status,retryable,delivery,recommendedAction }));
  assert.equal(rows.find((row) => row.error === 'partial failure').code, 'RNFS_PARTIAL_COMMIT');
  return { ok:true, rows };
}

await runMain(import.meta.url, run);
