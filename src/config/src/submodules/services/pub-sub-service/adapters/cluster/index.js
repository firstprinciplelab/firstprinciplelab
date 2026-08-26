'use strict';
import cluster from "cluster";



// src/submodules/services/pub-sub-service/adapters/cluster.js// moved import for cluster

export default function ClusterAdapter(bus) {
  const name = 'cluster';
  if (typeof process.on === 'function') {
    process.on('message', function onProcMessage(m) {
      if (m && m._ps === 1 && m.msg && m.pid !== process.pid) {
        bus._routeExternal(m.msg, name);
      }
    });
  }
  // If primary, forward between workers
  if (cluster && typeof cluster.isPrimary !== 'undefined' && cluster.isPrimary === true) {
    Object.values(cluster.workers || {}).forEach(function each(w) {
      if (w && typeof w.on === 'function') {
        w.on('message', function onWorkerMessage(m) {
          if (m && m._ps === 1 && m.msg) {
            // broadcast to all other workers
            Object.values(cluster.workers || {}).forEach(function to(ww) {
              if (ww && ww.id !== w.id) {
                try { ww.send(m); } catch (e) {}
              }
            });
          }
        });
      }
    });
  }

  return {
    name: name,
    publish: function publish(msg) {
      // worker -> primary (broadcast) OR primary -> workers
      if (typeof process.send === 'function') {
        try { process.send({ _ps: 1, pid: process.pid, msg: msg }); } catch (e) {}
      } else if (cluster && cluster.isPrimary === true) {
        Object.values(cluster.workers || {}).forEach(function sendTo(w) {
          try { w.send({ _ps: 1, pid: process.pid, msg: msg }); } catch (e) {}
        });
      }
    },
    subscribe: function subscribe() {},
    unsubscribe: function unsubscribe() {},
    close: function close() {}
  };
};


