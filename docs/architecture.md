# 架构

## 一句话

NOCTIS Linux 0.1.0 是一个 Linux 内核 + JavaScript 用户态的 x86_64 系统原型：内核和驱动由 Linux 7.3.9-noctis 提供，开机后的 PID 1 与所有演示程序都是 JavaScript，通过 Node.js 24 运行时调用 Linux 系统调用。

## 启动链

1. 引导器（QEMU 的 `-kernel`/`-initrd`，或 ISO 里的 GRUB）把 bzImage 与 initramfs 放进内存。
2. Linux 解包 initramfs 作为 rootfs，执行 `/init`。它是一个静态链接的 C 程序（`boot/sysinit.c`），只做三件事：
   - 挂载 `/proc`、`/sys`、`/dev` (devtmpfs)、`/tmp`、`/run`；
   - `sethostname("noctis")`；
   - `execve("/usr/bin/node", ["/etc/noctis/init.js"])`。
3. `execve` 不改变 PID：从此 PID 1 就是一个 Node.js 进程，执行 JavaScript 用户态入口 `src/init.js`。
4. init.js 依次跑 fs、coroutine、threads、processes、native、network 六个阶段，最后在 0.0.0.0:8080 上留一个 JS HTTP 服务，打印 `[[NOCTIS_READY]]` 并等待。

## 分层

    JavaScript 程序（PID 1、子进程、Worker、HTTP 服务、系统 API 调用）
        │  Node built-ins: node:fs / node:net / node:http / node:child_process / node:worker_threads
        │  本仓库系统 API: src/lib/system.js (createSystemApi)
        │  N-API 原生扩展: noctis_native.node (dlopen)
    Node.js 24.22.3 (Linux x64 官方二进制) + glibc 2.44（动态链接）
        │  Linux 系统调用 ABI
    Linux 7.3.9-noctis（调度、内存、中断、驱动、TCP/IP、VFS）
        │
    QEMU（user networking）/ VMware（NAT）/ 物理 x86_64 硬件

## initramfs 里的东西

    /init                                      静态 C 引导器（boot/sysinit.c）
    /usr/bin/node                              Node 24.22.3 官方 Linux x64 二进制
    /usr/lib/{libc.so.6,libstdc++.so.6,...}     glibc 2.44 及其它运行库
    /lib64/ld-linux-x86-64.so.2                ELF 动态加载器
    /etc/noctis/                               本仓库 src/ 的 JS 用户态
    /usr/bin/native-hello                      动态链接 ELF 演示
    /usr/lib/noctis/native/noctis_native.node  N-API 扩展
    /tmp /run                                  tmpfs（由 sysinit 挂载）

## 子系统

### 进程

- PID 1 是 JS。
- `child_process.spawn(process.execPath, [childPath, label])` 创建新的 Linux 进程；新进程是独立的 Node 运行时 + 全新 JS 状态（不是从父进程复制 JS heap 的 fork）。
- 实测 alpha exit=11、beta（`setTimeout` 25ms 后）exit=22；PID 1 用等待子进程退出的 Promise 拿回退出码；进程 pid 由运行中的 Linux 分配（不固定）。
- 内核负责调度；QEMU 里给了 2 个 vCPU。

### 线程（Worker）

- 用 `node:worker_threads` 开 OS 线程；每个 Worker 有独立的 V8 isolate 与事件循环。
- `SharedArrayBuffer` + `Atomics` 在两个 worker 之间共享计数（=2）；N-API 的 `gettid` 证明 OS 线程 id 不同（某次运行：主线程 1，worker 73 与 74）。
- Worker 里同样可以 `require` N-API 扩展。

### 协程

- `src/lib/scheduler.js` 的 `CoroutineScheduler`：生成器函数 `yield` 一次就让出给就绪队列；`yield` thenable 时挂起等 Promise。
- 演示顺序 `A1 B1 C1 A2 B2 C2 A3 B3 C3`（3 个协程 × 3 步），共 12 次 next（9 次 yield + 3 次完成）。
- 这是单线程协作式调度，不是内核线程。

### 系统 API 与原生

- `src/lib/system.js` 的 `createSystemApi()` 返回冻结的 API 对象（`info`、`native`、`readFile`/`writeFile`/`readdir`、`interfaces`、`spawn`）。
- `api.native.*` 来自 N-API 扩展 `native/noctis_native.c`：`getpid`、`getppid`、`getuid`、`gettid`、`uname`；由 Node 在运行时 dlopen 加载。
- `/usr/bin/native-hello` 是普通动态链接 ELF（PT_INTERP=/lib64/ld-linux-x86-64.so.2，链接 libc 2.44）。JS 用 `api.spawn()` 运行它，得到 stdout 与退出码 42。
- 系统调用本身由 glibc 转给 Linux；我们没有新增内核 ABI，也没有自己实现系统调用表。

### 网络

- 内核命令行 `ip=dhcp` 用 CONFIG_IP_PNP_DHCP 配置 eth0（QEMU user net 下 10.0.2.15/24，网关 10.0.2.2）；不需要用户态 DHCP 客户端。
- JS 读 `/proc/net/route` 写 `/etc/resolv.conf`：QEMU slirp 用 10.0.2.3；其他 NAT（VMware）用默认网关地址作 DNS，再加 10.0.2.3 兜底。
- 实测：出站 `http://example.com/` 200；访问宿主 HTTP 探针 `10.0.2.2:<port>` 200；QEMU hostfwd 从宿主请求客机 8080/whoami 得到 `{"pid":1,...}`。
- 8080 的 HTTP 服务写在 `src/demos/network.js` 里，纯 `node:http`。

## 为什么算「JS-OS」

照着「Android 把 Java 当默认运行时语言」的意思：用户可见的入口、进程、系统服务与演示默认都是 JS，运行时是现成的二进制（Node）。需要原生时走动态链接：N-API 的 `.node` 扩展（dlopen 加载）与动态链接 ELF 都能用。Linux 内核与 Node 运行时都不是我们重写的；我们做的是系统层与启动链。

## Cordis

未集成。用户明确 Cordis 为可选项。系统 API 是普通 ESM 模块，后续可把服务包成 Cordis 插件。
