'use strict';
export class TcpGenerationTransaction { constructor(plan){this.plan=plan;this.state='planned';} mark(state){this.state=state;return this;} toJSON(){return{state:this.state,...this.plan};} }
export default TcpGenerationTransaction;
