"use strict";
export default class AuthenticateSocket {
    async handle(request, response, next) {
        if (!request.user) {
            response?.error?.("Authentication required.", { code: "WS_UNAUTHENTICATED" });
            return;
        }
        return next();
    }
}
