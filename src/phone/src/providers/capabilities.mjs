'use strict';

export const PROVIDER_CAPABILITIES = Object.freeze({
  SMS: 'sms',
  MMS: 'mms',
  UNICODE: 'unicode',
  DELIVERY_RECEIPTS: 'delivery-receipts',
  INBOUND: 'inbound',
  SENDER_ID: 'sender-id',
  IDEMPOTENCY: 'idempotency',
});

export function requiredCapabilities(message) {
  const required = [PROVIDER_CAPABILITIES.SMS];
  if (message.mediaUrls?.length) required.push(PROVIDER_CAPABILITIES.MMS);
  if (message.encoding === 'ucs-2') required.push(PROVIDER_CAPABILITIES.UNICODE);
  if (message.callbackUrl) required.push(PROVIDER_CAPABILITIES.DELIVERY_RECEIPTS);
  return required;
}
