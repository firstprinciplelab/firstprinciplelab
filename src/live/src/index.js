'use strict';

export { LiveRuntime } from './server/LiveRuntime.js';
export { LiveProtocolRouter } from './server/LiveProtocolRouter.js';
export { LiveConnection } from './server/LiveConnection.js';
export { default as LiveServiceProvider } from './LiveServiceProvider.js';

export { LiveComponent } from './components/LiveComponent.js';
export { ComponentRegistry } from './components/ComponentRegistry.js';
export {
  LivePropError,
  LivePropDefinition,
  LivePropsResolver,
  prop,
  livePropsRevision,
} from './components/LiveProps.js';
export {
  LIVE_TREE_NODE_STATUS,
  LiveTreeError,
  LiveComponentTreeRegistry,
  LiveTreeRenderSession,
} from './components/LiveComponentTreeRegistry.js';
export * from './views/index.js';

export { signChecksum, verifyChecksum } from './security/checksum.js';

export async function createLive(app, options = {}) {
  const { LiveRuntime } = await import('./server/LiveRuntime.js');
  const { LiveProtocolRouter } = await import('./server/LiveProtocolRouter.js');
  const runtime = new LiveRuntime(app, options);
  const router = new LiveProtocolRouter(runtime, { logger: options.logger || console });
  return { runtime, router };
}

export {
  LIVE_PROTOCOL_VERSION,
  LIVE_PROTOCOL_MIN_VERSION,
  LIVE_PROTOCOL_SUPPORTED_VERSIONS,
  LIVE_DELIVERY_STATE,
  LIVE_CAPABILITY,
  LIVE_PACKET,
  LiveProtocolError,
  encodeLivePacket,
  tupleLivePacket,
  normalizeLivePacket,
  normalizePacketType,
  normalizeCapabilities,
  assertSupportedProtocol,
  negotiateLiveProtocol,
  protocolManifest,
} from './protocol/LiveProtocol.js';
export { LiveMetrics } from './server/LiveMetrics.js';
export { LiveRoomPolicy } from './server/LiveRoomPolicy.js';
export { LiveStateStore, MemoryLiveStateStore, RedisLiveStateStore } from './server/LiveStateStore.js';
export { action, LiveActionDefinition, resolveLiveAction } from './components/ActionPolicy.js';
export { LiveForm, form } from './components/LiveForm.js';
export {
  signSnapshot,
  verifySnapshot,
  createSnapshot,
  checksumContract,
  normalizeKeyRing,
  assertLiveSecretConfigured,
} from './security/checksum.js';
export { LiveDoctorCommand } from './console/LiveDoctorCommand.js';
export { LiveCluster } from './server/LiveCluster.js';
export { LivePageRenderer, createLivePageRenderer } from './pages/LivePageRenderer.js';
export { LivePageDoctorCommand } from './console/LivePageDoctorCommand.js';
export { LivePageInstallCommand } from './console/LivePageInstallCommand.js';
export { LiveViewDoctorCommand } from './console/LiveViewDoctorCommand.js';
export { MakeLiveMarkdownCommand } from './console/MakeLiveMarkdownCommand.js';
export * from './vnext/index.js';
