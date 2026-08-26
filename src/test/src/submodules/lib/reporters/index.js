
'use strict';

// src/submodules/lib/reporters/index.js

/**
 * pretty: human‑readable console output
 */
function pretty(results, options) {
  console.log('\nTest Summary:');
  results.forEach(r => {
    const mark = r.status === 'passed' ? '✓' : '✗';
    console.log(`${mark} ${r.name}` + (r.error ? ` — ${r.error.message}` : ''));
  });
}

/**
 * json: structured JSON output
 */
function json(results, options) {
  console.log(JSON.stringify({
    summary: {
      total:   results.length,
      passed:  results.filter(r => r.status === 'passed').length,
      failed:  results.filter(r => r.status === 'failed').length
    },
    tests: results
  }, null, 2));
}

/**
 * tap: Test Anything Protocol
 */
function tap(results, options) {
  console.log('TAP version 13');
  console.log(`1..${results.length}`);
  results.forEach((r, i) => {
    const ok = r.status === 'passed' ? 'ok' : 'not ok';
    console.log(`${ok} ${i+1} - ${r.name}`);
    if (r.error) {
      console.log(`  # ${r.error.stack || r.error.message}`);
    }
  });
}

/**
 * junit: JUnit‑style XML
 */
function junit(results, options) {
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<testsuites>\n';
  xml += `  <testsuite tests="${results.length}" failures="${results.filter(r => r.status === 'failed').length}">\n`;
  results.forEach(r => {
    xml += `    <testcase name="${r.name}">\n`;
    if (r.status === 'failed') {
      xml += `      <failure><![CDATA[${r.error.stack || r.error.message}]]></failure>\n`;
    }
    xml += '    </testcase>\n';
  });
  xml += '  </testsuite>\n</testsuites>';
  console.log(xml);
}

/**
 * html: simple HTML table report
 */
function html(results, options) {
  const rows = results.map(r => `
    <tr>
      <td>${r.name}</td>
      <td>${r.status}</td>
      <td>${r.duration || ''}</td>
      <td>${r.error ? (r.error.message || '').replace(/</g, '&lt;') : ''}</td>
    </tr>`).join('');

  const doc = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Test Report</title></head>
<body>
  <h1>Test Report</h1>
  <table border="1" cellpadding="4">
    <tr><th>Name</th><th>Status</th><th>Duration</th><th>Error</th></tr>
    ${rows}
  </table>
</body>
</html>`;

  const outPath = options.htmlReportPath || 'test-report.html';
  require('fs').writeFileSync(outPath, doc, 'utf8');
  console.log(`HTML report written to ${outPath}`);
}

module.exports = {
  pretty,
  json,
  tap,
  junit,
  html
};
