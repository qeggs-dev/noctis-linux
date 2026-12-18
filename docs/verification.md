# 验证与构建

## 已验证环境

- 宿主：Windows 10 x64，Node.js 24.22.3，QEMU 10.1.0，VMware Workstation 26.0.0。
- 内核编译机：Arch Linux x86_64（16 vCPU）。
- 客机：Linux 7.3.9-noctis x86_64，2 vCPU，1 GiB。

## 一键验证

    npm test
    node tools/qemu-test.mjs        # QEMU -kernel/-initrd 直启
    node tools/qemu-test.mjs --iso  # QEMU 从 GRUB ISO 引导
    node tools/verify.mjs --iso     # 单测 + 产物哈希 + 内核配置 + 公开扫描 + 两条 QEMU 路径

`verify.mjs --iso` 在 0.1.0 的最终运行输出为 `VERIFY PASS (direct + ISO)`。

## 0.1.0 实测结果

| 检查 | 结果 |
|---|---|
| `node --test --test-isolation=none tests` | 5 tests / 5 pass（scheduler 3 + cmdline 2） |
| QEMU 直启（-kernel + -initrd） | PASS，6/6 phase，hostfwd HTTP 200，宿主机探针命中 1 次，example.com 200 |
| QEMU GRUB ISO 引导 | PASS，6/6 phase，hostfwd HTTP 200，example.com 200 |
| VMware Workstation 26（BIOS/NAT，GRUB ISO） | PASS，6/6 phase，example.com 200，宿主请求客机 8080/whoami → 200 且 pid=1 |
| 内核配置关键项 | 18 项全有（virtio-net/e1000、IP_PNP DHCP、initramfs、devtmpfs、串口、epoll 等） |
| 公开脱敏扫描 | 33 个文件，0 命中 |
| 产物哈希 | 与 dist/manifest.json 一致 |

一次 QEMU 直启的关键序列（完整日志在 dist/qemu-serial.log；线程/pid 数字每次运行会变）：

    [boot] kernel=7.3.9-noctis arch=x64 hostname=noctis
    [boot] PID 1 is JS: pid=1 uid=0 node=v24.22.3 cpus=2
    [fs] write/read/unlink ok: "hello from JS pid 1" (20 bytes)
    [coro] round-robin order=A1 B1 C1 A2 B2 C2 A3 B3 C3
    [thread] main threadId=0 workers=A:1:tid=73,B:2:tid=74
    [thread] shared counter=2 sums=124999750000,124999750000 exits=0,0
    [proc] PID 1 is JavaScript: pid=1 ppid=0
    [proc] exits alpha=11 beta=22
    [sysapi] native addon via dlopen: getpid=1 gettid=1 uname=Linux 7.3.9-noctis x86_64
    [native] dynamic ELF exit=42 stdout=[native] dynamic ELF pid=89 libc=2.44 kernel=7.3.9-noctis argv1=from-js
    [net] interfaces lo=127.0.0.1/255.0.0.0 eth0=10.0.2.15/255.255.255.0
    [net] host-http status=200 body={"from":"host","path":"/ping?from=noctis","hits":1}
    [net] internet-http example.com status=200 bytes=577
    [net] js-http listening 0.0.0.0:8080
    [init] phases=6 passed=6 failures=[]
    [[NOCTIS_READY]]

`qemu-test.mjs` 还从宿主请求 `http://127.0.0.1:<hostfwd>/whoami`，断言 JSON 的 `pid === 1`、`os === "NOCTIS Linux"`，并核对 kernel 字符串一致。

## dist 产物（见 dist/manifest.json）

| 文件 | 字节 | sha256 |
|---|---|---|
| dist/bzImage | 15,025,152 | 5dfef4f62206c6a439444820b9a293fb683804b72bb3fa38180ede7e95195eb1 |
| dist/initramfs.cpio.gz | 49,377,809 | 806398b1bc58b1671268c0db07bf419650b2c8f3076401319e283cc2cb274df2 |
| dist/noctis-linux-0.1.0.iso | 98,189,312 | 7dd2507894a94483f0e0a8e77fe88b63b169a43b2c4dda9e27aeac9abea8c492 |

## 内核是怎么编的

Linux 7.3.9 官方源码 tarball，sha256 `0b4e36affa68dcfe85fee4575e1760060fbf5d47b1794d63f9509c1a5dcc34ae`。在源码根目录：

    make defconfig
    scripts/config --disable MODULES
    scripts/config --enable VIRTIO_NET --enable VIRTIO_PCI --enable VIRTIO_BLK --enable VIRTIO_CONSOLE --enable E1000 --enable E1000E
    scripts/config --enable IP_PNP --enable IP_PNP_DHCP --enable PACKET --enable UNIX --enable BINFMT_SCRIPT --enable BINFMT_ELF
    scripts/config --enable DEVTMPFS --enable DEVTMPFS_MOUNT --enable TMPFS --enable PROC_FS --enable SYSFS
    scripts/config --enable SERIAL_8250 --enable SERIAL_8250_CONSOLE --enable BLK_DEV_INITRD --enable RD_GZIP
    scripts/config --enable FUTEX --enable EPOLL --enable SIGNALFD --enable TIMERFD --enable EVENTFD --enable INOTIFY_USER
    scripts/config --enable NET --enable INET --enable NETDEVICES --enable ETHERNET --enable TTY --enable VT
    scripts/config --set-str LOCALVERSION "-noctis"
    scripts/config --set-str DEFAULT_HOSTNAME "noctis"
    make olddefconfig
    make -j16 bzImage

`kernel/config` 就是 `make olddefconfig` 之后的 .config；产物是 arch/x86/boot/bzImage（拷到 dist/bzImage）。

## initramfs 是怎么打的

- 官方 Node.js 24.22.3 的 Linux x64 tarball → `/usr/bin/node`；把 `ldd` 列出的库（libc、libstdc++、libm、libgcc_s、libpthread、libdl、ld-linux）放进 `/usr/lib` 和 `/lib64`；CA 证书进 `/etc/ssl/certs`。
- `gcc -O2 -static -s -Wall -o init boot/sysinit.c` → `/init`。
- `gcc -O2 -Wall -o native-hello native/native-hello.c` → `/usr/bin/native-hello`（动态链接 ELF）。
- `gcc -shared -fPIC -O2 -Wall -I <node>/include/node -o noctis_native.node native/noctis_native.c` → `/usr/lib/noctis/native/noctis_native.node`（N-API 扩展）。
- `node scripts/build-initramfs.mjs`：把 build/rootfs 与 src/ 叠成 newc cpio（070701）并 gzip，不需要系统 cpio 命令。写 newc 时注意 110 字节头之后名字的 4 字节对齐；脚本里有注释。
- ISO：用 boot/grub.cfg 作为 grub.cfg，把 bzImage 放 `boot/noctis/vmlinuz`、initramfs 放 `boot/noctis/initramfs.cpio.gz`，`grub-mkrescue -o dist/noctis-linux-0.1.0.iso iso/`。GRUB 用 `console=tty0 console=ttyS0` 双控制台，`ip=dhcp`。


## VMware Workstation 部署（已实测）

- 虚拟机目录：`vmware/noctis-linux-0.1.0/`（`noctis-linux.vmx`）。2 vCPU / 1024 MB，BIOS，NAT 网卡 e1000，`sata0:0` 挂 `dist/noctis-linux-0.1.0.iso`，`serial0` 写进同目录的 `serial.log`。
- 用 VMware Workstation 26.0.0 打开 `noctis-linux.vmx` 开机即可（或在完整权限终端里 `vmrun -T ws start <vmx> nogui`）。
- 实测脚本：`tools/vmware-test.ps1`（`vmrun start nogui` → 共享读 serial.log → 解析 eth0 地址 → 请求 `http://<ip>:8080/whoami` → `vmrun stop hard`）。
- 结果：`VMWARE PASS`，`[[NOCTIS_READY]]`，6/6 phase；`[net] interfaces ... eth0=192.168.x.x/24`（VMware NAT DHCP，每次可能变）；example.com HTTP 200；宿主到 guest:8080 的 HTTP 200，JSON 的 `pid` 为 1。原始串口日志见 `dist/vmware-serial.log`。
- 重要：在 DSH 的 workspace-write（low-integrity）沙箱里，`vmrun` 会报 unable to start、直接起 `vmware-vmx.exe` 会报 `-19 VMX does not have proper group membership`；上面的结果是在一次完整权限的 shell 里跑出来的。
