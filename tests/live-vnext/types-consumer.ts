import {
  LIVE_PROTOCOL_VERSION,
  LiveActionScheduler,
  LiveOperationLedger,
  LiveResumeRegistry,
  LiveRuntime,
  type LiveDeliveryState,
} from 'rawnode/live';
import { LiveClientTransport } from 'rawnode/live/client';
import { negotiateLiveProtocol } from 'rawnode/live/protocol';
import { LiveBrowserControlPlane, type LiveOfflinePolicy } from 'rawnode/live/browser';
import { LivePropsResolver, prop, type LiveResolvedProps } from 'rawnode/live/props';
import { LiveComponentTreeRegistry, type LiveTreeRenderResult } from 'rawnode/live/tree';

const version: 3 = LIVE_PROTOCOL_VERSION;
const state: LiveDeliveryState = 'outcomeUnknown';
const ledger = new LiveOperationLedger({ maxEntries: 16 });
const scheduler = new LiveActionScheduler({ maxConcurrent: 2 });
const resume = new LiveResumeRegistry({ secret: 'test-only-secret-with-sufficient-length' });
const runtime: LiveRuntime | null = null;
const negotiation = negotiateLiveProtocol({ versions: [3, 2] });
const Client: typeof LiveClientTransport = LiveClientTransport;
const Browser: typeof LiveBrowserControlPlane = LiveBrowserControlPlane;
const offlinePolicy: LiveOfflinePolicy = 'optimistic-and-queue';
const propsResolver = new LivePropsResolver({ unknown: 'error' });
const propDefinition = prop('string').required().immutable();
const tree = new LiveComponentTreeRegistry({ maxDepth: 16 });
const propsResult: LiveResolvedProps | null = null;
const treeResult: LiveTreeRenderResult | null = null;

void version;
void state;
void ledger;
void scheduler;
void resume;
void runtime;
void negotiation;
void Client;

void Browser;
void offlinePolicy;
void propsResolver;
void propDefinition;
void tree;
void propsResult;
void treeResult;
