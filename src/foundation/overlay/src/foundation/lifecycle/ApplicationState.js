'use strict';

export const APPLICATION_STATES = Object.freeze({
  CREATED: 'created',
  DISCOVERING: 'discovering',
  REGISTERING: 'registering',
  INITIALIZING: 'initializing',
  BOOTING: 'booting',
  READY: 'ready',
  FAILED: 'failed',
  STOPPING: 'stopping',
  STOPPED: 'stopped',
});

export const PROVIDER_STATES = Object.freeze({
  DECLARED: 'declared',
  DORMANT: 'dormant',
  REGISTERING: 'registering',
  REGISTERED: 'registered',
  INITIALIZING: 'initializing',
  INITIALIZED: 'initialized',
  BOOTING: 'booting',
  READY: 'ready',
  STOPPING: 'stopping',
  STOPPED: 'stopped',
  FAILED: 'failed',
});
