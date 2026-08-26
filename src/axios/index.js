'use strict';

import LegacyAxios from './src/compat/v1/LegacyAxios.cjs';
import defaultConfig from './config/axios.js';
import { AxiosManager, HttpFacade, HttpClient } from './src/enterprise/index.js';

export * from './src/enterprise/index.js';
export { defaultConfig as axiosConfig };

export const Axios = LegacyAxios;
export { LegacyAxios };
export const axios = new LegacyAxios();
export const app = new LegacyAxios();
export const manager = new AxiosManager({ config: defaultConfig, default: defaultConfig.default });
export const Http = new HttpFacade(manager);
export const http = Http;

export function createLegacyAxios(options = {}) { return new LegacyAxios(options); }
export function createAxios(options = {}) { return new HttpClient(options); }
export function createHttpClient(options = {}) { return new HttpClient(options); }
export function createHttp(options = {}) {
  const localManager = options.manager || new AxiosManager(options);
  return new HttpFacade(localManager);
}

export default LegacyAxios;
