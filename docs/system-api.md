# JS 系统 API

initramfs 中仓库的 `src/` 被镜像到 `/etc/noctis/`。所以系统 API 的导入路径是 `/etc/noctis/lib/system.js`。

## 一步上手

    import { createSystemApi } from "/etc/noctis/lib/system.js";

    const api = createSystemApi();
    console.log(api.info());                 // 内核 / PID / CPU / Node 版本
    console.log(api.native.uname());         // Linux syscall uname
    console.log(api.native.gettid());        // OS 线程 id（在 Worker 里会不同）
    const result = await api.spawn("/usr/bin/native-hello", ["from-js"]);
    console.log(result.code, result.stdout);

## createSystemApi() 返回的对象

| 成员 | 说明 |
|---|---|
| `version` | 字符串，当前 `0.1.0` |
| `info()` | `{ name, version, pid, ppid, uid, kernel, arch, hostname, cpus, node }` |
| `native.getpid()` | 通过 N-API 调 libc `getpid()` |
| `native.getppid()` | `getppid()` |
| `native.getuid()` | `getuid()` |
| `native.gettid()` | `syscall(SYS_gettid)`，真实 OS 线程 id |
| `native.uname()` | `{ sysname, nodename, release, version, machine }` |
| `readFile(file)` / `writeFile(file, data)` / `readdir(dir)` | 直接使用 `node:fs` |
| `interfaces()` | `os.networkInterfaces()` 的结果 |
| `spawn(file, args = [], options = {})` | Promise，解析为 `{ code, signal, stdout, stderr }`；用管道收集子进程输出 |

N-API 扩展的二进制在 `/usr/lib/noctis/native/noctis_native.node`，源码在 [native/noctis_native.c](../native/noctis_native.c)。它由 Node 的 `dlopen` 在第一次 `require` 时加载。

## 还可以直接用 Node 内建模块

系统 API 不是替代品：Node 的内建模块就是 Linux 系统调用的高一层入口。演示里直接用了：

- `node:fs`（读写 `/tmp`、查看 `/proc`）
- `node:child_process`（`spawn` 子进程）
- `node:worker_threads`（Worker、`SharedArrayBuffer`、`Atomics`）
- `node:http` / `node:net`（HTTP 服务与请求）
- `node:os`（`release()`、`cpus()`、`networkInterfaces()`）

## Worker 线程示例

    import { Worker } from "node:worker_threads";
    const shared = new SharedArrayBuffer(4);
    const worker = new Worker(new URL("./worker.js", import.meta.url), {
      workerData: { shared, label: "A" },
    });
    worker.on("message", (message) => console.log(message));

worker 入口里可以用 `parentPort.postMessage()` 回传、用 `Atomics.add(new Int32Array(shared), 0, 1)` 访问共享内存。演示见 [src/demos/threads.js](../src/demos/threads.js) 与 [src/workers/sum-worker.js](../src/workers/sum-worker.js)。

## 原生与动态链接

- `native-hello`：普通动态链接 ELF，PT_INTERP 是 `/lib64/ld-linux-x86-64.so.2`；在 guest 里报告 `libc=2.44`。
- `noctis_native.node`：N-API 原生扩展，同样动态链接到 guest 里的 glibc。
- 两个都由 JS 侧路径触发：`spawn` 运行 ELF；`createSystemApi()` 里 `createRequire(import.meta.url)` 加载 `.node`。

## 目前没有的东西

没有自定义系统调用 ABI，没有 C 头文件 SDK，没有把 API 做进内核模块；「系统 API」目前就是本仓库的 JS 模块 + Node 内建模块 + 一个 N-API 扩展。详见 [boundaries.md](boundaries.md)。
