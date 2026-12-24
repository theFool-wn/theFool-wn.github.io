# Sandbox and terminal runtime resources

Shared xterm.js resources are documented separately in [xterm/SOURCES.md](../xterm/SOURCES.md).

| Files | Upstream source |
|---|---|
| `v86.js`, `v86.wasm`, `v86-fallback.wasm` | [v86 0.5.494](https://registry.npmjs.org/v86/-/v86-0.5.494.tgz), built from [v86 3d290f2](https://github.com/copy/v86/tree/3d290f2). [BSD-2-Clause license](LICENSE-v86.txt). |
| `seabios.bin`, `vgabios.bin` | [SeaBIOS](https://github.com/coreboot/seabios), distributed with the [v86 demo](https://copy.sh/v86/). [BIOS build configuration](https://github.com/copy/v86/tree/master/bios). [License](LICENSE-bios.txt). |
| `buildroot-bzimage68.bin` | [Buildroot Linux image from the v86 demo](https://i.copy.sh/buildroot-bzimage68.bin), selected by the [Buildroot Linux 6.8 profile](https://github.com/copy/v86/blob/master/src/browser/main.js). |
| `TinyCore-11.0.iso` | [Tiny Core Linux 11.0 x86 CD image from the v86 demo](https://i.copy.sh/TinyCore-11.0.iso). [Tiny Core Linux project](http://www.tinycorelinux.net/) and [11.x x86 release resources and source](http://tinycorelinux.net/11.x/x86/). |
| `alpine-minirootfs-3.25.1-x86.tar.gz` | [Alpine Linux v3.25.1 x86 minirootfs](https://dl-cdn.alpinelinux.org/alpine/v3.25/releases/x86/alpine-minirootfs-3.25.1-x86.tar.gz), verified against the [official release metadata](https://dl-cdn.alpinelinux.org/alpine/v3.25/releases/x86/latest-releases.yaml). |
| `alpine-minirootfs-3.25.1-x86-fish.tar.gz` | The same official x86 minirootfs with Fish installed from [Alpine v3.25 packages](https://pkgs.alpinelinux.org/packages?name=fish&branch=v3.25&arch=x86) and root's login shell set to `/usr/bin/fish`. Fish source: [fish-shell 4.8.1](https://github.com/fish-shell/fish-shell/tree/4.8.1). |

The guest reports [Buildroot 2024.05.2](https://buildroot.org/downloads/buildroot-2024.05.2.tar.xz), [Linux 6.8.12](https://cdn.kernel.org/pub/linux/kernel/v6.x/linux-6.8.12.tar.xz) and [BusyBox 1.36.1](https://busybox.net/downloads/busybox-1.36.1.tar.bz2).

The Terminal starts the Alpine user environment inside the existing Buildroot guest and mounts the session file exchange at `/mnt`. Its default shell is Fish. The bundled image was prepared from the verified original Alpine minirootfs using `apk add --no-cache fish` in an x86 chroot. The installed packages added by that command are `fish 4.8.1-r1`, `libgcc 15.2.0-r9`, `ncurses-terminfo-base 6.6_p20261114-r0`, and `ncurses-terminfo 6.6_p20261114-r0`. Packages installed during a guest session are held in a temporary filesystem.

```text
buildroot-bzimage68.bin  507a759c70ab7a490a233be454d0b5b88bc667956a410b531cb4edc091e2eb1c
seabios.bin             73e3f359102e3a9982c35fce98eb7cd08f18303ac7f1ba6ebfbe6cdc1c244d98
vgabios.bin             a4bc0d80cc3ca028c73dafa8fee396b8d054ce87ebd8abfbd31b06b437607880
TinyCore-11.0.iso       778fc3788d9df3de72970827968b2b195aca827401db6f6f9cbdb737d4300bda
alpine-minirootfs-3.25.1-x86.tar.gz  791a9ba30055c227a16aa05a0a21fc8c5c25c148861b0ce238c6082ca892d17e
alpine-minirootfs-3.25.1-x86-fish.tar.gz  cc8f83c1a7a08d8a4a1f6f06f2fdd8935674a6cd6e833e49430313a31c8becbe
```
