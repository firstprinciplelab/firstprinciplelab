'use strict';
export default { filename: 'product.png', contentType: 'image/png', content: '<html><script>alert(1)</script></html>', data: { productId: 'product-42', filename: 'product.png', tenantId: 'tenant-a' }, expected: { rejected: true } };
