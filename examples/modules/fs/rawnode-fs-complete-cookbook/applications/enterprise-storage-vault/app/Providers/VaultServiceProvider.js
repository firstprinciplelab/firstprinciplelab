import VaultStorageService from '../Services/VaultStorageService.js';
export class VaultServiceProvider{constructor(app){this.app=app;}register(){this.app.singleton('vault.storage',()=>new VaultStorageService(this.app,{maxBytes:100*1024*1024}));}async boot(){this.app.resolve('vault.storage');}async teardown(){}}
export default VaultServiceProvider;
