"use strict";
const {PhoneError}=require('./PhoneError.cjs');
class PhoneConfigurationError extends PhoneError{constructor(m,o={}){super(m,{...o,code:o.code||'PHONE_CONFIGURATION_ERROR'})}}
class PhoneValidationError extends PhoneError{constructor(m,o={}){super(m,{...o,code:o.code||'PHONE_VALIDATION_ERROR',status:o.status||422,expose:true})}}
class ProviderError extends PhoneError{constructor(m,o={}){super(m,{...o,code:o.code||'PHONE_PROVIDER_ERROR',status:o.status||502})}}
class TransportError extends ProviderError{constructor(m,o={}){super(m,{...o,code:o.code||'PHONE_TRANSPORT_ERROR'})}}
class RateLimitError extends PhoneError{constructor(m='Phone rate limit queue is full.',o={}){super(m,{...o,code:o.code||'PHONE_RATE_LIMITED',status:429,retryable:true,expose:true})}}
class CircuitOpenError extends PhoneError{constructor(p,o={}){super(`Provider circuit is open: ${p}`,{...o,code:'PHONE_CIRCUIT_OPEN',status:503,provider:p,retryable:true})}}
class BulkheadRejectedError extends PhoneError{constructor(p,o={}){super(`Provider concurrency queue is full: ${p}`,{...o,code:o.code||'PHONE_BULKHEAD_REJECTED',status:503,provider:p,retryable:true})}}
class DeliveryTimeoutError extends PhoneError{constructor(m='Phone delivery deadline exceeded.',o={}){super(m,{...o,code:'PHONE_DELIVERY_TIMEOUT',status:504,retryable:true})}}
class AmbiguousDeliveryError extends PhoneError{constructor(m='Provider may have accepted the message, but no definitive response was received.',o={}){super(m,{...o,code:'PHONE_DELIVERY_AMBIGUOUS',status:502,ambiguous:true})}}
class AllProvidersFailedError extends PhoneError{constructor(a=[],o={}){super(o.message||'All providers failed to send SMS',{...o,code:'PHONE_ALL_PROVIDERS_FAILED',status:502,retryable:a.some(x=>x.retryable),details:{attempts:a}});this.attempts=a}}
class QueueFullError extends PhoneError{constructor(m='Phone queue is full.',o={}){super(m,{...o,code:o.code||'PHONE_QUEUE_FULL',status:503,retryable:true})}}
class WebhookVerificationError extends PhoneError{constructor(m='Phone webhook signature verification failed.',o={}){super(m,{...o,code:o.code||'PHONE_WEBHOOK_VERIFICATION_FAILED',status:o.status||401,expose:true})}}
class VerificationError extends PhoneError{constructor(m,o={}){super(m,{...o,code:o.code||'PHONE_VERIFICATION_ERROR',status:o.status||422,expose:true})}}
module.exports={PhoneError,PhoneConfigurationError,PhoneValidationError,ProviderError,TransportError,RateLimitError,CircuitOpenError,BulkheadRejectedError,DeliveryTimeoutError,AmbiguousDeliveryError,AllProvidersFailedError,QueueFullError,WebhookVerificationError,VerificationError};
