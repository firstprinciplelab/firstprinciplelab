/* ───────────────────────────────
   Detailed Coverage Report & LCOV Generation
──────────────────────────────── */


function generateDetailedCoverageReport2(result) {
    const report = [];
    for (const script of result) {
        if (script.url && !script.url.startsWith("debug://")) {
            let total = 0,
                covered = 0;
            for (const fn of script.functions)
                for (const r of fn.ranges) {
                    const len = r.endOffset - r.startOffset;
                    total += len;
                    if (r.count > 0) covered += len;
                }
            report.push({ file: script.url, percentage: ((covered / total) * 100).toFixed(2) });
        }
    }
    return report;
}
function generateCoverageReport(result) {
    let total = 0,
        covered = 0;
    result.forEach((r) => {
        const num = parseFloat(r.percentage);
        total++;
        if (num >= 0) covered++;
    });
    return `Overall Coverage: ${((covered / total) * 100).toFixed(2)}%`;
}
function generateDetailedCoverageReport(coverageData) {
    const report = [];
    for (const script of coverageData.result) {
      if (script.url && script.url !== '[eval]' && !script.url.startsWith('debug://')) {
        let fileTotal = 0, fileCovered = 0;
        for (const func of script.functions) {
          for (const range of func.ranges) {
            const rangeLength = range.endOffset - range.startOffset;
            fileTotal += rangeLength;
            if (range.count > 0) fileCovered += rangeLength;
          }
        }
        const percentage = fileTotal > 0 ? (fileCovered / fileTotal) * 100 : 0;
        report.push({
          file: script.url,
          coveredBytes: fileCovered,
          totalBytes: fileTotal,
          percentage: percentage.toFixed(2) + '%'
        });
      }
    }
    return report;
  }
  
  function getLineNumberFromOffset(content, offset) {
    let line = 1;
    let currentOffset = 0;
    while (true) {
      const index = content.indexOf('\n', currentOffset);
      if (index === -1 || index >= offset) break;
      line++;
      currentOffset = index + 1;
    }
    return line;
  }
  
  function generateLCOVReport(coverageData) {
    let lcovOutput = '';
    for (const script of coverageData.result) {
      if (script.url && script.url !== '[eval]' && !script.url.startsWith('debug://')) {
        let fileContent = '';
        try {
          fileContent = fs.readFileSync(script.url, 'utf8');
        } catch (e) {
          continue;
        }
        let totalFunctions = script.functions.length;
        let hitFunctions = 0;
        let functionRecords = '';
        for (const func of script.functions) {
          const offset = func.ranges[0].startOffset;
          const lineNumber = getLineNumberFromOffset(fileContent, offset);
          const functionName = func.functionName || 'anonymous';
          const totalCalls = func.ranges.reduce((sum, r) => sum + (r.count || 0), 0);
          if (totalCalls > 0) hitFunctions++;
          functionRecords += `FN:${lineNumber},${functionName}\n`;
          functionRecords += `FNDA:${totalCalls},${functionName}\n`;
        }
        lcovOutput += `TN:\n`;
        lcovOutput += `SF:${script.url}\n`;
        lcovOutput += functionRecords;
        lcovOutput += `FNF:${totalFunctions}\n`;
        lcovOutput += `FNH:${hitFunctions}\n`;
        lcovOutput += `end_of_record\n`;
      }
    }
    return lcovOutput;
  }

  
  module.exports = {
    generateDetailedCoverageReport,
    generateLCOVReport,
    generateCoverageReport
  }  
