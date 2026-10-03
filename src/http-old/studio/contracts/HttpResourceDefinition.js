'use strict';
import HttpDefinition from './HttpDefinition.js';
export class HttpResourceDefinition extends HttpDefinition { static kind='resource'; static transform(value){return value;} static collection(values=[]){return values.map((value)=>this.transform(value));} }
export default HttpResourceDefinition;
