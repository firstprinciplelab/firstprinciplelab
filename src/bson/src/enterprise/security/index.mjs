import api from './index.js';
export default api;
export const {
  BSONEnterpriseError, BSONConfigurationError, BSONLimitError, BSONDepthError,
  BSONWorkBudgetError, BSONDuplicateKeyError, BSONAccessorError,
  BSONOwnershipError, BSONMalformedDocumentError, BSONEncodingError,
  BsonBudget, readProperty, readMethod, descriptorInChain,
} = api;
