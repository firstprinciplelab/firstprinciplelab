export { BSONEnterpriseError, BSONConfigurationError, BSONLimitError, BSONDepthError, BSONWorkBudgetError, BSONDuplicateKeyError, BSONAccessorError, BSONOwnershipError, BSONMalformedDocumentError, BSONEncodingError } from './index.js';
export class BsonBudget { constructor(limits?: import('./index.js').BsonLimits, profile?: string); }
export function readProperty(object: object, key: string, policy?: import('./index.js').AccessorPolicy, path?: string): unknown;
