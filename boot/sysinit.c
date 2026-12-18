/*
 * sysinit - the tiny C prologue executed by the Linux kernel as PID 1.
 *
 * It mounts the pseudo filesystems Node.js expects, sets the hostname, then
 * execve()s the JavaScript init. execve keeps the same PID, so JavaScript
 * becomes PID 1. This is the only non-JS user-space program in the image.
 */
#define _GNU_SOURCE
#include <errno.h>
#include <stdio.h>
#include <string.h>
#include <sys/mount.h>
#include <sys/stat.h>
#include <unistd.h>

static void make_dir(const char *path, mode_t mode) {
    if (mkdir(path, mode) != 0 && errno != EEXIST) {
        fprintf(stderr, "[sysinit] mkdir %s: %s\n", path, strerror(errno));
    }
    chmod(path, mode);
}

static void try_mount(const char *source, const char *target,
                      const char *filesystem, unsigned long flags,
                      const char *data) {
    if (mount(source, target, filesystem, flags, data) != 0) {
        fprintf(stderr, "[sysinit] mount %s: %s\n", target, strerror(errno));
    }
}

int main(void) {
    make_dir("/proc", 0555);
    make_dir("/sys", 0555);
    make_dir("/dev", 0755);
    make_dir("/tmp", 01777);
    make_dir("/run", 0755);

    try_mount("proc", "/proc", "proc", 0, NULL);
    try_mount("sysfs", "/sys", "sysfs", 0, NULL);
    try_mount("devtmpfs", "/dev", "devtmpfs", 0, NULL);
    try_mount("tmpfs", "/tmp", "tmpfs", 0, "mode=1777,size=32m");
    try_mount("tmpfs", "/run", "tmpfs", 0, "mode=0755,size=8m");

    if (sethostname("noctis", 6) != 0) {
        fprintf(stderr, "[sysinit] sethostname: %s\n", strerror(errno));
    }

    char *const argv[] = { "/usr/bin/node", "/etc/noctis/init.js", NULL };
    char *const envp[] = {
        "PATH=/usr/bin:/bin",
        "HOME=/root",
        "TERM=linux",
        "LD_LIBRARY_PATH=/usr/lib:/usr/lib64:/lib64",
        NULL,
    };
    execve(argv[0], argv, envp);

    fprintf(stderr, "[sysinit] execve /usr/bin/node: %s\n", strerror(errno));
    return 127;
}
