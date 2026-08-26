#include "router.h"
#include <sstream>

Napi::FunctionReference NativeRouter::constructor;

Napi::Object NativeRouter::Init(Napi::Env env, Napi::Object exports) {
    Napi::HandleScope scope(env);

    Napi::Function func = DefineClass(env, "NativeRouter", {
        InstanceMethod("insert", &NativeRouter::Insert),
        InstanceMethod("lookup", &NativeRouter::Lookup)
    });

    constructor = Napi::Persistent(func);
    constructor.SuppressDestruct();

    exports.Set("NativeRouter", func);
    return exports;
}

NativeRouter::NativeRouter(const Napi::CallbackInfo& info) : Napi::ObjectWrap<NativeRouter>(info) {
    this->root = new Node();
}

NativeRouter::~NativeRouter() {
    delete this->root;
}

// Helper: Split string by '/'
// C++ doesn't have a built-in string split, so we roll our own fast one.
std::vector<std::string> NativeRouter::Split(const std::string& path) {
    std::vector<std::string> segments;
    std::stringstream ss(path);
    std::string segment;
    
    while (std::getline(ss, segment, '/')) {
        if (!segment.empty()) {
            segments.push_back(segment);
        }
    }
    return segments;
}

// insert("GET", "/users/:id", handler)
void NativeRouter::Insert(const Napi::CallbackInfo& info) {
    std::string method = info[0].As<Napi::String>().Utf8Value(); // Currently unused, but good for expansion
    std::string path = info[1].As<Napi::String>().Utf8Value();
    Napi::Function handler = info[2].As<Napi::Function>();

    std::vector<std::string> segments = Split(path);
    Node* current = this->root;

    for (const std::string& segment : segments) {
        if (segment[0] == ':') {
            // Dynamic Parameter
            if (!current->paramChild) {
                current->paramChild = new Node();
                current->paramChild->paramName = segment.substr(1); // remove ':'
            }
            current = current->paramChild;
        } 
        else if (segment == "*") {
            // Wildcard
            if (!current->wildcardChild) {
                current->wildcardChild = new Node();
            }
            current = current->wildcardChild;
        } 
        else {
            // Static Segment
            if (current->children.find(segment) == current->children.end()) {
                current->children[segment] = new Node();
            }
            current = current->children[segment];
        }
    }

    if (current->handler) delete current->handler;
    current->handler = new Napi::FunctionReference();
    *current->handler = Napi::Persistent(handler);
}

// lookup("GET", "/users/123")
// Returns: { handler: Function, params: { id: "123" } } OR null
Napi::Value NativeRouter::Lookup(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    std::string path = info[1].As<Napi::String>().Utf8Value();

    std::vector<std::string> segments = Split(path);
    Node* current = this->root;
    
    // Create params object to populate
    Napi::Object params = Napi::Object::New(env);

    for (const std::string& segment : segments) {
        // 1. Try Exact Match
        auto it = current->children.find(segment);
        if (it != current->children.end()) {
            current = it->second;
        } 
        // 2. Try Parameter Match
        else if (current->paramChild) {
            current = current->paramChild;
            params.Set(current->paramName, segment);
        }
        // 3. Try Wildcard Match
        else if (current->wildcardChild) {
            current = current->wildcardChild;
            // Wildcards typically match everything remaining, loop breaks here in simple implementation
            // But for path/* we just continue or stop depending on logic.
            // For now, let's assume * matches one segment or we treat it as catch-all end.
        }
        else {
            return env.Null(); // No match
        }
    }

    if (current->handler) {
        Napi::Object result = Napi::Object::New(env);
        result.Set("handler", current->handler->Value());
        result.Set("params", params);
        return result;
    }

    return env.Null();
}