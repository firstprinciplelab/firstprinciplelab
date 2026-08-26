#ifndef ROUTER_H
#define ROUTER_H

#include <napi.h>
#include <map>
#include <string>
#include <vector>

struct Node {
    std::map<std::string, Node*> children; // Static matches (e.g. "users")
    Node* paramChild = nullptr;            // Dynamic match (e.g. ":id")
    Node* wildcardChild = nullptr;         // Wildcard match (e.g. "*")
    
    std::string paramName;                 // Stores "id" for ":id"
    Napi::FunctionReference* handler = nullptr;
    
    ~Node() {
        if (handler) delete handler;
        if (paramChild) delete paramChild;
        if (wildcardChild) delete wildcardChild;
        for (auto const& [key, val] : children) {
            delete val;
        }
    }
};

class NativeRouter : public Napi::ObjectWrap<NativeRouter> {
public:
    static Napi::Object Init(Napi::Env env, Napi::Object exports);
    NativeRouter(const Napi::CallbackInfo& info);
    ~NativeRouter();

private:
    static Napi::FunctionReference constructor;
    Node* root;

    // Helpers
    std::vector<std::string> Split(const std::string& path);

    // JS Methods
    void Insert(const Napi::CallbackInfo& info);
    Napi::Value Lookup(const Napi::CallbackInfo& info);
};

#endif