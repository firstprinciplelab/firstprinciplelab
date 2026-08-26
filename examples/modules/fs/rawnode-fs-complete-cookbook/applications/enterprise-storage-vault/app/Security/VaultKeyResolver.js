import { createHash } from 'node:crypto';
function derive(label){return createHash('sha256').update(`rawnode-vault:${label}`).digest();}
export class VaultKeyResolver {
  constructor(options={}){this.primary=options.primary||'vault-k1';this.keys=new Map((options.keys||[this.primary]).map((id)=>[id,derive(id)]));this.revoked=new Set(options.revoked||[]);}
  resolve = (context={}) => {const requested=context.encryption?.keyId||context.keyId||this.primary;if(this.revoked.has(requested)||!this.keys.has(requested))return null;return{key:this.keys.get(requested),keyId:requested};};
  rotate(id){this.keys.set(id,derive(id));this.primary=id;return this;}
  revoke(id){this.revoked.add(id);return this;}
  diagnostics(){return{primary:this.primary,keyIds:[...this.keys.keys()],revoked:[...this.revoked],keyMaterial:'[redacted]'};}
}
export default VaultKeyResolver;
