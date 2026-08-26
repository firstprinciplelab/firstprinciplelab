'use strict';

export default function DebugAnyEvent(eventName, ...args) {
  // Keep this cheap: this runs for EVERY event if enabled.
  // Use only for dev / debugging.
  if (eventName?.startsWith?.('internal:')) return;
  console.log('[AnyEvent]', eventName, args.length);
}
