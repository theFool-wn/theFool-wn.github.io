#!/bin/sh
set -eu
set -o pipefail

network_mode="$1"
environment="$2"
network_ready=false

if [ -t 0 ]; then
    stty cols "${3:-80}" rows "${4:-24}"
fi

ip link set lo up
if [ "$network_mode" != "offline" ]; then
    if udhcpc -i eth0 -n -q -t 3 -T 2; then
        network_ready=true
    fi
fi

mkdir -p /alpine
mount -t tmpfs -o size=75% tmpfs /alpine
gzip -dc /mnt/.alpine-rootfs.tar.gz | tar -xf - -C /alpine
ln -sf color_prompt.sh.disabled /alpine/etc/profile.d/color_prompt.sh
mkdir -p /alpine/dev /alpine/proc /alpine/sys /alpine/mnt /alpine/root
mount --bind /dev /alpine/dev
mount --bind /proc /alpine/proc
mount --bind /sys /alpine/sys
mount --bind /mnt /alpine/mnt

if [ -f /etc/resolv.conf ]; then
    cp /etc/resolv.conf /alpine/etc/resolv.conf
fi

# The fetch backend translates guest HTTP requests into browser requests.
if [ "$network_mode" = "fetch" ]; then
    sed -i 's|^https://|http://|' /alpine/etc/apk/repositories
fi

cat > /usr/bin/alpine <<'EOF'
#!/bin/sh
if [ -f /etc/resolv.conf ]; then
    cp /etc/resolv.conf /alpine/etc/resolv.conf
fi
export HOME=/root TERM=xterm-256color USER=root LOGNAME=root SHELL=/usr/bin/fish
exec chroot /alpine /usr/bin/fish --login --interactive --init-command 'cd $HOME'
EOF
chmod 755 /usr/bin/alpine
rm -f /mnt/.alpine-rootfs.tar.gz /mnt/.terminal-bootstrap.sh

if [ "$network_ready" = true ]; then
    marker=__TERMINAL_READY__
else
    marker=__TERMINAL_READY_OFFLINE__
fi

if [ "$environment" = "buildroot" ]; then
    printf '\n%s\n' "$marker"
else
    hostname alpine
    export HOME=/root TERM=xterm-256color USER=root LOGNAME=root SHELL=/usr/bin/fish
    TERMINAL_READY_MARKER="$marker" chroot /alpine /usr/bin/fish --login --interactive --init-command '
        cd $HOME
        printf "\n%s\n" $TERMINAL_READY_MARKER
        set -e TERMINAL_READY_MARKER
    '
fi