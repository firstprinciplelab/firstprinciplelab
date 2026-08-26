export class VaultArchiveController{constructor(vault){this.vault=vault;}async store(req){return{status:202,body:await this.vault.archive({tenantId:req.tenantId,userId:req.user.id,roles:req.user.roles,path:req.params.path,removeSource:req.body?.removeSource===true,signal:req.signal,requestId:req.id})};}}
export default VaultArchiveController;
