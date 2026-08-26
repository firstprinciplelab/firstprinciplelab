'use strict';
const Axios = require('./compat/v1/LegacyAxios.cjs');
module.exports = Axios;
module.exports.Axios = Axios;
module.exports.LegacyAxios = Axios;
module.exports.axios = new Axios();
module.exports.app = new Axios();
module.exports.createAxios = (options = {}) => new Axios(options);
module.exports.loadEnterprise = () => import('./enterprise/index.js');
