'use strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const api = require('./CompatibilityProfile.js');
export const BSON_PROFILES = api.BSON_PROFILES;
export const resolveBsonProfile = api.resolveBsonProfile;
export const mergeBsonConfiguration = api.mergeBsonConfiguration;
export default resolveBsonProfile;
