# RawNode Live Error and Recovery Matrix

## Delivery-state rule

A browser timeout is not proof that a server action failed. Preserve the distinction between `notAdmitted`, queued/sent/written states, possible execution, acceptance, acknowledgement, rejection, cancellation, supersession, and `outcomeUnknown`. For outcome-unknown work, query operation status or rehydrate before replaying anything with side effects.

## Common high-value codes

| Code/state | Meaning | Retry rule | Operator/developer response |
|---|---|---|---|
| `LIVE_ACTION_NOT_EXPOSED` | Method is not in the explicit action surface | Do not retry unchanged | Add an explicit action only when intended |
| `LIVE_ACTION_NOT_ALLOWED` | Signed snapshot did not allow the action | Re-render/rehydrate first | Check stale assets or action-surface drift |
| `LIVE_CHECKSUM_MISMATCH` | Legacy checksum failed | Re-render | Never accept the client state |
| `LIVE_REVISION_CONFLICT` | Base revision is stale | Reconcile first | Refresh canonical component state |
| `LIVE_ROOM_DENIED` | Room policy rejected scope | Do not retry unchanged | Verify server-derived identity and tenant room |
| `LIVE_IDEMPOTENCY_KEY_REUSED` | Operation ID was reused with different input | Never reuse that ID | Correct the caller and create a new operation identity |
| `LIVE_OPERATION_NOT_FOUND` | Status/cancel references an unknown or expired operation | Rehydrate or treat as unknown | Check ledger TTL and node affinity |
| `outcomeUnknown` | A write may have executed but no canonical outcome is known | Query status; no blind replay | Reconcile with the ledger or rehydrate |
| `LIVE_OPTIMISTIC_ROLLBACK_REQUIRED` | Optimistic work lacks a reversible rollback | Do not proceed optimistically | Add an inverse/rollback or disable optimistic mode |

## Complete source-derived code inventory

The table below is generated from explicit Live error/code contexts in the copied canonical server and browser graphs. `Recovery class` is an operational default inferred from the code family; the source file and the operation delivery state remain authoritative.

| Code | Subsystem | Recovery class | Source file(s) |
|---|---|---|---|
| `LIVE_ACTION_CANCELLED` | ACTION | `terminal` | `vendor/rawnode-live/server/src/server/LiveRuntime.js`<br>`vendor/rawnode-live/server/src/vnext/delivery/LiveActionScheduler.js` |
| `LIVE_ACTION_DENIED` | ACTION | `do-not-retry-unchanged` | `vendor/rawnode-live/server/src/security/payload.js` |
| `LIVE_ACTION_ERROR` | ACTION | `inspect-source-and-operation-state` | `vendor/rawnode-live/server/src/components/ActionPolicy.js` |
| `LIVE_ACTION_FAILED` | ACTION | `inspect-delivery-before-retry` | `vendor/rawnode-live/server/src/server/LiveRuntime.js`<br>`vendor/rawnode-live/server/src/vnext/delivery/LiveOperationLedger.js` |
| `LIVE_ACTION_INVALID` | ACTION | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/security/payload.js` |
| `LIVE_ACTION_MIDDLEWARE_REJECTED` | ACTION | `inspect-source-and-operation-state` | `vendor/rawnode-live/server/src/components/ActionPolicy.js` |
| `LIVE_ACTION_MISSING` | ACTION | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/security/payload.js` |
| `LIVE_ACTION_NOT_ALLOWED` | ACTION | `do-not-retry-unchanged` | `vendor/rawnode-live/server/src/server/LiveRuntime.js` |
| `LIVE_ACTION_NOT_EXPOSED` | ACTION | `do-not-retry-unchanged` | `vendor/rawnode-live/server/src/components/ActionPolicy.js` |
| `LIVE_ACTION_PARAMS_LIMIT` | ACTION | `reduce-or-reconfigure` | `vendor/rawnode-live/server/src/server/LiveRuntime.js` |
| `LIVE_ACTION_PAYLOAD_INVALID` | ACTION | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/server/LiveRuntime.js` |
| `LIVE_ACTION_TIMEOUT` | ACTION | `inspect-delivery-before-retry` | `vendor/app/resources/assets/js/live/delivery/LiveOperationJournal.js`<br>`vendor/rawnode-live/server/src/vnext/delivery/LiveActionScheduler.js` |
| `LIVE_ACTION_UNKNOWN` | ACTION | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/components/ActionPolicy.js` |
| `LIVE_ACTION_VALIDATION_FAILED` | ACTION | `inspect-source-and-operation-state` | `vendor/rawnode-live/server/src/components/ActionPolicy.js` |
| `LIVE_BATCH_ACTION_LIMIT` | BATCH | `reduce-or-reconfigure` | `vendor/rawnode-live/server/src/server/LiveRuntime.js` |
| `LIVE_BATCH_CAPABILITY_REQUIRED` | BATCH | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/server/LiveRuntime.js` |
| `LIVE_BATCH_NOT_ADMITTED` | BATCH | `inspect-source-and-operation-state` | `vendor/app/resources/assets/js/live/browser/LiveBrowserControlPlane.js` |
| `LIVE_BATCH_OPERATION_DUPLICATE` | BATCH | `inspect-source-and-operation-state` | `vendor/rawnode-live/server/src/server/LiveRuntime.js` |
| `LIVE_BATCH_OPERATION_INVALID` | BATCH | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/server/LiveRuntime.js` |
| `LIVE_BATCH_PAYLOAD_INVALID` | BATCH | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/server/LiveRuntime.js` |
| `LIVE_BATCHER_CLOSED` | BATCH | `restart-or-create-fresh-scope` | `vendor/app/resources/assets/js/live/batching/LiveRequestBundler.js` |
| `LIVE_BROWSER_ABORTED` | BROWSER | `inspect-source-and-operation-state` | `vendor/app/resources/assets/js/live/shared/safe.js` |
| `LIVE_BROWSER_CYCLE` | BROWSER | `inspect-source-and-operation-state` | `vendor/app/resources/assets/js/live/shared/safe.js` |
| `LIVE_BROWSER_DEPTH_LIMIT` | BROWSER | `reduce-or-reconfigure` | `vendor/app/resources/assets/js/live/shared/safe.js` |
| `LIVE_BROWSER_KEY_LIMIT` | BROWSER | `reduce-or-reconfigure` | `vendor/app/resources/assets/js/live/shared/safe.js` |
| `LIVE_BROWSER_PATH_REQUIRED` | BROWSER | `correct-request-or-configuration` | `vendor/app/resources/assets/js/live/shared/safe.js` |
| `LIVE_BROWSER_PATH_UNSAFE` | BROWSER | `do-not-retry-unchanged` | `vendor/app/resources/assets/js/live/shared/safe.js` |
| `LIVE_BROWSER_PAYLOAD_LIMIT` | BROWSER | `reduce-or-reconfigure` | `vendor/app/resources/assets/js/live/shared/safe.js` |
| `LIVE_BROWSER_TIMEOUT` | BROWSER | `inspect-delivery-before-retry` | `vendor/app/resources/assets/js/live/shared/safe.js` |
| `LIVE_BROWSER_URL_ORIGIN` | BROWSER | `do-not-retry-unchanged` | `vendor/app/resources/assets/js/live/shared/safe.js` |
| `LIVE_BROWSER_URL_PROTOCOL` | BROWSER | `do-not-retry-unchanged` | `vendor/app/resources/assets/js/live/shared/safe.js` |
| `LIVE_CAPABILITY_CLOSED` | CAPABILITY | `restart-or-create-fresh-scope` | `vendor/app/resources/assets/js/live/runtime/LiveCapabilityRegistry.js` |
| `LIVE_CAPABILITY_DUPLICATE` | CAPABILITY | `inspect-source-and-operation-state` | `vendor/app/resources/assets/js/live/runtime/LiveCapabilityRegistry.js` |
| `LIVE_CAPABILITY_LIMIT` | CAPABILITY | `reduce-or-reconfigure` | `vendor/app/resources/assets/js/live/runtime/LiveCapabilityRegistry.js` |
| `LIVE_CAPABILITY_UNKNOWN` | CAPABILITY | `correct-request-or-configuration` | `vendor/app/resources/assets/js/live/runtime/LiveCapabilityRegistry.js` |
| `LIVE_CHECKSUM_MISMATCH` | SECURITY | `inspect-source-and-operation-state` | `vendor/rawnode-live/server/src/server/LiveRuntime.js` |
| `LIVE_CLIENT_ERROR` | CLIENT | `inspect-source-and-operation-state` | `vendor/app/resources/assets/js/live/delivery/LiveOperationJournal.js` |
| `LIVE_COMMAND_ATTRIBUTE_DENIED` | COMMAND | `do-not-retry-unchanged` | `vendor/app/resources/assets/js/live/commands/builtins.js` |
| `LIVE_COMMAND_BATCH_LIMIT` | COMMAND | `reduce-or-reconfigure` | `vendor/app/resources/assets/js/live/commands/LiveCommandExecutor.js` |
| `LIVE_COMMAND_DUPLICATE` | COMMAND | `inspect-source-and-operation-state` | `vendor/app/resources/assets/js/live/commands/LiveCommandRegistry.js` |
| `LIVE_COMMAND_EVENT_INVALID` | COMMAND | `correct-request-or-configuration` | `vendor/app/resources/assets/js/live/commands/builtins.js` |
| `LIVE_COMMAND_EXECUTOR_CLOSED` | COMMAND | `restart-or-create-fresh-scope` | `vendor/app/resources/assets/js/live/commands/LiveCommandExecutor.js` |
| `LIVE_COMMAND_LIMIT` | COMMAND | `reduce-or-reconfigure` | `vendor/app/resources/assets/js/live/commands/LiveCommandRegistry.js` |
| `LIVE_COMMAND_NAME_INVALID` | COMMAND | `correct-request-or-configuration` | `vendor/app/resources/assets/js/live/commands/LiveCommandRegistry.js` |
| `LIVE_COMMAND_NOT_ALLOWED` | COMMAND | `do-not-retry-unchanged` | `vendor/app/resources/assets/js/live/commands/LiveCommandExecutor.js` |
| `LIVE_COMMAND_OWNERSHIP_DENIED` | COMMAND | `do-not-retry-unchanged` | `vendor/app/resources/assets/js/live/commands/LiveCommandExecutor.js` |
| `LIVE_COMMAND_REGISTRY_CLOSED` | COMMAND | `restart-or-create-fresh-scope` | `vendor/app/resources/assets/js/live/commands/LiveCommandRegistry.js` |
| `LIVE_COMMAND_SELECTOR_INVALID` | COMMAND | `correct-request-or-configuration` | `vendor/app/resources/assets/js/live/commands/LiveCommandExecutor.js` |
| `LIVE_COMMAND_TIMEOUT` | COMMAND | `inspect-delivery-before-retry` | `vendor/app/resources/assets/js/live/commands/LiveCommandExecutor.js` |
| `LIVE_COMMAND_UNKNOWN` | COMMAND | `correct-request-or-configuration` | `vendor/app/resources/assets/js/live/commands/LiveCommandExecutor.js` |
| `LIVE_COMPONENT_QUEUE_FULL` | COMPONENT | `reduce-or-reconfigure` | `vendor/rawnode-live/server/src/vnext/delivery/LiveActionScheduler.js` |
| `LIVE_COMPONENT_REQUIRED` | COMPONENT | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/server/LiveRuntime.js` |
| `LIVE_DELIVERY_TRANSITION_INVALID` | OPERATION | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/vnext/delivery/LiveOperationLedger.js` |
| `LIVE_ERROR` | CORE | `inspect-source-and-operation-state` | `vendor/rawnode-live/server/src/server/LiveRuntime.js` |
| `LIVE_EVENT_LIMIT` | COMPONENT | `reduce-or-reconfigure` | `vendor/rawnode-live/server/src/server/LiveRuntime.js` |
| `LIVE_FORM_FIELD_DENIED` | FORM | `do-not-retry-unchanged` | `vendor/app/resources/assets/js/live/forms/LiveFormController.js` |
| `LIVE_FORM_UNKNOWN` | FORM | `correct-request-or-configuration` | `vendor/app/resources/assets/js/live/forms/LiveFormController.js` |
| `LIVE_IDEMPOTENCY_KEY_REUSED` | OPERATION | `reconcile-canonical-state` | `vendor/rawnode-live/server/src/vnext/delivery/LiveOperationLedger.js` |
| `LIVE_LIFECYCLE_CLOSED` | LIFECYCLE | `restart-or-create-fresh-scope` | `vendor/app/resources/assets/js/live/runtime/LiveLifecycleBus.js` |
| `LIVE_LIFECYCLE_LISTENER_LIMIT` | LIFECYCLE | `reduce-or-reconfigure` | `vendor/app/resources/assets/js/live/runtime/LiveLifecycleBus.js` |
| `LIVE_NAV_EXTERNAL_DENIED` | NAV | `do-not-retry-unchanged` | `vendor/rawnode-live/server/src/security/payload.js` |
| `LIVE_NAV_FAILED` | NAV | `inspect-delivery-before-retry` | `vendor/rawnode-live/server/src/server/LiveRuntime.js` |
| `LIVE_NAV_PATH_DENIED` | NAV | `do-not-retry-unchanged` | `vendor/rawnode-live/server/src/security/payload.js` |
| `LIVE_NAV_PATH_INVALID` | NAV | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/security/payload.js` |
| `LIVE_NAV_PAYLOAD_INVALID` | NAV | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/server/LiveRuntime.js` |
| `LIVE_NAV_URL_INVALID` | NAV | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/security/payload.js` |
| `LIVE_NAV_URL_REQUIRED` | NAV | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/security/payload.js` |
| `LIVE_OFFLINE_EXPIRED` | OFFLINE | `inspect-source-and-operation-state` | `vendor/app/resources/assets/js/live/offline/LiveOfflineCoordinator.js` |
| `LIVE_OFFLINE_IDEMPOTENCY_REQUIRED` | OFFLINE | `correct-request-or-configuration` | `vendor/app/resources/assets/js/live/offline/LiveOfflineCoordinator.js` |
| `LIVE_OFFLINE_POLICY_INVALID` | OFFLINE | `correct-request-or-configuration` | `vendor/app/resources/assets/js/live/offline/LiveOfflineCoordinator.js` |
| `LIVE_OFFLINE_REJECTED` | OFFLINE | `inspect-source-and-operation-state` | `vendor/app/resources/assets/js/live/offline/LiveOfflineCoordinator.js` |
| `LIVE_OPERATION_CONFLICT` | OPERATION | `reconcile-canonical-state` | `vendor/rawnode-live/server/src/vnext/delivery/LiveOperationLedger.js` |
| `LIVE_OPERATION_ID_INVALID` | OPERATION | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/vnext/delivery/LiveOperationLedger.js` |
| `LIVE_OPERATION_NOT_ACTIVE` | OPERATION | `inspect-source-and-operation-state` | `vendor/rawnode-live/server/src/server/LiveRuntime.js` |
| `LIVE_OPERATION_NOT_CANCELLABLE` | OPERATION | `inspect-source-and-operation-state` | `vendor/rawnode-live/server/src/server/LiveRuntime.js` |
| `LIVE_OPERATION_NOT_FOUND` | OPERATION | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/vnext/delivery/LiveOperationLedger.js` |
| `LIVE_OPERATION_RESULT_TOO_LARGE` | OPERATION | `reduce-or-reconfigure` | `vendor/rawnode-live/server/src/vnext/delivery/LiveOperationLedger.js` |
| `LIVE_OPTIMISTIC_CLOSED` | OPTIMISTIC | `restart-or-create-fresh-scope` | `vendor/app/resources/assets/js/live/optimistic/LiveOptimisticManager.js` |
| `LIVE_OPTIMISTIC_LIMIT` | OPTIMISTIC | `reduce-or-reconfigure` | `vendor/app/resources/assets/js/live/optimistic/LiveOptimisticManager.js` |
| `LIVE_OPTIMISTIC_ROLLBACK_REQUIRED` | OPTIMISTIC | `correct-request-or-configuration` | `vendor/app/resources/assets/js/live/optimistic/LiveOptimisticManager.js` |
| `LIVE_PACKET_EMPTY` | PACKET | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/protocol/LiveProtocol.js` |
| `LIVE_PACKET_INVALID` | PACKET | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/protocol/LiveProtocol.js` |
| `LIVE_PACKET_TYPE_REQUIRED` | PACKET | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/protocol/LiveProtocol.js` |
| `LIVE_PACKET_TYPE_UNKNOWN` | PACKET | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/server/LiveProtocolRouter.js` |
| `LIVE_PATCH_COMPONENT_UNKNOWN` | PATCH | `correct-request-or-configuration` | `vendor/app/resources/assets/js/live/patches/LivePatchPipeline.js` |
| `LIVE_PATCH_HTML_LIMIT` | PATCH | `reduce-or-reconfigure` | `vendor/app/resources/assets/js/live/patches/LivePatchPipeline.js` |
| `LIVE_PATCH_PIPELINE_CLOSED` | PATCH | `restart-or-create-fresh-scope` | `vendor/app/resources/assets/js/live/patches/LivePatchPipeline.js` |
| `LIVE_PATCH_REVISION_CONFLICT` | PATCH | `reconcile-canonical-state` | `vendor/app/resources/assets/js/live/patches/LivePatchPipeline.js` |
| `LIVE_PATCH_ROOT_REQUIRED` | PATCH | `correct-request-or-configuration` | `vendor/app/resources/assets/js/live/patches/LiveMorphAdapter.js` |
| `LIVE_PATCH_TIMEOUT` | PATCH | `inspect-delivery-before-retry` | `vendor/app/resources/assets/js/live/patches/LivePatchPipeline.js` |
| `LIVE_PATH_INVALID` | SECURITY | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/security/payload.js` |
| `LIVE_PAYLOAD_INVALID` | SECURITY | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/security/payload.js` |
| `LIVE_PAYLOAD_TOO_DEEP` | SECURITY | `reduce-or-reconfigure` | `vendor/rawnode-live/server/src/security/payload.js` |
| `LIVE_PAYLOAD_TOO_LARGE` | SECURITY | `reduce-or-reconfigure` | `vendor/rawnode-live/server/src/security/payload.js` |
| `LIVE_PROTOCOL_ERROR` | PROTOCOL | `inspect-source-and-operation-state` | `vendor/rawnode-live/server/src/protocol/LiveProtocol.js` |
| `LIVE_PROTOCOL_NEGOTIATION_FAILED` | PROTOCOL | `inspect-source-and-operation-state` | `vendor/rawnode-live/server/src/protocol/LiveProtocol.js` |
| `LIVE_PROTOCOL_UNSUPPORTED` | PROTOCOL | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/protocol/LiveProtocol.js` |
| `LIVE_QUEUE_FULL` | SCHEDULER | `reduce-or-reconfigure` | `vendor/rawnode-live/server/src/vnext/delivery/LiveActionScheduler.js` |
| `LIVE_RESUME_SECRET_REQUIRED` | RESUME | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/LiveServiceProvider.js` |
| `LIVE_REVISION_CONFLICT` | STATE | `reconcile-canonical-state` | `vendor/rawnode-live/server/src/server/LiveRuntime.js` |
| `LIVE_ROOM_DENIED` | ROOM | `do-not-retry-unchanged` | `vendor/rawnode-live/server/src/server/LiveRuntime.js` |
| `LIVE_ROOM_INVALID` | ROOM | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/security/payload.js` |
| `LIVE_ROOM_REQUIRED` | ROOM | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/security/payload.js` |
| `LIVE_ROUTER_CLOSED` | PROTOCOL | `restart-or-create-fresh-scope` | `vendor/rawnode-live/server/src/server/LiveProtocolRouter.js` |
| `LIVE_SCHEDULER_CLOSED` | SCHEDULER | `restart-or-create-fresh-scope` | `vendor/rawnode-live/server/src/vnext/delivery/LiveActionScheduler.js` |
| `LIVE_SCHEDULER_ERROR` | SCHEDULER | `inspect-source-and-operation-state` | `vendor/rawnode-live/server/src/vnext/delivery/LiveActionScheduler.js` |
| `LIVE_SECRET_REQUIRED` | SECURITY | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/security/checksum.js` |
| `LIVE_SEND_REJECTED` | TRANSPORT | `inspect-delivery-before-retry` | `reference/browser/live.js` |
| `LIVE_SHUTDOWN` | LIFECYCLE | `terminal` | `vendor/rawnode-live/server/src/server/LiveRuntime.js` |
| `LIVE_STREAM_HTML_INVALID` | STREAM | `correct-request-or-configuration` | `vendor/app/resources/assets/js/live/streams/LiveStreamController.js` |
| `LIVE_STREAM_NAME_REQUIRED` | STREAM | `correct-request-or-configuration` | `vendor/app/resources/assets/js/live/streams/LiveStreamController.js` |
| `LIVE_STREAM_NOT_FOUND` | STREAM | `correct-request-or-configuration` | `vendor/app/resources/assets/js/live/streams/LiveStreamController.js` |
| `LIVE_STREAM_OPERATION_INVALID` | STREAM | `correct-request-or-configuration` | `vendor/app/resources/assets/js/live/streams/LiveStreamController.js` |
| `LIVE_STREAM_OPERATION_LIMIT` | STREAM | `reduce-or-reconfigure` | `vendor/app/resources/assets/js/live/streams/LiveStreamController.js` |
| `LIVE_STREAM_OWNERSHIP_DENIED` | STREAM | `do-not-retry-unchanged` | `vendor/app/resources/assets/js/live/streams/LiveStreamController.js` |
| `LIVE_SYNC_INVALID` | SYNC | `correct-request-or-configuration` | `vendor/rawnode-live/server/src/security/payload.js` |
| `LIVE_SYNC_PATH_TOO_DEEP` | SYNC | `reduce-or-reconfigure` | `vendor/rawnode-live/server/src/security/payload.js` |
| `LIVE_SYNC_PATH_UNSAFE` | SYNC | `do-not-retry-unchanged` | `vendor/rawnode-live/server/src/security/payload.js` |
| `LIVE_SYNC_TOO_MANY_FIELDS` | SYNC | `inspect-source-and-operation-state` | `vendor/rawnode-live/server/src/security/payload.js` |
| `LIVE_UPLOAD_CANCELLED` | UPLOAD | `terminal` | `vendor/app/resources/assets/js/live/uploads/LiveUploadManager.js` |
| `LIVE_UPLOAD_EXTENSION_DENIED` | UPLOAD | `do-not-retry-unchanged` | `vendor/app/resources/assets/js/live/uploads/LiveUploadManager.js` |
| `LIVE_UPLOAD_FILE_COUNT_LIMIT` | UPLOAD | `reduce-or-reconfigure` | `vendor/app/resources/assets/js/live/uploads/LiveUploadManager.js` |
| `LIVE_UPLOAD_FILE_INVALID` | UPLOAD | `correct-request-or-configuration` | `vendor/app/resources/assets/js/live/uploads/LiveUploadManager.js` |
| `LIVE_UPLOAD_FILE_SIZE_LIMIT` | UPLOAD | `reduce-or-reconfigure` | `vendor/app/resources/assets/js/live/uploads/LiveUploadManager.js` |
| `LIVE_UPLOAD_FILES_REQUIRED` | UPLOAD | `correct-request-or-configuration` | `vendor/app/resources/assets/js/live/uploads/LiveUploadManager.js` |
| `LIVE_UPLOAD_FINALIZE_FAILED` | UPLOAD | `inspect-delivery-before-retry` | `vendor/app/resources/assets/js/live/uploads/LiveUploadManager.js` |
| `LIVE_UPLOAD_GRANT_INVALID` | UPLOAD | `correct-request-or-configuration` | `vendor/app/resources/assets/js/live/uploads/LiveUploadManager.js` |
| `LIVE_UPLOAD_MANAGER_CLOSED` | UPLOAD | `restart-or-create-fresh-scope` | `vendor/app/resources/assets/js/live/uploads/LiveUploadManager.js` |
| `LIVE_UPLOAD_NEGOTIATE_FAILED` | UPLOAD | `inspect-delivery-before-retry` | `vendor/app/resources/assets/js/live/uploads/LiveUploadManager.js` |
| `LIVE_UPLOAD_NEGOTIATE_TIMEOUT` | UPLOAD | `inspect-delivery-before-retry` | `vendor/app/resources/assets/js/live/uploads/LiveUploadManager.js` |
| `LIVE_UPLOAD_NETWORK_ERROR` | UPLOAD | `inspect-delivery-before-retry` | `vendor/app/resources/assets/js/live/uploads/LiveUploadManager.js` |
| `LIVE_UPLOAD_TRANSFER_FAILED` | UPLOAD | `inspect-delivery-before-retry` | `vendor/app/resources/assets/js/live/uploads/LiveUploadManager.js` |
| `LIVE_UPLOAD_TYPE_DENIED` | UPLOAD | `do-not-retry-unchanged` | `vendor/app/resources/assets/js/live/uploads/LiveUploadManager.js` |
| `LIVE_UPLOAD_URL_REQUIRED` | UPLOAD | `correct-request-or-configuration` | `vendor/app/resources/assets/js/live/uploads/LiveUploadManager.js` |

## Application extension codes

The cookbook enterprise middleware uses application-level codes such as `LIVE_AUTH_REQUIRED`, `LIVE_ABILITY_DENIED`, and `LIVE_TENANT_REQUIRED`. They are not part of the 134-code core/browser inventory above; they are explicitly defined by the example middleware and must remain server-enforced.

## Logging and redaction

Log the code, operation ID, component identity, tenant scope, delivery state, and bounded diagnostic metadata. Do not log snapshots, secrets, raw authorization headers, cookies, upload grants, or unredacted user payloads.
