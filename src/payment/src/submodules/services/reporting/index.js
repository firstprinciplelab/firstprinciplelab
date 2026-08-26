'use strict';
const fs = require('node:fs/promises');
class ReportingService {
  constructor(logFilePath) { this.logFilePath = logFilePath; }
  async generateReport() { const data = await fs.readFile(this.logFilePath, 'utf8'); const lines = data.split('\n').filter(Boolean); return { totalTransactions: lines.length, successfulTransactions: lines.filter((line) => line.includes('SUCCESS')).length, failedTransactions: lines.filter((line) => line.includes('FAILURE')).length }; }
}
module.exports = ReportingService;
