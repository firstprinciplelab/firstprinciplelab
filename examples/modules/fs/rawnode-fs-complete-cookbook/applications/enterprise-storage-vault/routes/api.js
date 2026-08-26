export default [
 {method:'PUT',path:'/vault/*path',controller:'VaultUploadController@store',middleware:['auth','tenant','can:vault.write']},
 {method:'GET',path:'/vault/*path',controller:'VaultDownloadController@show',middleware:['auth','tenant','can:vault.read']},
 {method:'POST',path:'/vault/*path/presign',controller:'VaultDownloadController@temporary',middleware:['auth','tenant','can:vault.presign']},
 {method:'POST',path:'/vault/*path/archive',controller:'VaultArchiveController@store',middleware:['auth','tenant','can:vault.archive']},
];
