# NOCTIS Linux / 夜序·Linux

**Linux 内核 + JavaScript 用户态**：内核用 Linux，开机后 PID 1、子进程与演示程序都用 JavaScript 写。0.1.0 是一份可在 QEMU 上启动的验证版。

## 0.1.0 里有什么

- **Linux 7.3.9-noctis**（x86_64，自编译）：内建 virtio-net 与 e1000、IP_PNP DHCP、initramfs、串口控制台。
- **JS PID 1**：initramfs 的 `/init` 经一个极小的 C 引导器 `execve` 到 Node 24.22.3，PID 1 从此是 JS 程序。
- **Worker 线程**：用 `node:worker_threads` 开真正的 OS 线程，`SharedArrayBuffer` + `Atomics` 共享计数。
- **默认 JS 程序**：`child_process.spawn` 启动的子进程是独立的 JS 程序（全新 JS 状态）。
- **系统 API**：`createSystemApi()` 提供 `info`、`native`、`spawn`、文件与网卡接口；底层经 N-API 扩展（dlopen）调用 libc。
- **动态链接二进制**：`/usr/bin/native-hello` 是动态链接 ELF（libc 2.44 + `/lib64/ld-linux-x86-64.so.2`），由 JS 通过系统 API 启动并拿回退出码。
- **网络**：内核 `ip=dhcp` 配好 eth0；JS 写 DNS 配置；能访问外网（example.com HTTP 200），也提供 0.0.0.0:8080 的 JS HTTP 服务。
- **协程**：生成器调度器（轮转或等 Promise），见 `src/lib/scheduler.js`。
- **可引导 ISO + VMware**：GRUB + 内核 + initramfs 的 ISO；在 VMware Workstation 26（BIOS、NAT）上同样 6/6 phase 通过，宿主请求 8080/whoami 得到 200。

## 快速开始

需要 Node.js 22+ 和 QEMU（`qemu-system-x86_64`）。构建产物在 `dist/`：

    npm test
    node tools/qemu-test.mjs        # 直接 -kernel / -initrd 启动
    node tools/qemu-test.mjs --iso  # 从 GRUB ISO 启动
    node tools/verify.mjs           # 单元测试 + QEMU + 产物哈希 + 公开扫描

手工启动（Linux/macOS 示例，Windows 换成 `qemu-system-x86_64.exe`）：

    qemu-system-x86_64 -machine pc -m 1024 -smp 2 \
      -kernel dist/bzImage -initrd dist/initramfs.cpio.gz \
      -append "console=ttyS0 rdinit=/init ip=dhcp" \
      -netdev user,id=n0 -device virtio-net-pci,netdev=n0 -nographic

## 文档

- [架构与启动链](docs/architecture.md)
- [JS 系统 API](docs/system-api.md)
- [验证与构建](docs/verification.md)（含 VMware 部署步骤）
- [边界：没做什么](docs/boundaries.md)

## 边界

这不是新的内核，也不是 Android 的克隆；Linux 仍是内核，Node 仍是现成运行时。它是「JS 作为默认用户态语言」的 Linux 发行版原型：rootfs 在 initramfs 里（内存态、无持久盘），没有包管理、用户或服务管理。Cordis 本轮未集成（用户列为可选项）。详见 [docs/boundaries.md](docs/boundaries.md)。

## 许可证

MIT © 2026 Qeggs
