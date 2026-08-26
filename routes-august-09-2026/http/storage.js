'use strict';
import AssetController from '#app/Http/Controllers/Storage/AssetController.js';
import UploadController from '#app/Http/Controllers/Storage/UploadController.js';
import DownloadController from '#app/Http/Controllers/Storage/DownloadController.js';
export default function storageRoutes(Route) { Route.get('/storage/assets', [AssetController, 'index']).middleware('auth'); Route.get('/storage/assets/:uri', [AssetController, 'show']).middleware('auth'); Route.post('/storage/uploads/:definition', [UploadController, 'store']).middleware('auth'); Route.get('/storage/download/:uri', [DownloadController, 'show']).middleware('auth'); }
