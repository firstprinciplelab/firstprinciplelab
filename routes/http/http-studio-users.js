'use strict';
import { Router } from '#Router';
import HttpStudioUsersController from '#app/Http/Controllers/HttpStudioUsersController.js';
import StoreStudioUserEndpoint from '#app/Http/Endpoints/Studio/StoreStudioUserEndpoint.js';
StoreStudioUserEndpoint.registerServer(Router, [HttpStudioUsersController, 'store']);
