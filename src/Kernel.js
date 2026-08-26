import { Request } from './Request.js';
import { Response } from './Response.js';

export class Kernel {
  constructor(app, router) {
    this.app = app;
    this.router = router;
    this.middleware = []; // Global middleware
  }

  async handle(rawReq, rawRes) {
    // 1. Zero-Await Instantiation
    const request = Request.capture(rawReq);
    const response = new Response(rawRes);
    
    this.app.instance('request', request);

    try {
        // 2. Direct Dispatch 
        // We assume global middleware is registered in the Router for compilation
        return await this.router.dispatch(request, response);
    } catch (err) {
        console.error(err);
        response.status(500).json({ error: 'Internal Server Error' });
    }
  }
}