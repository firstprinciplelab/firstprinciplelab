'use strict';
const { ValidationSchemaDefinition, ValidationStoryDefinition } = require('../../src/studio');

class RegisterSchema extends ValidationSchemaDefinition {
  static id = 'users.register';
  static version = '1.0.0';
  static schema = { email: 'required|email', age: 'required|integer|min:13' };
}

class RegisterValidStory extends ValidationStoryDefinition {
  static id = 'users.register.valid';
  static schema = 'users.register';
  static data = { email: 'person@example.com', age: 18 };
  static expected = { valid: true };
}

module.exports = { RegisterSchema, RegisterValidStory };
