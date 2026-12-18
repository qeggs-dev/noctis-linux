import { createSystemApi } from '../lib/system.js';

export async function runNativeDemo(emit) {
  const api = createSystemApi();
  const info = api.info();
  emit('[sysapi] noctis.info name=' + info.name + ' pid=' + info.pid + ' kernel=' + info.kernel + ' hostname=' + info.hostname + ' cpus=' + info.cpus + ' node=' + info.node);

  const uname = api.native.uname();
  emit('[sysapi] native addon via dlopen: getpid=' + api.native.getpid() + ' gettid=' + api.native.gettid() + ' uname=' + uname.sysname + ' ' + uname.release + ' ' + uname.machine);

  const nativeRun = await api.spawn('/usr/bin/native-hello', ['from-js']);
  if (nativeRun.code !== 42) {
    throw new Error('native-hello exit=' + nativeRun.code + ' stderr=' + nativeRun.stderr);
  }
  emit('[native] dynamic ELF exit=' + nativeRun.code + ' stdout=' + nativeRun.stdout.trim());
  return { info, uname, exitCode: nativeRun.code, stdout: nativeRun.stdout.trim() };
}
