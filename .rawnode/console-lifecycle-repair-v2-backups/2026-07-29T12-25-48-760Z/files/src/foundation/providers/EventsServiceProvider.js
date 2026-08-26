'use strict';

// Compatibility entrypoint. Keep one canonical lifecycle-aware implementation.
export {
  EventServiceProvider,
  EventsServiceProvider,
  RawNodeEventsServiceProvider,
  default,
} from './EventServiceProvider.js';
