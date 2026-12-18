#define NAPI_VERSION 8
#include <node_api.h>
#include <sys/syscall.h>
#include <sys/utsname.h>
#include <unistd.h>

static napi_value get_pid(napi_env env, napi_callback_info info) {
  napi_value result;
  napi_create_int32(env, (int)getpid(), &result);
  return result;
}

static napi_value get_ppid(napi_env env, napi_callback_info info) {
  napi_value result;
  napi_create_int32(env, (int)getppid(), &result);
  return result;
}

static napi_value get_uid(napi_env env, napi_callback_info info) {
  napi_value result;
  napi_create_int32(env, (int)getuid(), &result);
  return result;
}

static napi_value get_tid(napi_env env, napi_callback_info info) {
  napi_value result;
  napi_create_int32(env, (int)syscall(SYS_gettid), &result);
  return result;
}

static void set_string(napi_env env, napi_value object, const char *key, const char *value) {
  napi_value text;
  napi_create_string_utf8(env, value, NAPI_AUTO_LENGTH, &text);
  napi_set_named_property(env, object, key, text);
}

static napi_value get_uname(napi_env env, napi_callback_info info) {
  struct utsname uts;
  if (uname(&uts) != 0) {
    napi_throw_error(env, NULL, "uname failed");
    return NULL;
  }
  napi_value object;
  napi_create_object(env, &object);
  set_string(env, object, "sysname", uts.sysname);
  set_string(env, object, "nodename", uts.nodename);
  set_string(env, object, "release", uts.release);
  set_string(env, object, "version", uts.version);
  set_string(env, object, "machine", uts.machine);
  return object;
}

static void add_function(napi_env env, napi_value exports, const char *name, napi_callback callback) {
  napi_value function;
  napi_create_function(env, name, NAPI_AUTO_LENGTH, callback, NULL, &function);
  napi_set_named_property(env, exports, name, function);
}

NAPI_MODULE_INIT() {
  add_function(env, exports, "getpid", get_pid);
  add_function(env, exports, "getppid", get_ppid);
  add_function(env, exports, "getuid", get_uid);
  add_function(env, exports, "gettid", get_tid);
  add_function(env, exports, "uname", get_uname);
  return exports;
}
