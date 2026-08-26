// ------------------------------------------------------------------------
// Email Job Queue for Asynchronous Processing
// ------------------------------------------------------------------------
class EmailJobQueue {
    constructor(concurrency = 5) {
      this.queue = [];
      this.concurrency = concurrency;
      this.activeCount = 0;
    }
    
    addJob(jobFunction) {
      this.queue.push(jobFunction);
      this.processQueue();
    }
    
    processQueue() {
      while (this.activeCount < this.concurrency && this.queue.length) {
        const job = this.queue.shift();
        this.activeCount++;
        job().finally(() => {
          this.activeCount--;
          this.processQueue();
        });
      }
    }
  }
  module.exports = EmailJobQueue;

