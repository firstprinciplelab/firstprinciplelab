import { EJSON as EJSONApiValue, type EJSONApi } from './index.js';

export { EJSON, type EJSONApi } from './index.js';
export const parse: EJSONApi['parse'];
export const stringify: EJSONApi['stringify'];
export const serialize: EJSONApi['serialize'];
export const deserialize: EJSONApi['deserialize'];
export default EJSONApiValue;
