'use strict';
import { estimateBytes } from '../support/index.js';
export class HttpContractTestHarness {
  test(endpoint,request={},response={}){const contract=typeof endpoint?.describe==='function'?endpoint.describe():endpoint;const issues=[];if(estimateBytes(request.body)>Number(contract?.request?.maxBytes||0)&&contract?.request?.maxBytes)issues.push({code:'HTTP_TEST_REQUEST_TOO_LARGE'});if(estimateBytes(response.body)>Number(contract?.response?.maxBytes||0)&&contract?.response?.maxBytes)issues.push({code:'HTTP_TEST_RESPONSE_TOO_LARGE'});if(response.status&&contract?.response?.status&&Number(response.status)!==Number(contract.response.status))issues.push({code:'HTTP_TEST_STATUS_MISMATCH'});return{ok:issues.length===0,issues,contract:contract?.id||null};}
}
export default HttpContractTestHarness;
