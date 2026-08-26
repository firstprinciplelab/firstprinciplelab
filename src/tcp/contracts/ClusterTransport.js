'use strict';
export class ClusterTransport {
  async publish() { throw new Error('ClusterTransport.publish() must be implemented'); }
  subscribe() { throw new Error('ClusterTransport.subscribe() must be implemented'); }
  async close() {}
}
export default ClusterTransport;
