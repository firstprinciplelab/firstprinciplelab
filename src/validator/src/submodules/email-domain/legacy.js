// validator.js
const dns       = require('dns').promises;
const { Resolver } = require('dns');
const https     = require('https');
const fs        = require('fs');
const path      = require('path');
const net       = require('net');
const tls       = require('tls');
// const punycode  = require('punycode');
const { EventEmitter } = require('events');

// — Disposable-domain blacklist (reloads every hour) —
const BLACKLIST_PATH      = path.join(__dirname, 'disposable.json');
const BLACKLIST_RELOAD_MS = 60 * 60 * 1000;
let disposable = new Set();
function loadBlacklist() {
  try {
    const list = JSON.parse(fs.readFileSync(BLACKLIST_PATH, 'utf8'));
    disposable = new Set(list.map(d => d.toLowerCase()));
  } catch (e) {
    console.warn('Could not load disposable.json:', e.message);
  }
}
loadBlacklist();
const BLACKLIST_TIMER = setInterval(loadBlacklist, BLACKLIST_RELOAD_MS);
BLACKLIST_TIMER.unref?.();
function isDisposable(domain) {
  return disposable.has(domain.toLowerCase());
}

// — Convert Unicode domains to ASCII via Punycode —
// function toASCII(domain) {
//   return domain
//     .split('.')
//     .map(label => punycode.toASCII(label))
//     .join('.');
// }
function toASCII(domain) {
  try {
    // URL constructor will return the ASCII (Punycode) form
    return new URL('http://' + domain).hostname;
  } catch {
    // if it’s not a valid host at all, just fall back
    return domain;
  }
}

// — Simple in-memory TTL cache —
class Cache {
  constructor(ttlSec) {
    this.ttl   = ttlSec * 1000;
    this.store = new Map();
  }
  get(key) {
    const e = this.store.get(key);
    if (!e || e.expiry < Date.now()) {
      this.store.delete(key);
      return null;
    }
    return e.value;
  }
  set(key, value) {
    this.store.set(key, { value, expiry: Date.now() + this.ttl });
  }
}

// — Main validator class —
class EmailDomainValidator extends EventEmitter {
  constructor(userCfg = {}) {
    super();
      // 1) Define your defaults
    const defaultCfg = {
      dns: {
        cacheTtlSec:    300,
        useDnssec:      true,
        trustedOnly:    false,
        geoDistributed: true,
        txt: {
          timeoutMs:    3000,
          maxRetries:   2,
          retryDelayMs: 1000
        }
      },
      smtp: {
        ports:              [25, 587],
        timeoutMs:          7000,
        allowRcptProbe:     false,
        useTlsProbe:        false,
        tlsPort:            465,
        tlsTimeout:         7000,
        rejectUnauthorized: false,
        maxGreylistRetries: 2,
        greylistBackoffMs:  30000
      },
      concurrency:    { maxSockets: 10 },
      blacklist:      { enabled: true },
      circuitBreaker: {
        threshold:  5,
        blackoutMs: 10 * 60_000
      }
    };

    // 2) Deep-merge each section
    this.cfg = {
      dns:          { ...defaultCfg.dns,          ...(userCfg.dns         || {}) },
      smtp:         { ...defaultCfg.smtp,         ...(userCfg.smtp        || {}) },
      concurrency:  { ...defaultCfg.concurrency,  ...(userCfg.concurrency || {}) },
      blacklist:    { ...defaultCfg.blacklist,    ...(userCfg.blacklist   || {}) },
      circuitBreaker:{...defaultCfg.circuitBreaker,...(userCfg.circuitBreaker||{}) }
    };
    // this.cfg = Object.assign({
    //   dns: {
    //     cacheTtlSec:   300,
    //     useDnssec:     true,
    //     trustedOnly:   false,
    //     geoDistributed:true,
    //     txt: {
    //       timeoutMs:     3000,
    //       maxRetries:    2,
    //       retryDelayMs:  1000
    //     }
    //   },
    //   smtp: {
    //     ports:            [25, 587],
    //     timeoutMs:        7000,
    //     allowRcptProbe:   false,
    //     useTlsProbe:      false,
    //     tlsPort:          465,
    //     tlsTimeout:       7000,
    //     rejectUnauthorized: false,
    //     maxGreylistRetries: 2,
    //     greylistBackoffMs:  30000
    //   },
    //   concurrency: { maxSockets: 10 },
    //   blacklist:   { enabled: false },
    //   circuitBreaker: {
    //     threshold:   5,
    //     blackoutMs:  10 * 60_000
    //   }
    // }, cfg);

    // Circuit-breaker state: Map<exchange, {failures, trippedUntil}>
    this.hostCircuit   = new Map();
    this.cache         = new Cache(this.cfg.dns.cacheTtlSec);
    this.activeSockets = 0;
    this.queue         = [];

    // Geo resolvers for 1.1.1.1 and 8.8.8.8
    this.geoResolvers = [ new Resolver(), new Resolver() ];
    this.geoResolvers[0].setServers(['1.1.1.1']);
    this.geoResolvers[1].setServers(['8.8.8.8']);
  }

  // — Syntax check per RFC-5322 §3.4.1 —
  static isValidLocalPart(u) {
    const dotAtom      = /^[A-Za-z0-9!#$%&'*+\/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+\/=?^_`{|}~-]+)*$/;
    const quotedString = /^"(?:[\x20\x21\x23-\x5B\x5D-\x7E]|\\[\x00-\x7F])*"$/;
    if (!u || u.startsWith('.') || u.endsWith('.') || u.includes('..')) return false;
    return dotAtom.test(u) || quotedString.test(u);
  }

  // — DNSSEC-aware MX via Cloudflare DoH —
  dnssecResolveMx(domain) {
    const name = toASCII(domain);
    const url  = `https://cloudflare-dns.com/dns-query?ct=application/dns-json&name=${name}&type=MX`;
    return new Promise((res, rej) => {
      https.get(url, { headers:{ Accept:'application/dns-json' }}, rsp => {
        let buf = '';
        rsp.on('data', c=> buf+=c);
        rsp.on('end', () => {
          let j;
          try { j = JSON.parse(buf); }
          catch(e){ return rej(e); }
          const answers = j.Answer||[];
          const mx = answers
            .filter(r=> r.type===15)
            .map(r => {
              const [p, ex] = r.data.split(' ');
              return { exchange: ex, priority: +p };
            });
          mx.trusted = !!j.AD;
          if (!mx.length) return rej(new Error('NoMX'));
          res(mx);
        });
      }).on('error', rej);
    });
  }

  // — Geo-distributed MX lookup (Promise.any) —
  async geoResolveMx(name) {
    const tries = this.geoResolvers.map(r => r.resolveMx(name));
    const result = await Promise.any(tries);
    return result
      .map(r => ({ exchange: r.exchange, priority: r.priority }))
      .sort((a,b)=>a.priority-b.priority);
  }

  // — Resolve MX: DNSSEC → Geo → Classic, with cache & event —
  async resolveMx(domain) {
    const name   = toASCII(domain);
    const key    = `mx:${name}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    let mx, trusted = false;

    // 1) DNSSEC
    if (this.cfg.dns.useDnssec) {
      try {
        mx      = await this.dnssecResolveMx(domain);
        trusted = mx.trusted;
      } catch {}
    }

    // 2) Geo
    if (!mx && this.cfg.dns.geoDistributed) {
      try {
        mx      = await this.geoResolveMx(name);
        trusted = false;
      } catch {}
    }

    // 3) Classic DNS
    if (!mx) {
      try {
        mx = await dns.resolveMx(name);
        mx.sort((a,b)=>a.priority-b.priority);
      } catch {
        const addrs = await dns.resolve(name);
        mx = addrs.map(ex=>({ exchange:ex, priority:0 }));
      }
      trusted = false;
    }

    // Cache, emit hook, return
    mx.trusted = trusted;
    this.cache.set(key, mx);
    this.emit('mxLookup', { domain, records: mx, trusted });
    return mx;
  }

  // — TXT lookup with timeout & retry —
  async _resolveTxtWithRetry(name) {
    const { timeoutMs, maxRetries, retryDelayMs } = this.cfg.dns.txt;
    const attempt = async (n) => {
      const timed = Promise.race([
        dns.resolveTxt(name),
        new Promise((_, rej) =>
          setTimeout(() => rej(new Error('TXTTimeout')), timeoutMs)
        )
      ]);
      try {
        return await timed;
      } catch (err) {
        if (n < maxRetries) {
          await new Promise(r=>setTimeout(r, retryDelayMs));
          return attempt(n+1);
        }
        throw err;
      }
    };
    return attempt(0);
  }

  // — SPF & DMARC checks —
  async hasValidSpf(domain) {
    let valid = false;
    try {
      const txts = await this._resolveTxtWithRetry(domain);
      valid = txts.some(r=> r.join('').toLowerCase().startsWith('v=spf1'));
    } catch {}
    this.emit('spfCheck', { domain, valid });
    return valid;
  }

  async hasDmarc(domain) {
    const d = `_dmarc.${domain}`;
    let valid = false;
    try {
      const txts = await this._resolveTxtWithRetry(d);
      valid = txts.some(r=> r.join('').toUpperCase().startsWith('V=DMARC1'));
    } catch {}
    this.emit('dmarcCheck', { domain, valid });
    return valid;
  }

  // — Circuit-breaker helpers —
  _isTripped(exchange) {
    const ent = this.hostCircuit.get(exchange);
    if (!ent) return false;
    if (Date.now() < ent.trippedUntil) return true;
    this.hostCircuit.delete(exchange);
    return false;
  }
  _recordFailure(exchange) {
    const cb = this.cfg.circuitBreaker;
    const ent = this.hostCircuit.get(exchange) || { failures:0, trippedUntil:0 };
    ent.failures++;
    if (ent.failures >= cb.threshold) {
      ent.trippedUntil = Date.now() + cb.blackoutMs;
      ent.failures = 0;
    }
    this.hostCircuit.set(exchange, ent);
  }
  _recordSuccess(exchange) {
    this.hostCircuit.delete(exchange);
  }

  // — Concurrency queue for probes —
  enqueue(fn) {
    return new Promise((res, rej) => {
      const job = async () => {
        try { res(await fn()); }
        catch(e){ rej(e); }
        finally {
          this.activeSockets--;
          if (this.queue.length) {
            this.activeSockets++;
            this.queue.shift()();
          }
        }
      };
      if (this.activeSockets < this.cfg.concurrency.maxSockets) {
        this.activeSockets++;
        job();
      } else {
        this.queue.push(job);
      }
    });
  }

  // — SMTP EHLO / RCPT probe with circuit-breaker —
  async probeSmtp(exchange, user) {
    if (this._isTripped(exchange)) {
      this.emit('smtpProbe', { host: exchange, success:false, bypassed:true });
      return false;
    }
    return this.enqueue(() => new Promise(res => {
      const socket = net.createConnection(this.cfg.smtp.ports[0], exchange);
      let buf='', stage=0, retr=0;
      socket.setTimeout(this.cfg.smtp.timeoutMs);

      const cleanup = () => { socket.removeAllListeners(); socket.end(); socket.destroy(); };
      const send    = l => socket.write(l + '\r\n');

      socket
        .on('timeout', ()=>{ cleanup(); this._recordFailure(exchange); this.emit('smtpProbe',{host:exchange,success:false}); res(false); })
        .on('error',   ()=>{ cleanup(); this._recordFailure(exchange); this.emit('smtpProbe',{host:exchange,success:false}); res(false); })
        .on('data', ch=>{
          buf += ch.toString();
          if (!buf.endsWith('\r\n')) return;
          const lines = buf.trim().split('\r\n');
          buf = '';
          for (const ln of lines) {
            const code = +ln.slice(0,3);
            if (stage===0 && code===220) {
              send(`EHLO ${exchange}`); stage=1;
            }
            else if (stage===1 && code>=250) {
              if (this.cfg.smtp.allowRcptProbe && user) {
                send(`RCPT TO:<${user}@${exchange}>`); stage=2;
              } else {
                cleanup(); this._recordSuccess(exchange); this.emit('smtpProbe',{host:exchange,success:true}); return res(true);
              }
            }
            else if (stage===2) {
              if (code===250) { cleanup(); this._recordSuccess(exchange); this.emit('smtpProbe',{host:exchange,success:true}); return res(true); }
              else if (code>=500) { cleanup(); this._recordFailure(exchange); this.emit('smtpProbe',{host:exchange,success:false}); return res(false); }
              else if (code>=400 && retr < this.cfg.smtp.maxGreylistRetries) {
                retr++;
                setTimeout(()=> send(`RCPT TO:<${user}@${exchange}>`), this.cfg.smtp.greylistBackoffMs);
                return;
              } else {
                cleanup(); this._recordFailure(exchange); this.emit('smtpProbe',{host:exchange,success:false}); return res(false);
              }
            }
          }
        });
    }));
  }

  // — Direct SMTPS probe (port 465) —
  async probeTls(exchange) {
    if (this._isTripped(exchange)) {
      this.emit('tlsProbe',{host:exchange,success:false,bypassed:true});
      return false;
    }
    return new Promise(res => {
      const socket = tls.connect(
        this.cfg.smtp.tlsPort,
        exchange,
        { rejectUnauthorized: this.cfg.smtp.rejectUnauthorized },
        ()=>{
          socket.end();
          this._recordSuccess(exchange);
          this.emit('tlsProbe',{host:exchange,success:true});
          res(true);
        }
      );
      socket.on('error', ()=>{
        this._recordFailure(exchange);
        this.emit('tlsProbe',{host:exchange,success:false});
        res(false);
      });
      socket.setTimeout(this.cfg.smtp.tlsTimeout, ()=>{
        socket.destroy();
        this._recordFailure(exchange);
        this.emit('tlsProbe',{host:exchange,success:false});
        res(false);
      });
    });
  }

  /**
   * Validate an email address.
   * @returns {Promise<{status:'valid'|'invalid'|'unknown'|'untrusted', spf:boolean, dmarc:boolean}>}
   */
  async validate(email) {
    this.emit('validateStart',{email});
    const at = email.lastIndexOf('@');
    if (at < 0) {
      this.emit('validateEnd',{email,result:'invalid',spf:false,dmarc:false});
      return { status:'invalid', spf:false, dmarc:false };
    }

    const user   = email.slice(0,at);
    const domain = email.slice(at+1);

    if (this.cfg.blacklist.enabled && isDisposable(domain)) {
      this.emit('validateEnd',{email,result:'invalid',spf:false,dmarc:false});
      return { status:'invalid', spf:false, dmarc:false };
    }

    if (!EmailDomainValidator.isValidLocalPart(user)) {
      this.emit('validateEnd',{email,result:'invalid',spf:false,dmarc:false});
      return { status:'invalid', spf:false, dmarc:false };
    }

    const [spf, dmarc] = await Promise.all([
      this.hasValidSpf(domain),
      this.hasDmarc(domain)
    ]);

    let mx;
    try {
      mx = await this.resolveMx(domain);
    } catch {
      this.emit('validateEnd',{email,result:'invalid',spf,dmarc});
      return { status:'invalid', spf, dmarc };
    }

    if (this.cfg.dns.trustedOnly && !mx.trusted) {
      this.emit('validateEnd',{email,result:'untrusted',spf,dmarc});
      return { status:'untrusted', spf, dmarc };
    }

    // 1) TLS probe first if enabled
    if (this.cfg.smtp.useTlsProbe) {
      for (const { exchange } of mx) {
        if (await this.probeTls(exchange)) {
          this.emit('validateEnd',{email,result:'valid',spf,dmarc});
          return { status:'valid', spf, dmarc };
        }
      }
    }

    // 2) SMTP EHLO/RCPT fallback
    for (const { exchange } of mx) {
      if (await this.probeSmtp(exchange, user)) {
        this.emit('validateEnd',{email,result:'valid',spf,dmarc});
        return { status:'valid', spf, dmarc };
      }
    }

    this.emit('validateEnd',{email,result:'unknown',spf,dmarc});
    return { status:'unknown', spf, dmarc };
  }
}

module.exports = EmailDomainValidator;




