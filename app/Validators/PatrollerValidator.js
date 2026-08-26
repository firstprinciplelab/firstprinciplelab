'use strict';

// app/Validators/PatrollerValidator.js

import { SchemaValidator } from '#validator';

export default class PatrollerValidator extends SchemaValidator {
  constructor(options = {}) {
    super(
      {
        // Define validation rules here
      },
      options
    );
  }
}
