# 边界：0.1.0 做了什么、没做什么

## 定位

这是 **Linux 内核 + JavaScript 用户态** 的可行性原型，不是新的内核，也不是 Android 的克隆或完整发行版。Linux、glibc、Node 都是现成的；本仓库写的是启动链、系统 API、演示与验证。

## 已经实测的

- Linux 7.3.9-noctis 在 QEMU 里 boot 到 initramfs；自编译的内核（x86_64，16 核 host 上编出）。
- `/init` 静态 C 引导器 → `execve` Node → PID 1 是 JS（`pid=1`）。
- 进程：JS 子进程 alpha exit=11、beta exit=22（timer 生效）。
- Worker 线程：2 个 `worker_threads`；OS `gettid` 不同；`SharedArrayBuffer` + `Atomics` 计数 =2。
- 协程：生成器调度器轮转顺序完全符合预期。
- N-API `.node` 扩展经 dlopen 加载，调用 libc 的 uname/getpid/gettid；动态 ELF native-hello 退出码 42。
- 网络：内核 ip=dhcp → eth0 10.0.2.15；example.com HTTP 200；宿主到客机 hostfwd 的 HTTP 200（body pid=1）；宿主探针从客机可达。
- GRUB ISO 在 QEMU 上从光驱引导，同套用户态全部通过。

## 硬边界

- **内核是 Linux（C）**，不是 JS 内核；JS 只在用户态。没有 kernel module/JS-in-kernel。
- **Node 24.22.3 是官方 Linux x64 二进制**，不是自研 JS 引擎。N-API 扩展编译时与 Node 24 匹配（N-API 版本 8 起）；没有在其他引擎上测过。
- **无持久化**：根文件系统就是 initramfs（内存）。重启即丢 `/tmp` 写入；没有块设备、没有可写根盘、没有安装器。
- **没有用户/权限模型**：只有 root（uid 0），没有登录、没有隔离、没有沙箱策略（除 Linux 自身外）。
- **没有服务管理/包管理**：init.js 是写死的 6 个 phase；没有 systemd、没有开机自启服务、没有应用商店或 app 安装格式。
- **进程模型**：只有 `child_process.spawn`（新 JS 运行时 + 新状态）；没有从 JS heap fork、没有 execve 语义自定义、没有信号 e2e 测试。
- **线程**：是 Node 的 `worker_threads`（OS 线程），不是绿色线程；JS 主线程本身仍是单线程事件循环，只有 Worker 才并行。没做工作窃取/线程优先级。
- **协程**：单线程、协作式，`yield` 或 `await` 才切换；不能抢占 CPU 死循环。
- **网络**：只测 IPv4；没有 IPv6、防火墙、丢包/重传测试、TLS 服务端、WebSocket 或 UDP 业务。IPv4 地址由内核 ip=dhcp 得到；DNS 配置是 JS 写的。QEMU slirp 与 VMware NAT 的 IP 不同，不能写死。
- **图形界面**：没有。只有串口日志；ISO 另有 `console=tty0` 能出内核文字。没有 X11/Wayland/窗口系统。
- **Cordis**：未集成（用户明确为可选项）。
- **性能/压力/安全**：没做压力测试、长时间运行测试或安全审计；QEMU 中只跑了 2 vCPU / 1 GiB。
- **硬件**：只在 x86_64 的 QEMU（及 VMware 部署）验证，没有上物理机，也没测 ARM。

## 可复现性边界

- 内核由 Linux 7.3.9 官方源码 + `kernel/config`（`make olddefconfig` 后）编译；kernel 配置里关闭了 modules，网络驱动内建。
- initramfs 里的 glibc 2.44、libstdc++ 等运行库来自 Arch Linux 构建机当前版本；没有锁 Arch 包版本（所以只在同代 glibc 上验证）。
- dist 里的产物 + `dist/manifest.json` 有 sha256；重新构建不保证与它们字节级一致（工具链版本不同）。
- QEMU 自动验证在 Windows + QEMU 10.1.0 上跑过；Linux 上应该一样（未实测）。Windows DSH workspace-write 沙箱下 Node 的 stdout pipe spawn 会 EPERM，所以 qemu-test 用文件 stdio 读日志（这个坑只在 DSH 沙箱里有）。
