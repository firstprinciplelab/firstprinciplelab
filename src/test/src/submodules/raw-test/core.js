
function generateAdvancedReport(results, format) {
    const report = {
      summary: {
        totalTests: results.length,
        passed: results.filter(r => r.status === 'passed').length,
        failed: results.filter(r => r.status === 'failed').length,
        totalDuration: results.reduce((acc, r) => acc + r.duration, 0)
      },
      tests: results
    };
    if (format === 'json') {
      return JSON.stringify(report, null, 2);
    } else if (format === 'xml') {
      let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<report>\n';
      xml += '  <summary>\n';
      xml += `    <totalTests>${report.summary.totalTests}</totalTests>\n`;
      xml += `    <passed>${report.summary.passed}</passed>\n`;
      xml += `    <failed>${report.summary.failed}</failed>\n`;
      xml += `    <totalDuration>${report.summary.totalDuration}</totalDuration>\n`;
      xml += '  </summary>\n';
      xml += '  <tests>\n';
      report.tests.forEach(test => {
        xml += `    <test name="${test.name}">\n`;
        xml += `      <status>${test.status}</status>\n`;
        xml += `      <attempts>${test.attempts}</attempts>\n`;
        xml += `      <duration>${test.duration}</duration>\n`;
        if (test.error) {
          xml += `      <error><![CDATA[${test.error}]]></error>\n`;
        }
        xml += '    </test>\n';
      });
      xml += '  </tests>\n</report>';
      return xml;
    } else if (format === 'html') {
      let html = '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Raw-Test Report</title></head><body>';
      html += '<h1>Test Report</h1>';
      html += '<h2>Summary</h2>';
      html += `<p>Total Tests: ${report.summary.totalTests}</p>`;
      html += `<p>Passed: ${report.summary.passed}</p>`;
      html += `<p>Failed: ${report.summary.failed}</p>`;
      html += `<p>Total Duration: ${report.summary.totalDuration} ms</p>`;
      html += '<h2>Tests</h2>';
      html += '<table border="1" cellspacing="0" cellpadding="4">';
      html += '<tr><th>Name</th><th>Status</th><th>Attempts</th><th>Duration (ms)</th><th>Error</th></tr>';
      report.tests.forEach(test => {
        html += `<tr><td>${test.name}</td><td>${test.status}</td><td>${test.attempts}</td><td>${test.duration}</td><td>${test.error || ''}</td></tr>`;
      });
      html += '</table></body></html>';
      return html;
    } else {
      let text = 'Test Report\n';
      text += `Total Tests: ${report.summary.totalTests}\n`;
      text += `Passed: ${report.summary.passed}\n`;
      text += `Failed: ${report.summary.failed}\n`;
      text += `Total Duration: ${report.summary.totalDuration} ms\n`;
      report.tests.forEach(test => {
        text += `${test.name} - ${test.status} (Attempts: ${test.attempts}, Duration: ${test.duration} ms)\n`;
        if (test.error) text += `  Error: ${test.error}\n`;
      });
      return text;
    }
  }
  module.exports = { generateAdvancedReport };
  
