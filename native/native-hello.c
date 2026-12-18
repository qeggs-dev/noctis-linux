#define _GNU_SOURCE
#include <gnu/libc-version.h>
#include <stdio.h>
#include <sys/utsname.h>
#include <unistd.h>

int main(int argc, char **argv) {
    struct utsname uts;
    uname(&uts);
    printf("[native] dynamic ELF pid=%d libc=%s kernel=%s argv1=%s\n",
           (int)getpid(), gnu_get_libc_version(), uts.release, argc > 1 ? argv[1] : "-");
    fflush(stdout);
    return 42;
}
