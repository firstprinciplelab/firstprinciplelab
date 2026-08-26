'use strict';
export class DeadLetterQueue { constructor(queue) { this.queue = queue; } list(options = {}) { return this.queue.list({ ...options, dead: true }); } retry(id) { return this.queue.retryDead(id); } }
export default DeadLetterQueue;
