export { Validator, SchemaValidator, EmailDomainValidator } from './index.js';
import { Validator, SchemaValidator, EmailDomainValidator } from './index.js';
declare const legacy: {
  Validator: typeof Validator;
  SchemaValidator: typeof SchemaValidator;
  EmailDomainValidator: typeof EmailDomainValidator;
};
export default legacy;
