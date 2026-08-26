'use strict';
export default { filename: 'product.png', contentType: 'image/png', content: Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex'), data: { productId: 'product-42', filename: 'product.png', tenantId: 'tenant-a' }, expected: { valid: true } };
