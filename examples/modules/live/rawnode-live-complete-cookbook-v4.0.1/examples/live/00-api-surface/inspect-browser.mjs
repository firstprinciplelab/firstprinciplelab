'use strict';
import * as Browser from '#rawnode-live/browser';
const required = [
  'LiveBrowserControlPlane','LiveLifecycleBus','LiveCapabilityRegistry','LiveComponentScope','LiveOwnershipRegistry',
  'LiveComponentGraph','LiveDomState','LiveTransitionCoordinator','LiveMorphAdapter','LivePatchPipeline',
  'LiveReactiveAdapter','LiveCommandRegistry','LiveCommandExecutor','LiveRequestBundler','LiveStreamController',
  'LiveOptimisticManager','LiveOfflineCoordinator','LiveTabCoordinator','LiveFormController','LiveUploadManager',
  'LiveBrowserDiagnostics','RAWNODE_LIVE_BROWSER_VERSION',
];
const missing = required.filter((name) => !(name in Browser));
if (missing.length) throw new Error(`Missing browser exports: ${missing.join(', ')}`);
process.stdout.write(`${JSON.stringify({ ok: true, version: Browser.RAWNODE_LIVE_BROWSER_VERSION, exports: Object.keys(Browser).sort() }, null, 2)}
`);
