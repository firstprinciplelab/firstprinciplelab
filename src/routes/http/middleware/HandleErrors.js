export class HandleErrors {
  async handle(request, next) {
    try {
      return await next(request);
    } catch (e) {
      console.error('[Rawnode Error]', e);
      
      // If we have a Response object in scope, use it, or create a generic one
      // Since 'next' returns the response, if it fails, we construct a new error response.
      
      // Note: In our architecture, the 'response' wrapper might be passed via context 
      // or we return a new structure the server knows how to send.
      // For simplicity, we assume we return an object/response that the server handles.
      
      return {
        status: 500,
        body: { error: 'Internal Server Error', message: e.message }
      };
    }
  }
}


