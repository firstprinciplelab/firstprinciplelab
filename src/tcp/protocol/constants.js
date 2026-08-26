'use strict';

export const PROTOCOL_VERSION = Object.freeze({ V1: 1, V2: 2, V3: 3 });
export const PROTOCOL_NAME = 'rawnode-tcp';
export const CONTROL_TYPE = Object.freeze({
  HELLO: 'hello', HELLO_ACK: 'hello_ack', PING: 'ping', PONG: 'pong',
  DRAINING: 'server_draining', CANCEL: 'cancel', ERROR: 'error', RESUME: 'resume',
});
export const CAPABILITY = Object.freeze({
  TYPED_COMPRESSION: 'typed-compression', V3: 'v3', CANCELLATION: 'cancellation',
  DEADLINES: 'deadlines', STREAMS: 'streams', CODECS: 'codecs', HEARTBEAT: 'heartbeat',
});
