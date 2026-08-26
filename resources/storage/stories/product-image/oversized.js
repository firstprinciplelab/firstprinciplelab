'use strict';
export default { filename: 'oversized.png', contentType: 'image/png', content: Buffer.alloc(1024 * 1024, 1), data: { productId: 'product-42', filename: 'oversized.png', tenantId: 'tenant-a' }, expected: { story: 'oversized' } };
