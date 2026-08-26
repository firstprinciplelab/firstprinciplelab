"use strict";
const bool=(name,fallback=false)=>{const v=process.env[name];if(v==null||v==='')return fallback;return ['1','true','yes','on','enabled'].includes(String(v).trim().toLowerCase())};
const int=(name,fallback)=>{const v=Number(process.env[name]);return Number.isFinite(v)?Math.trunc(v):fallback};
const list=(name,fallback=[])=>{const v=process.env[name];return v==null||v===''?fallback:String(v).split(',').map(x=>x.trim()).filter(Boolean)};
module.exports={
 profile:process.env.PHONE_PROFILE||'v1',
 defaultProvider:process.env.PHONE_PROVIDER||'log',
 fallbackProviders:list('PHONE_FALLBACK_PROVIDERS',[]),
 providers:{
  twilio:{enabled:bool('TWILIO_ENABLED',false),accountSid:process.env.TWILIO_ACCOUNT_SID,authToken:process.env.TWILIO_AUTH_TOKEN,fromNumber:process.env.TWILIO_FROM_NUMBER,host:process.env.TWILIO_HOST||'api.twilio.com'},
  vonage:{enabled:bool('VONAGE_ENABLED',false),apiKey:process.env.VONAGE_API_KEY,apiSecret:process.env.VONAGE_API_SECRET,fromNumber:process.env.VONAGE_FROM_NUMBER,endpoint:process.env.VONAGE_ENDPOINT||'https://rest.nexmo.com/sms/json'},
  bandwidth:{enabled:bool('BANDWIDTH_ENABLED',false),apiToken:process.env.BANDWIDTH_API_TOKEN,apiSecret:process.env.BANDWIDTH_API_SECRET,userId:process.env.BANDWIDTH_USER_ID,fromNumber:process.env.BANDWIDTH_FROM_NUMBER},
  plivo:{enabled:bool('PLIVO_ENABLED',false),authId:process.env.PLIVO_AUTH_ID,authToken:process.env.PLIVO_AUTH_TOKEN,fromNumber:process.env.PLIVO_FROM_NUMBER},
  infobip:{enabled:bool('INFOBIP_ENABLED',false),apiKey:process.env.INFOBIP_API_KEY,baseUrl:process.env.INFOBIP_BASE_URL,fromNumber:process.env.INFOBIP_FROM_NUMBER},
  telnyx:{enabled:bool('TELNYX_ENABLED',false),apiKey:process.env.TELNYX_API_KEY,fromNumber:process.env.TELNYX_FROM_NUMBER},
  messagebird:{enabled:bool('MESSAGEBIRD_ENABLED',false),accessKey:process.env.MESSAGEBIRD_ACCESS_KEY,fromNumber:process.env.MESSAGEBIRD_FROM_NUMBER},
  log:{enabled:bool('PHONE_LOG_DRIVER',true)}
 },
 transport:{timeoutMs:int('PHONE_HTTP_TIMEOUT_MS',15000),connectTimeoutMs:int('PHONE_CONNECT_TIMEOUT_MS',5000),maxResponseBytes:int('PHONE_MAX_RESPONSE_BYTES',1048576),maxSockets:int('PHONE_MAX_SOCKETS',256),maxFreeSockets:int('PHONE_MAX_FREE_SOCKETS',32),keepAlive:process.env.PHONE_KEEP_ALIVE!=='false'},
 retry:{attempts:int('PHONE_RETRY_ATTEMPTS',3),baseDelayMs:int('PHONE_RETRY_DELAY_MS',500),maxDelayMs:int('PHONE_RETRY_MAX_DELAY_MS',30000),factor:Number(process.env.PHONE_RETRY_FACTOR||2),jitter:Number(process.env.PHONE_RETRY_JITTER||.2),retryAmbiguous:bool('PHONE_RETRY_AMBIGUOUS',false)},
 circuitBreaker:{enabled:process.env.PHONE_CIRCUIT_BREAKER!=='false',failureThreshold:int('PHONE_CIRCUIT_FAILURES',5),openMs:int('PHONE_CIRCUIT_OPEN_MS',30000),halfOpenMax:int('PHONE_CIRCUIT_HALF_OPEN_MAX',1)},
 bulkhead:{maxConcurrent:int('PHONE_PROVIDER_CONCURRENCY',50),maxQueue:int('PHONE_PROVIDER_MAX_QUEUE',2000),queueTimeoutMs:int('PHONE_PROVIDER_QUEUE_TIMEOUT_MS',30000)},
 rateLimit:{limit:int('PHONE_RATE_LIMIT',60),interval:int('PHONE_RATE_INTERVAL_MS',60000),maxQueue:int('PHONE_RATE_MAX_QUEUE',10000)},
 queue:{enabled:bool('PHONE_QUEUE_ENABLED',false),autoStart:bool('PHONE_QUEUE_AUTO_START',false),concurrency:int('PHONE_QUEUE_CONCURRENCY',8),pollIntervalMs:int('PHONE_QUEUE_POLL_MS',100),maxItems:int('PHONE_QUEUE_MAX_ITEMS',100000),maxAttempts:int('PHONE_QUEUE_MAX_ATTEMPTS',8)},
 outbox:{enabled:bool('PHONE_OUTBOX_ENABLED',false),driver:process.env.PHONE_OUTBOX_DRIVER||'memory',leaseMs:int('PHONE_OUTBOX_LEASE_MS',60000),maxRecords:int('PHONE_OUTBOX_MAX_RECORDS',100000),maxAttempts:int('PHONE_OUTBOX_MAX_ATTEMPTS',10)},
 inbound:{enabled:bool('PHONE_INBOUND_ENABLED',true),requireVerification:bool('PHONE_REQUIRE_WEBHOOK_VERIFICATION',process.env.NODE_ENV==='production'),maxEntries:int('PHONE_INBOUND_MAX_ENTRIES',1000000)},
 idempotency:{enabled:process.env.PHONE_IDEMPOTENCY!=='false',required:bool('PHONE_IDEMPOTENCY_REQUIRED',false),driver:process.env.PHONE_IDEMPOTENCY_DRIVER||'memory',prefix:process.env.PHONE_IDEMPOTENCY_PREFIX||'',storePrefix:process.env.PHONE_IDEMPOTENCY_STORE_PREFIX||undefined,ttlMs:int('PHONE_IDEMPOTENCY_TTL_MS',86400000),leaseMs:int('PHONE_IDEMPOTENCY_LEASE_MS',120000),pollMs:int('PHONE_IDEMPOTENCY_POLL_MS',50),maxWaitMs:int('PHONE_IDEMPOTENCY_MAX_WAIT_MS',300000),maxEntries:int('PHONE_IDEMPOTENCY_MAX',100000),maxValueBytes:int('PHONE_IDEMPOTENCY_MAX_VALUE_BYTES',2097152)},
 security:{strictPhoneNumbers:bool('PHONE_STRICT_NUMBERS',process.env.NODE_ENV==='production'),maxMessageBytes:int('PHONE_MAX_MESSAGE_BYTES',65536),maxSegments:int('PHONE_MAX_SEGMENTS',20),maxMedia:int('PHONE_MAX_MEDIA',10),maxMediaUrlBytes:int('PHONE_MAX_MEDIA_URL_BYTES',4096),allowedMediaProtocols:['https:'],allowHttpMediaInDevelopment:bool('PHONE_ALLOW_HTTP_MEDIA',process.env.NODE_ENV!=='production'),blockPrivateMediaHosts:process.env.PHONE_BLOCK_PRIVATE_MEDIA!=='false'},
 hooks:{errorPolicy:process.env.PHONE_HOOK_ERROR_POLICY||undefined},
 webhooks:{requireSignature:bool('PHONE_WEBHOOK_SIGNATURE_REQUIRED',process.env.NODE_ENV==='production'),replayWindowMs:int('PHONE_WEBHOOK_REPLAY_MS',300000),maxBodyBytes:int('PHONE_WEBHOOK_MAX_BYTES',1048576)},
 verification:{digits:int('PHONE_VERIFICATION_DIGITS',6),ttlMs:int('PHONE_VERIFICATION_TTL_MS',600000),maxAttempts:int('PHONE_VERIFICATION_MAX_ATTEMPTS',5),resendCooldownMs:int('PHONE_VERIFICATION_RESEND_MS',30000),secret:process.env.PHONE_VERIFICATION_SECRET||process.env.APP_KEY||process.env.RAWNODE_APP_KEY},
 observability:{enabled:process.env.PHONE_METRICS!=='false',prefix:process.env.PHONE_METRICS_PREFIX||'rawnode_phone',historyLimit:int('PHONE_METRICS_HISTORY',512),emitEvents:process.env.PHONE_EVENTS!=='false',redact:process.env.PHONE_REDACT!=='false'}
};
