'use strict';
export class TcpContractTestHarness { constructor(options={}){this.manager=options.manager;} async validate(id){const definition=await this.manager.show(id);const report=await this.manager.validate({strict:true});return{definition,issues:report.issues.filter((issue)=>issue.definition===definition.id),ok:!report.issues.some((issue)=>issue.definition===definition.id&&issue.severity==='error')};} }
export default TcpContractTestHarness;
