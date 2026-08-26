import { SecureTcpClient } from 'rawnode-tcp/secure-client';
import { SecureHybridServer } from 'rawnode-tcp/secure-hybrid';
import { DuplexStreamAdapter } from 'rawnode-tcp/stream-adapter';
import { RpcClient } from 'rawnode-tcp/rpc';
import { MemoryBudget, WriteQueue } from 'rawnode-tcp/flow';
import { RequestScope, tcpAsyncContext } from 'rawnode-tcp/runtime';
import { ProxyProtocolParser } from 'rawnode-tcp/core';
import { MetricsRegistry } from 'rawnode-tcp/observability';
import { runCli } from 'rawnode-tcp/console';
import { MessageParser } from 'rawnode-tcp/legacy';

const secure = new SecureTcpClient('127.0.0.1', 443, { tls: { rejectUnauthorized: false } });
void secure;
const rpc = new RpcClient('127.0.0.1', 7070);
void rpc.get('/health');
const budget = new MemoryBudget({ maxBytes: 1024 });
budget.reserve(10);
const queue: WriteQueue | null = null;
void queue;
const scope = new RequestScope(null, { foo: 'bar' });
const value: string = scope.resolve('foo');
void value;
void tcpAsyncContext.get();
const proxy = new ProxyProtocolParser({ allowV2: true });
void proxy.parse(new Uint8Array());
const metrics = new MetricsRegistry();
metrics.inc('requests');
void metrics.toPrometheus();
void runCli(['protocol']);
const parser = new MessageParser(() => undefined);
parser.parse(new Uint8Array());

const secureHybridType: typeof SecureHybridServer = SecureHybridServer;
void secureHybridType;

const adapterType: typeof DuplexStreamAdapter = DuplexStreamAdapter;
void adapterType;
