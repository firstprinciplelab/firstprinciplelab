'use strict';

import { FileConfigurationError, FileScanError } from '../Errors/FileErrors.js';

export class ScannerRegistry {
  constructor(options = {}) {
    this.scanners = new Map();
    this.requireMalwareScanner = options.requireMalwareScanner === true;
  }

  register(scanner) {
    if (!scanner?.id || typeof scanner.scan !== 'function') throw new TypeError('A file scanner requires id and scan().');
    this.scanners.set(scanner.id, scanner);
    return scanner;
  }

  assertReady() {
    if (this.requireMalwareScanner && !this.scanners.has('clamav')) {
      throw new FileConfigurationError('A malware scanner is required but ClamAV is not registered.');
    }
    return true;
  }

  async scan(context) {
    this.assertReady();
    const results = [];
    for (const scanner of this.scanners.values()) {
      try {
        const result = await scanner.scan(context);
        results.push(result);
        if (result.status === 'FAIL') {
          throw new FileScanError(`File scanner '${scanner.id}' rejected the file.`, {
            details: { result },
          });
        }
        if (result.status === 'ERROR' && scanner.required) {
          throw new FileScanError(`Required file scanner '${scanner.id}' failed.`, {
            details: { result },
          });
        }
      } catch (error) {
        if (error instanceof FileScanError) throw error;
        if (scanner.required) {
          throw new FileScanError(`Required file scanner '${scanner.id}' failed.`, { cause: error });
        }
        results.push(Object.freeze({ scanner: scanner.id, status: 'ERROR', findings: [], error: error.message }));
      }
    }
    return Object.freeze({
      status: results.every((result) => result.status === 'PASS') ? 'PASS' : 'WARN',
      results: Object.freeze(results),
    });
  }
}

export default ScannerRegistry;
