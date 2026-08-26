'use strict';

// app/Validators/NewWorldValidator.js

import { SchemaValidator } from '#validator';

/**
 * Validation schema for NewWorldValidator.
 *
 * Usage example:
 *   const validator = new NewWorldValidator();
 *   const result = validator.validate(data);
 */
export default class NewWorldValidator extends SchemaValidator {
  constructor(options = {}) {
    super(
      {
        // Example rules:
        // username: 'required|string|min:3',
        // email: 'required|email',
        // password: 'required|string|min:8',
      },
      options
    );
  }
}
