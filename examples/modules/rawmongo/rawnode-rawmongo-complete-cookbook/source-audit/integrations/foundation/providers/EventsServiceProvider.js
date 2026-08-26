'use strict';

// Compatibility entrypoint. Keep one canonical lifecycle-aware implementation
// while preserving every historical named export from this module.
export {
  EventServiceProvider,
  EventsProviderStatusCommand,
  EventsServiceProvider,
  RawNodeEventsManager,
  RawNodeEventsServiceProvider,
  normalizeEventsProviderSettings,
  default,
} from './EventServiceProvider.js';
