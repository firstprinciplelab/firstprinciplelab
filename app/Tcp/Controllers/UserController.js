"use strict";
import Controller from "./Controller.js";

export default class UserController extends Controller {
    async show(request) {
        return { id: request.params.id, transport: "tcp-rpc" };
    }
    async presence(request) {
        return { accepted: true, socketId: request.socket?.id, payload: request.payload };
    }
}
