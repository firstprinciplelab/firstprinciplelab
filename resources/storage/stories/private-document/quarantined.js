'use strict';
export default { filename: 'report.pdf', contentType: 'application/pdf', content: '<html>not a pdf</html>', data: { tenantId: 'tenant-a', ownerId: 'user-9', filename: 'report.pdf' }, expected: { quarantined: true } };
