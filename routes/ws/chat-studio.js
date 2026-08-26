"use strict";
import { WsRouteFacade as Ws } from "#routes-ws";
import ChatApplication from "#app-ws/Applications/ChatApplication.js";
ChatApplication.register(Ws);
