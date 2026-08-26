'use strict';
import dgram from "dgram";



// src/submodules/services/pub-sub-service/adapters/udp.js
// moved import for dgram

export default function UDPAdapterFactory(opts) {
  const o = opts || {};
  const port = typeof o.port === 'number' ? o.port : 45454;
  const host = typeof o.host === 'string' ? o.host : '127.0.0.1';

  return function UDPAdapter(bus) {
    const name = 'udp';
    const sock = dgram.createSocket('udp4');

    try {
      sock.bind(port, host, function onBind() {
        try { sock.setRecvBufferSize(1 << 20); } catch (e) {}
      });
    } catch (e) {
      // ignore bind errors on optional adapter
    }

    sock.on('message', function onMessage(buf) {
      try {
        const m = JSON.parse(buf.toString('utf8'));
        if (m && m._ps === 1 && m.msg) {
          bus._routeExternal(m.msg, name);
        }
      } catch (e) { /* ignore */ }
    });

    return {
      name: name,
      publish: function publish(msg) {
        try {
          const buf = Buffer.from(JSON.stringify({ _ps: 1, msg: msg }), 'utf8');
          sock.send(buf, 0, buf.length, port, host);
        } catch (e) { /* ignore */ }
      },
      subscribe: function subscribe() {},
      unsubscribe: function unsubscribe() {},
      close: function close() { try { sock.close(); } catch (e) {} }
    };
  };
};


