'use strict';

// Compatibility exports retained exactly.
import RawNodeServer from './core/Server.js';
import SecureRawNodeServer from './core/SecureServer.js';
import SocketSkin from './skins/socket/Protocol.js';
import ExpressSkin from './skins/express/index.js';
import { startCluster } from './core/Cluster.js';

export { RawNodeServer, SecureRawNodeServer, SocketSkin, ExpressSkin, startCluster };
export default RawNodeServer;

// Additive enterprise surface.
export { default as BaseRawNodeServer } from './core/BaseServer.js';
export { default as HybridServer } from './core/HybridServer.js';
export { default as SecureHybridServer } from './core/SecureHybridServer.js';
export { SERVER_STATE } from './core/ServerState.js';
export { ConnectionRegistry } from './core/ConnectionRegistry.js';
export { AdmissionController } from './core/AdmissionController.js';
export { DrainController } from './core/DrainController.js';
export { HeartbeatManager } from './core/HeartbeatManager.js';
export { ProxyProtocolParser } from './core/ProxyProtocolParser.js';
export { ProtocolClassifier } from './core/ProtocolClassifier.js';
export { TlsContextManager } from './core/TlsContextManager.js';
export { TlsSessionCache } from './core/TlsSessionCache.js';
export { DuplexStreamAdapter } from './core/DuplexStreamAdapter.js';

export { default as TcpClient, CLIENT_STATE, ReconnectPolicy, ClientAckManager } from './client/index.js';
export { SecureTcpClient } from './client/SecureTcpClient.js';
export { RpcClient } from './client/RpcClient.js';

export * from './skins/socket/index.js';
export * from './skins/express/index.js';
export * from './protocol/index.js';
export * from './cluster/index.js';
export * from './config/index.js';
export * from './errors/index.js';
export * from './flow/index.js';
export * from './runtime/index.js';
export * from './security/index.js';
export * from './observability/index.js';
export * from './integrations/index.js';
export * from './testing/index.js';
export * from './contracts/index.js';
export { FRAME_TYPE, HEADER_SIZE, frameMessage, unframe } from './utils/Framer.js';
export { FrameParser } from './utils/FrameParser.js';
export { WriteQueue } from './utils/WriteQueue.js';
export { COMPRESSION_ALGO, compress, decompress, shouldCompress } from './utils/Compression.js';
export { MessageParser } from './client/framer.js';
