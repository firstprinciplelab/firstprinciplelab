'use strict';
export class ResponsiveMatrixManager { constructor(options={}){this.matrix=options.matrix;this.runner=options.runner;} build(input={}){return this.matrix.build(input);} run(contract,evidence,context={}){return this.runner.run(contract,evidence,context);} } export default ResponsiveMatrixManager;
