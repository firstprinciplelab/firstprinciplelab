'use strict';
export class TcpLintReport { constructor(issues=[]){this.issues=issues;} toJSON(){const counts={info:0,warning:0,error:0,critical:0};for(const issue of this.issues)counts[issue.severity]=(counts[issue.severity]||0)+1;return{ok:counts.error===0&&counts.critical===0,counts,issues:this.issues};} }
export default TcpLintReport;
