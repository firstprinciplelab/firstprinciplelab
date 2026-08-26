export type LiveProtocolVersion = 1 | 2 | 3;
export type LiveDeliveryState =
  | 'notAdmitted' | 'queued' | 'sent' | 'written' | 'possiblyExecuted'
  | 'accepted' | 'acknowledged' | 'rejected' | 'superseded'
  | 'cancelled' | 'outcomeUnknown';

export interface LiveProtocolPacket<T = unknown> {
  v: LiveProtocolVersion;
  id: string;
  type: string;
  payload: T;
  meta: Readonly<Record<string, unknown>>;
}

export interface LiveProtocolNegotiation {
  version: LiveProtocolVersion;
  supportedVersions: readonly LiveProtocolVersion[];
  capabilities: readonly string[];
  downgraded: boolean;
}

export const LIVE_PROTOCOL_VERSION: 3;
export const LIVE_PROTOCOL_MIN_VERSION: 1;
export const LIVE_PROTOCOL_SUPPORTED_VERSIONS: readonly [3, 2, 1];
export const LIVE_DELIVERY_STATE: Readonly<Record<string, LiveDeliveryState>>;
export const LIVE_CAPABILITY: Readonly<Record<string, string>>;
export const LIVE_PACKET: Readonly<Record<string, string>>;

export class LiveProtocolError extends Error {
  code: string;
  status: number;
  details: unknown;
}

export function packetId(prefix?: string): string;
export function normalizePacketType(type: unknown): string;
export function normalizeCapabilities(value: unknown): string[];
export function encodeLivePacket<T = unknown>(type: string, payload?: T, meta?: Record<string, unknown>): LiveProtocolPacket<T>;
export function tupleLivePacket<T = unknown>(type: string, payload?: T): [string, T];
export function normalizeLivePacket<T = unknown>(input: unknown, options?: {
  maxBytes?: number;
  transport?: string | null;
}): LiveProtocolPacket<T>;
export function assertSupportedProtocol(packet: Pick<LiveProtocolPacket, 'v'>, options?: {
  minVersion?: number;
  maxVersion?: number;
}): true;
export function negotiateLiveProtocol(request?: Record<string, unknown>, options?: {
  supportedVersions?: number[];
  capabilities?: string[];
}): LiveProtocolNegotiation;
export function protocolManifest(options?: Record<string, unknown>): Readonly<Record<string, unknown>>;
