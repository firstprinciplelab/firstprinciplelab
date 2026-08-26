'use strict';
export default class RequireValidatedPeer { async handle(request, next){if(request.validated!==true){const error=new Error('Validated UDP peer required.');error.code='UDP_PEER_NOT_VALIDATED';throw error;}return next();} }
