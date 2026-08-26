'use strict';
export class TcpReleaseGate { evaluate(input={}){const blockers=[];for(const [name,value] of Object.entries(input)){if(value&&value.ok===false)blockers.push({code:`TCP_RELEASE_${name.toUpperCase()}`,message:`TCP release check [${name}] failed.`,details:value.issues||value.blockers||[]});}return{ok:blockers.length===0,blockers,evidence:{generatedAt:new Date().toISOString(),checks:Object.keys(input)}};} }
export default TcpReleaseGate;
