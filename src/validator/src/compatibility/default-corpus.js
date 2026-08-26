'use strict';

module.exports = Object.freeze([
  Object.freeze({ id: 'required.valid', schema: { name: 'required|string|minLength:2' }, input: { name: 'RawNode' } }),
  Object.freeze({ id: 'required.invalid', schema: { name: 'required|string|minLength:2' }, input: { name: '' } }),
  Object.freeze({ id: 'email.invalid', schema: { email: 'required|string|email' }, input: { email: 'not-an-email' } }),
  Object.freeze({ id: 'numeric.bounds', schema: { age: 'required|integer|min:18|max:120' }, input: { age: 17 } }),
  Object.freeze({ id: 'unknown.strip', schema: { name: 'required|string' }, input: { name: 'RawNode', unexpected: true }, profiles: ['strict'] }),
  Object.freeze({ id: 'relational.same', schema: { password: 'required|string|minLength:8', confirmation: 'required|string|same:password' }, input: { password: 'password1', confirmation: 'password2' }, profiles: ['strict', 'enterprise'] }),
  Object.freeze({ id: 'nested.object', schema: { profile: { type: 'object', schema: { name: 'required|string|minLength:2' } } }, input: { profile: { name: 'R' } }, profiles: ['strict', 'enterprise'] }),
  Object.freeze({ id: 'nullable', schema: { nickname: 'nullable|string|minLength:2' }, input: { nickname: null }, profiles: ['strict', 'enterprise'] }),
]);
