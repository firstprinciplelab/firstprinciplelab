'use strict';

const { readFile } = require('node:fs/promises');

class ReportingService {
  constructor(source) { this.source = source; }
  async generateReport(query = {}) {
    if (this.source?.listTransactions) {
      const rows = await this.source.listTransactions({ ...query, limit: query.limit || 10000 });
      return rows.reduce((report, row) => { report.totalTransactions++; if (row.status === 'failed') report.failedTransactions++; else report.successfulTransactions++; return report; }, { totalTransactions: 0, successfulTransactions: 0, failedTransactions: 0 });
    }
    const data = await readFile(this.source, 'utf8');
    const lines = data.split('\n').filter(Boolean);
    return { totalTransactions: lines.length, successfulTransactions: lines.filter((line) => line.includes('SUCCESS')).length, failedTransactions: lines.filter((line) => line.includes('FAILURE')).length };
  }
}
module.exports = ReportingService;
