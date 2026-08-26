#include <napi.h>
#include "router.h"

Napi::Object InitAll(Napi::Env env, Napi::Object exports) {
    return NativeRouter::Init(env, exports);
}

NODE_API_MODULE(rawnative, InitAll)
