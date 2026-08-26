'use strict';

export const DeliveryState = Object.freeze({
  NOT_ADMITTED: 'notAdmitted',
  QUEUED: 'queued',
  CONNECTING: 'connecting',
  HEADERS_WRITTEN: 'headersWritten',
  BODY_PARTIALLY_WRITTEN: 'bodyPartiallyWritten',
  BODY_WRITTEN: 'bodyWritten',
  RESPONSE_HEADERS: 'responseHeaders',
  ACKNOWLEDGED: 'acknowledged',
  OUTCOME_UNKNOWN: 'outcomeUnknown',
});

export function bodyMayHaveExecuted(state) {
  return [DeliveryState.BODY_PARTIALLY_WRITTEN, DeliveryState.BODY_WRITTEN, DeliveryState.RESPONSE_HEADERS, DeliveryState.ACKNOWLEDGED, DeliveryState.OUTCOME_UNKNOWN].includes(state);
}
