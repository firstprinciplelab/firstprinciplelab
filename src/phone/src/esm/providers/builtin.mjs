
'use strict';

import { URLSearchParams } from 'node:url';
import { BaseProvider } from './BaseProvider.mjs';
import { MessageResult, DELIVERY_STATUS } from '../message/MessageResult.mjs';
import { ProviderError } from '../errors/PhoneError.mjs';
import { SignatureVerifier, requestHeader, requestRawBody, requestUrl } from '../webhooks/SignatureVerifier.mjs';

function endpoint(configured, fallback) {
  const value = configured || fallback;
  return value instanceof URL ? value : new URL(String(value));
}
function appendForm(params, name, value) {
  if (value == null) return;
  if (Array.isArray(value)) for (const item of value) params.append(name, String(item));
  else params.append(name, String(value));
}
function jsonResult(provider, response, message, raw, id) {
  return new MessageResult({
    messageId: message.id, providerMessageId: id || provider.extractMessageId(raw), provider: provider.name,
    status: DELIVERY_STATUS.ACCEPTED, raw, segments: message.segments, encoding: message.encoding,
    metadata: { statusCode: response.statusCode, durationMs: response.durationMs },
  });
}
function receipt(provider, raw, fields = {}) {
  return {
    provider,
    providerMessageId: fields.providerMessageId ?? raw.messageId ?? raw.id ?? null,
    messageId: fields.messageId ?? raw.clientReference ?? raw.reference ?? null,
    status: fields.status ?? raw.status ?? 'accepted',
    receiptId: fields.receiptId ?? raw.eventId ?? raw.idempotencyKey ?? null,
    metadata: raw,
  };
}
function inbound(provider, raw, fields = {}) {
  return {
    provider,
    providerMessageId: fields.providerMessageId ?? raw.messageId ?? raw.id ?? null,
    from: fields.from ?? raw.from ?? null,
    to: fields.to ?? raw.to ?? null,
    body: fields.body ?? raw.body ?? raw.text ?? '',
    mediaUrls: fields.mediaUrls ?? raw.mediaUrls ?? raw.media ?? [],
    receivedAt: fields.receivedAt ?? raw.timestamp ?? Date.now(),
    metadata: raw,
  };
}

export class TwilioProvider extends BaseProvider {
  static providerName = 'twilio';
  static requiredConfig = ['accountSid', 'authToken', 'fromNumber'];
  static capabilitySet = Object.freeze(['sms', 'mms', 'unicode', 'receipts', 'inbound']);
  buildRequest(message) {
    const target = endpoint(this.config.endpoint, `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(this.config.accountSid)}/Messages.json`);
    const form = new URLSearchParams();
    appendForm(form, 'To', message.to[0]); appendForm(form, 'From', message.from || this.config.fromNumber); appendForm(form, 'Body', message.body);
    appendForm(form, 'MediaUrl', message.mediaUrls); appendForm(form, 'StatusCallback', message.callbackUrl || this.config.statusCallback);
    appendForm(form, 'ApplicationSid', message.providerOptions?.twilio?.applicationSid);
    return { url: target, method: 'POST', auth: `${this.config.accountSid}:${this.config.authToken}`, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString() };
  }
  async parseResponse(response, message) { const raw = response.json(null); if (!raw) throw new ProviderError('Twilio returned an invalid JSON response', { provider: this.name, code: 'PHONE_PROVIDER_PARSE_ERROR', retryable: false }); return jsonResult(this, response, message, raw, raw.sid); }
  async verifyWebhook(request) {
    const signature = requestHeader(request, 'x-twilio-signature'); const url = requestUrl(request, this.config.webhookUrl); const rawBody = requestRawBody(request);
    const contentType = requestHeader(request, 'content-type') || '';
    if (/application\/json/i.test(contentType)) return SignatureVerifier.twilioJson({ authToken: this.config.authToken, url, rawBody, signature });
    return SignatureVerifier.twilio({ authToken: this.config.authToken, url, params: request?.body || {}, signature });
  }
  async normalizeReceipt(raw = {}) { return receipt(this.name, raw, { providerMessageId: raw.MessageSid, messageId: raw.clientReference, status: raw.MessageStatus, receiptId: raw.EventSid }); }
  async normalizeInbound(raw = {}) {
    const mediaUrls = []; const count = Number(raw.NumMedia || 0); for (let index = 0; index < count; index++) if (raw[`MediaUrl${index}`]) mediaUrls.push(raw[`MediaUrl${index}`]);
    return inbound(this.name, raw, { providerMessageId: raw.MessageSid, from: raw.From, to: raw.To, body: raw.Body, mediaUrls });
  }
}

export class VonageProvider extends BaseProvider {
  static providerName = 'vonage'; static aliases = Object.freeze(['nexmo']); static requiredConfig = ['apiKey', 'apiSecret', 'fromNumber']; static capabilitySet = Object.freeze(['sms', 'unicode', 'receipts', 'inbound']);
  buildRequest(message) {
    const target = endpoint(this.config.endpoint, 'https://rest.nexmo.com/sms/json'); const form = new URLSearchParams();
    appendForm(form, 'api_key', this.config.apiKey); appendForm(form, 'api_secret', this.config.apiSecret); appendForm(form, 'to', message.to[0]); appendForm(form, 'from', message.from || this.config.fromNumber); appendForm(form, 'text', message.body);
    if (message.isUnicode) appendForm(form, 'type', 'unicode'); appendForm(form, 'callback', message.callbackUrl || this.config.statusCallback); appendForm(form, 'client-ref', message.clientReference);
    return { url: target, method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString() };
  }
  async parseResponse(response, message) { const raw = response.json(null); const item = raw?.messages?.[0]; if (!raw || !item) throw new ProviderError('Vonage returned an invalid response', { provider: this.name, code: 'PHONE_PROVIDER_PARSE_ERROR' }); if (String(item.status) !== '0') { const retryable = ['1', '5', '9', '10', '11', '12', '14', '15', '22', '29'].includes(String(item.status)); throw new ProviderError(`Vonage rejected the message: ${item['error-text'] || `status ${item.status}`}`, { provider: this.name, providerCode: String(item.status), retryable, status: retryable ? 503 : 422 }); } return jsonResult(this, response, message, raw, item['message-id']); }
  async normalizeReceipt(raw = {}) { return receipt(this.name, raw, { providerMessageId: raw.messageId || raw['message-id'], messageId: raw['client-ref'], status: raw.status, receiptId: raw.messageId }); }
  async normalizeInbound(raw = {}) { return inbound(this.name, raw, { providerMessageId: raw.messageId, from: raw.msisdn, to: raw.to, body: raw.text }); }
}

export class BandwidthProvider extends BaseProvider {
  static providerName = 'bandwidth'; static requiredConfig = ['apiToken', 'apiSecret', 'userId', 'fromNumber']; static capabilitySet = Object.freeze(['sms', 'mms', 'unicode', 'receipts', 'inbound']);
  buildRequest(message) {
    const target = endpoint(this.config.endpoint, `https://messaging.bandwidth.com/api/v2/users/${encodeURIComponent(this.config.userId)}/messages`);
    const raw = { from: message.from || this.config.fromNumber, to: message.to, text: message.body }; if (message.mediaUrls.length) raw.media = [...message.mediaUrls]; if (message.callbackUrl || this.config.applicationId) raw.applicationId = message.providerOptions?.bandwidth?.applicationId || this.config.applicationId; if (message.clientReference) raw.tag = message.clientReference;
    return { url: target, method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Basic ${Buffer.from(`${this.config.apiToken}:${this.config.apiSecret}`).toString('base64')}` }, body: JSON.stringify(raw) };
  }
  async parseResponse(response, message) { const raw = response.json(response.text() || {}); return jsonResult(this, response, message, raw, raw?.id); }
  async verifyWebhook(request) { if (!this.config.webhookSecret) return super.verifyWebhook(request); return SignatureVerifier.hmac({ secret: this.config.webhookSecret, payload: requestRawBody(request), signature: requestHeader(request, 'x-bandwidth-signature-sha-256'), signatureEncoding: 'base64' }); }
  _event(raw) { return Array.isArray(raw) ? raw[0] || {} : raw; }
  async normalizeReceipt(raw = {}) { const event = this._event(raw); const message = event.message || event; return receipt(this.name, event, { providerMessageId: message.id, messageId: message.tag, status: event.type || event.status, receiptId: event.id }); }
  async normalizeInbound(raw = {}) { const event = this._event(raw); const message = event.message || event; return inbound(this.name, event, { providerMessageId: message.id, from: message.from, to: Array.isArray(message.to) ? message.to[0] : message.to, body: message.text, mediaUrls: message.media }); }
}

export class PlivoProvider extends BaseProvider {
  static providerName = 'plivo'; static requiredConfig = ['authId', 'authToken', 'fromNumber']; static capabilitySet = Object.freeze(['sms', 'mms', 'unicode', 'receipts', 'inbound']);
  buildRequest(message) { const target = endpoint(this.config.endpoint, `https://api.plivo.com/v1/Account/${encodeURIComponent(this.config.authId)}/Message/`); const raw = { src: message.from || this.config.fromNumber, dst: message.to.join('<'), text: message.body }; if (message.callbackUrl || this.config.statusCallback) raw.url = message.callbackUrl || this.config.statusCallback; if (message.mediaUrls.length) raw.media_urls = [...message.mediaUrls]; return { url: target, method: 'POST', auth: `${this.config.authId}:${this.config.authToken}`, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(raw) }; }
  async parseResponse(response, message) { const raw = response.json(null); if (!raw) throw new ProviderError('Plivo returned an invalid JSON response', { provider: this.name }); return jsonResult(this, response, message, raw, raw.message_uuid?.[0]); }
  async normalizeReceipt(raw = {}) { return receipt(this.name, raw, { providerMessageId: raw.MessageUUID || raw.message_uuid, messageId: raw.ParentMessageUUID, status: raw.Status || raw.MessageState, receiptId: raw.MessageUUID }); }
  async normalizeInbound(raw = {}) { return inbound(this.name, raw, { providerMessageId: raw.MessageUUID, from: raw.From, to: raw.To, body: raw.Text }); }
}

export class InfobipProvider extends BaseProvider {
  static providerName = 'infobip'; static requiredConfig = ['apiKey', 'baseUrl', 'fromNumber']; static capabilitySet = Object.freeze(['sms', 'unicode', 'receipts', 'inbound']);
  buildRequest(message) { const base = /^https?:\/\//i.test(this.config.baseUrl) ? this.config.baseUrl : `https://${this.config.baseUrl}`; const target = endpoint(this.config.endpoint, new URL('/sms/2/text/advanced', base)); const raw = { messages: message.to.map((recipient) => ({ from: message.from || this.config.fromNumber, destinations: [{ to: recipient }], text: message.body, notifyUrl: message.callbackUrl || this.config.statusCallback, callbackData: message.clientReference })) }; return { url: target, method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `App ${this.config.apiKey}` }, body: JSON.stringify(raw) }; }
  async parseResponse(response, message) { const raw = response.json(null); const item = raw?.messages?.[0]; if (!raw || !item) throw new ProviderError('Infobip returned an invalid response', { provider: this.name }); const group = String(item.status?.groupName || '').toUpperCase(); if (group && !['PENDING', 'DELIVERED'].includes(group)) throw new ProviderError(`Infobip rejected the message: ${item.status?.description || group}`, { provider: this.name, providerCode: item.status?.id, retryable: group === 'PENDING' }); return jsonResult(this, response, message, raw, item.messageId); }
  _result(raw) { return raw.results?.[0] || raw.messages?.[0] || raw; }
  async normalizeReceipt(raw = {}) { const item = this._result(raw); return receipt(this.name, raw, { providerMessageId: item.messageId, messageId: item.callbackData, status: item.status?.groupName || item.status?.name || item.status, receiptId: item.messageId }); }
  async normalizeInbound(raw = {}) { const item = this._result(raw); return inbound(this.name, raw, { providerMessageId: item.messageId, from: item.from, to: item.to, body: item.cleanText || item.text }); }
}

export class TelnyxProvider extends BaseProvider {
  static providerName = 'telnyx'; static requiredConfig = ['apiKey', 'fromNumber']; static capabilitySet = Object.freeze(['sms', 'mms', 'unicode', 'receipts', 'inbound', 'idempotency']);
  buildRequest(message) { const target = endpoint(this.config.endpoint, 'https://api.telnyx.com/v2/messages'); const raw = { from: message.from || this.config.fromNumber, to: message.to[0], text: message.body }; if (message.mediaUrls.length) raw.media_urls = [...message.mediaUrls]; if (message.callbackUrl || this.config.webhookUrl) raw.webhook_url = message.callbackUrl || this.config.webhookUrl; if (message.clientReference) raw.client_state = Buffer.from(String(message.clientReference)).toString('base64'); const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${this.config.apiKey}` }; if (message.idempotencyKey) headers['Idempotency-Key'] = message.idempotencyKey; return { url: target, method: 'POST', headers, body: JSON.stringify(raw) }; }
  async parseResponse(response, message) { const raw = response.json(null); if (!raw?.data) throw new ProviderError('Telnyx returned an invalid response', { provider: this.name }); return jsonResult(this, response, message, raw, raw.data.id); }
  async verifyWebhook(request) { const timestamp = requestHeader(request, 'telnyx-timestamp'); const signature = requestHeader(request, 'telnyx-signature-ed25519'); const rawBody = requestRawBody(request); const verified = SignatureVerifier.telnyx({ publicKey: this.config.publicKey, timestamp, rawBody, signature }); return verified && this.replayGuard.check({ signature, timestamp, payload: rawBody }); }
  _payload(raw) { return raw.data?.payload || raw.payload || raw; }
  async normalizeReceipt(raw = {}) { const payload = this._payload(raw); return receipt(this.name, raw, { providerMessageId: payload.id, messageId: payload.client_state ? Buffer.from(payload.client_state, 'base64').toString() : null, status: raw.data?.event_type || raw.event_type || payload.to?.[0]?.status, receiptId: raw.data?.id || raw.id }); }
  async normalizeInbound(raw = {}) { const payload = this._payload(raw); return inbound(this.name, raw, { providerMessageId: payload.id, from: payload.from?.phone_number || payload.from, to: payload.to?.[0]?.phone_number || payload.to?.[0] || payload.to, body: payload.text, mediaUrls: payload.media }); }
}

export class MessageBirdProvider extends BaseProvider {
  static providerName = 'message-bird'; static aliases = Object.freeze(['messagebird']); static requiredConfig = ['accessKey', 'fromNumber']; static capabilitySet = Object.freeze(['sms', 'unicode', 'receipts', 'inbound']);
  buildRequest(message) { const target = endpoint(this.config.endpoint, 'https://rest.messagebird.com/messages'); const form = new URLSearchParams(); appendForm(form, 'originator', message.from || this.config.fromNumber); appendForm(form, 'recipients', message.to.join(',')); appendForm(form, 'body', message.body); appendForm(form, 'reference', message.clientReference); appendForm(form, 'reportUrl', message.callbackUrl || this.config.statusCallback); if (message.isUnicode) appendForm(form, 'type', 'unicode'); return { url: target, method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `AccessKey ${this.config.accessKey}` }, body: form.toString() }; }
  async parseResponse(response, message) { const raw = response.json(null); if (!raw) throw new ProviderError('MessageBird returned an invalid response', { provider: this.name }); return jsonResult(this, response, message, raw, raw.id); }
  async verifyWebhook(request) { if (typeof this.config.webhookVerifier === 'function') return this.config.webhookVerifier(request, this); return super.verifyWebhook(request); }
  async normalizeReceipt(raw = {}) { return receipt(this.name, raw, { providerMessageId: raw.id, messageId: raw.reference, status: raw.status, receiptId: raw.id }); }
  async normalizeInbound(raw = {}) { return inbound(this.name, raw, { providerMessageId: raw.id, from: raw.originator, to: raw.recipient, body: raw.body }); }
}

export class LogProvider extends BaseProvider {
  static providerName = 'log'; static requiredConfig = []; static capabilitySet = Object.freeze(['sms', 'mms', 'unicode', 'receipts', 'inbound', 'idempotency']);
  async send(message) { this.logger?.info?.('Log provider accepted phone message', { messageId: message.id, to: message.to, segments: message.segments }); const raw = { id: `log_${message.id}`, status: 'logged', to: [...message.to] }; return new MessageResult({ messageId: message.id, providerMessageId: raw.id, provider: this.name, status: DELIVERY_STATUS.ACCEPTED, raw, segments: message.segments, encoding: message.encoding }); }
  async verifyWebhook() { return true; }
}

export class NullProvider extends BaseProvider {
  static providerName = 'null'; static requiredConfig = []; static capabilitySet = Object.freeze(['sms', 'mms', 'unicode', 'receipts', 'inbound', 'idempotency']);
  async send(message) { const raw = { id: `null_${message.id}`, status: 'accepted', null: true }; return new MessageResult({ messageId: message.id, providerMessageId: raw.id, provider: this.name, status: DELIVERY_STATUS.ACCEPTED, accepted: true, raw, segments: message.segments, encoding: message.encoding }); }
  async verifyWebhook() { return true; }
}

export const BUILTIN_PROVIDERS = Object.freeze([TwilioProvider, VonageProvider, BandwidthProvider, PlivoProvider, InfobipProvider, TelnyxProvider, MessageBirdProvider, LogProvider, NullProvider]);
