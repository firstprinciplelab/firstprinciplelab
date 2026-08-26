import api from '../../extended-json.js';
export const { EJSON, parse, stringify, serialize, deserialize } = api;
export default api.EJSON || api;
