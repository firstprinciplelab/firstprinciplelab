'use strict';
export class ConfigLintReport {
  constructor(issues=[]){this.issues=issues.map((issue)=>Object.freeze({...issue}));}
  get errors(){return this.issues.filter((i)=>i.severity==='error');}
  get warnings(){return this.issues.filter((i)=>i.severity==='warning');}
  get infos(){return this.issues.filter((i)=>i.severity==='info');}
  get ok(){return this.errors.length===0;}
  toJSON(){const byCode=Object.create(null);for(const issue of this.issues)byCode[issue.code]=(byCode[issue.code]||0)+1;return{ok:this.ok,errors:this.errors.length,warnings:this.warnings.length,infos:this.infos.length,total:this.issues.length,byCode:Object.fromEntries(Object.entries(byCode).sort()),issues:this.issues};}
}
export default ConfigLintReport;
