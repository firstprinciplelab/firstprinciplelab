export type LiveClientDeliveryState =
  | 'notAdmitted'
  | 'queued'
  | 'sent'
  | 'written'
  | 'possiblyExecuted'
  | 'accepted'
  | 'acknowledged'
  | 'rejected'
  | 'superseded'
  | 'cancelled'
  | 'outcomeUnknown';

export const LIVE_CLIENT_PROTOCOL_VERSION: 3;
export const LIVE_CLIENT_SUPPORTED_VERSIONS: readonly [3, 2, 1];
export const LIVE_CLIENT_CAPABILITIES: readonly string[];
export const LIVE_CLIENT_DELIVERY_STATE: Readonly<Record<string, LiveClientDeliveryState>>;

export function createOperationId(prefix?: string): string;
export function helloPayload(options?: {
  clientVersion?: string;
  supportedVersions?: readonly number[];
  capabilities?: readonly string[];
  resumeToken?: string | null;
  pendingOperationIds?: readonly string[];
  tabId?: string;
}): Readonly<Record<string, unknown>>;
export function normalizeLiveInbound(packet: unknown): Readonly<{
  type: string;
  payload: unknown;
  meta: Readonly<Record<string, unknown>>;
}> | null;
export function tabIdentity(): string;
