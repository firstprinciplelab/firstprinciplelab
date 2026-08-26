export default [
  { method: 'GET', path: '/products/:productId/media', controller: 'MediaPageController@index', middleware: ['auth'] },
  { method: 'POST', path: '/products/:productId/media', controller: 'MediaUploadController@store', middleware: ['auth', 'can:media.upload'] },
  { method: 'GET', path: '/media/*path', controller: 'MediaDownloadController@show', middleware: [] },
  { method: 'DELETE', path: '/media/*path', controller: 'MediaDownloadController@destroy', middleware: ['auth', 'can:media.delete'] },
];
