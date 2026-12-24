(() => {
    'use strict';
    const picker = document.querySelector('[data-update-picker]');
    const choices = document.querySelector('[data-update-choices]');
    const display = document.querySelector('[data-update-display]');
    const frame = document.getElementById('frame');
    const zh = document.documentElement.lang === 'zh';

    // Elapsed seconds, percentage. Like the original, hold at 99 until the viewer exits.
    const curves = {
        'windows-11': [
            [0, 0],
            [12, 7],
            [57, 22],
            [96, 30],
            [139, 30],
            [265, 74],
            [319, 74],
            [440, 96],
            [510, 99]
        ],
        'windows-10': [
            [0, 0],
            [38, 16],
            [95, 40],
            [134, 40],
            [265, 76],
            [312, 76],
            [480, 99]
        ],
        macos: [
            [0, 0],
            [10, 6],
            [122, 31],
            [194, 34],
            [306, 78],
            [384, 84],
            [533, 99]
        ],
        ubuntu: [
            [0, 0],
            [26, 14],
            [115, 37],
            [128, 37],
            [208, 65],
            [260, 88],
            [302, 91],
            [337, 99]
        ],
        'windows-7': [
            [0, 0],
            [24, 12],
            [71, 35],
            [114, 35],
            [234, 67],
            [335, 77],
            [413, 96],
            [451, 99]
        ],
        'windows-xp': [
            [0, 0],
            [40, 9],
            [69, 26],
            [135, 39],
            [300, 73],
            [333, 73],
            [411, 99]
        ],
        ios: [
            [0, 0],
            [19, 12],
            [58, 30],
            [127, 39],
            [186, 39],
            [210, 64],
            [321, 86],
            [370, 99]
        ],
        android: [
            [0, 0],
            [15, 11],
            [41, 19],
            [58, 37],
            [111, 44],
            [161, 81],
            [200, 92],
            [233, 99]
        ]
    };
    const dump = [
        [0, 0],
        [2, 12],
        [6, 33],
        [8, 33],
        [15, 71],
        [20, 94],
        [22, 100]
    ];
    let run = null;
    let lastExitTap = null;

    function progress(points, time) {
        for (let i = 1; i < points.length; i++) {
            const [end, b] = points[i];
            if (time > end) continue;
            const [start, a] = points[i - 1];
            return a + ((b - a) * (time - start)) / (end - start);
        }
        return points[points.length - 1][1];
    }

    function tick() {
        if (!run) return;
        const elapsed = (performance.now() - run.start) / 1000;
        const points = run.fault ? dump : curves[run.id];
        const done = progress(points, elapsed);
        const end = points[points.length - 1][0];
        const { number, meter, eta, pkg } = run;
        if (number) number.textContent = Math.floor(done);
        if (meter) meter.style.setProperty('--done', done.toFixed(2) + '%');
        if (pkg) pkg.textContent = 1 + Math.floor(done * 0.12);
        if (eta) {
            const minutes = Math.ceil((end - elapsed) / 60);
            eta.textContent =
                minutes > 1
                    ? eta.dataset.eta.replace('%d', minutes)
                    : zh
                      ? '剩余时间不到一分钟'
                      : 'Less than a minute remaining';
        }
        if (!run.fault) frame.setAttribute('aria-valuenow', Math.floor(done));
        if (elapsed >= end) clearInterval(run.timer);
    }

    // Decorative, deliberately unencoded matrix; no QR payload, link, or remote request.
    function drawMatrix(canvas) {
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#0078d7';
        let seed = 87;
        for (let y = 2; y < 39; y++) {
            for (let x = 2; x < 39; x++) {
                if ((x < 10 && (y < 10 || y > 30)) || (x > 30 && y < 10)) continue;
                seed = (seed * 16807) % 2147483647;
                if (seed % 2) ctx.fillRect(x * 3, y * 3, 3, 3);
            }
        }
        for (const [x, y] of [
            [6, 6],
            [96, 6],
            [6, 96]
        ]) {
            ctx.fillRect(x, y, 21, 21);
            ctx.clearRect(x + 3, y + 3, 15, 15);
            ctx.fillRect(x + 6, y + 6, 9, 9);
        }
    }

    // Synthetic offline console, not a readout from the visitor's device.
    function renderPanic(pre) {
        const rows = [
            'EXT4-fs (vda2): mounted filesystem with ordered data mode.',
            'systemd[1]: Starting File System Check on Root Device...',
            'blk_update_request: I/O error, dev vda, sector 2048 op 0x0:(READ)',
            'Buffer I/O error on dev vda2, logical block 0, async page read',
            'EXT4-fs error (device vda2): ext4_find_entry: invalid directory entry',
            'EXT4-fs (vda2): Remounting filesystem read-only',
            'systemd[1]: Caught <SEGV>, core dump failed.',
            'Kernel panic - not syncing: Attempted to kill init! exitcode=0x0000000b',
            'CPU: 0 PID: 1 Comm: systemd Not tainted 6.8.0-45-generic #45-Ubuntu',
            'Hardware name: QEMU Standard PC (Q35 + ICH9, 2009)',
            'Call Trace:',
            ' <TASK>',
            ' dump_stack_lvl+0x76/0xa0',
            ' dump_stack+0x10/0x20',
            ' panic+0x346/0x3c0',
            ' do_exit+0xa34/0xb70',
            ' do_group_exit+0x35/0x90',
            ' get_signal+0x913/0x940',
            ' arch_do_signal_or_restart+0x40/0x280',
            ' syscall_exit_to_user_mode+0x23a/0x270',
            ' do_syscall_64+0x81/0x170',
            ' entry_SYSCALL_64_after_hwframe+0x78/0x80',
            ' </TASK>',
            'Kernel Offset: 0x29400000 from 0xffffffff81000000',
            '---[ end Kernel panic - not syncing: Attempted to kill init! exitcode=0x0000000b ]---'
        ];
        let i = 0;
        function append() {
            const row = document.createElement('span');
            row.textContent = '[   ' + (3.256489 + i * 0.000243).toFixed(6) + '] ' + rows[i++];
            pre.appendChild(row);
            pre.scrollTop = pre.scrollHeight;
        }
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        while (i < (still ? rows.length : 9)) append();
        if (!still)
            run.timer = setInterval(() => {
                append();
                if (i === rows.length) clearInterval(run.timer);
            }, 82);
    }

    function paint(fault) {
        clearInterval(run.timer);
        run.fault = fault;
        const template = document.getElementById(run.id + (fault ? '-fault' : '-update'));
        frame.replaceChildren(template.content.cloneNode(true));
        frame.setAttribute('role', fault ? 'img' : 'progressbar');
        frame.setAttribute(
            'aria-label',
            run.label + (fault ? (zh ? ' 故障演示' : ' crash demo') : zh ? ' 更新演示' : ' update demo')
        );
        if (fault) frame.removeAttribute('aria-valuenow');
        run.start = performance.now();
        run.number = frame.querySelector('[data-number]');
        run.meter = frame.querySelector('.update-scene__meter');
        run.eta = frame.querySelector('[data-eta]');
        run.pkg = frame.querySelector('[data-package]');
        const consoleView = frame.querySelector('[data-console]');
        const matrix = frame.querySelector('.update-scene__matrix');
        if (matrix) drawMatrix(matrix);
        if (consoleView) renderPanic(consoleView);
        else if (!fault || run.number) {
            tick();
            run.timer = setInterval(tick, 1000);
        }
    }

    function wakeCursor() {
        if (!run) return;
        clearTimeout(run.cursor);
        display.classList.remove('update-screen--idle');
        run.cursor = setTimeout(() => display.classList.add('update-screen--idle'), 1800);
    }

    function start(button) {
        if (run) return;
        const portraitTouch = window.matchMedia('(orientation: portrait) and (hover: none) and (pointer: coarse)').matches;
        const current = (run = {
            button,
            label: button.querySelector('.update-choice__caption').textContent.trim(),
            id: button.dataset.system,
            lastTap: -Infinity,
            token: 'demo-' + Date.now(),
            scroll: window.scrollY
        });
        display.dataset.system = run.id;
        picker.hidden = true;
        display.hidden = false;
        document.body.classList.add('update-page--playing');
        paint(false);
        display.focus({ preventScroll: true });
        wakeCursor();
        // The browser's Back gesture also leaves the demo, including without fullscreen.
        try {
            history.pushState({ updateDemo: current.token }, '');
        } catch (_) {}
        // Request fullscreen in the initiating click, then keep portrait where supported.
        if (display.requestFullscreen && !document.fullscreenElement) {
            try {
                const result = display.requestFullscreen();
                if (result)
                    result
                        .then(() => {
                            if (document.fullscreenElement !== display) return;
                            if (run !== current) {
                                if (!run) return document.exitFullscreen();
                                return;
                            }
                            const orientation = window.screen.orientation;
                            if (portraitTouch && typeof orientation?.lock === 'function') {
                                current.orientationLock = orientation;
                                return orientation.lock('portrait');
                            }
                        })
                        .catch(() => {});
            } catch (_) {}
        }
    }

    function close(fromHistory = false) {
        if (!run) return;
        const current = run;
        run = null;
        clearInterval(current.timer);
        clearTimeout(current.cursor);
        clearTimeout(current.hold);
        try {
            current.orientationLock?.unlock();
        } catch (_) {}
        if (document.fullscreenElement === display) document.exitFullscreen().catch(() => {});
        document.body.classList.remove('update-page--playing');
        display.classList.remove('update-screen--idle');
        display.hidden = true;
        frame.replaceChildren();
        picker.hidden = false;
        window.scrollTo(0, current.scroll);
        current.button.focus({ preventScroll: true });
        if (!fromHistory && history.state?.updateDemo === current.token) history.back();
    }

    // Some touch browsers retarget the trailing click at the card beneath the overlay.
    document.addEventListener(
        'click',
        (event) => {
            const tap = lastExitTap;
            lastExitTap = null;
            if (!tap || !event.detail || performance.now() - tap.time > 400) return;
            if (Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < 20) {
                event.preventDefault();
                event.stopPropagation();
            }
        },
        true
    );
    choices.addEventListener('click', (event) => {
        const button = event.target.closest('button[data-system]');
        if (button) start(button);
    });
    document.addEventListener('keydown', (event) => {
        if (!run || event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
        if (event.key === 'Escape') close();
        if (event.key === 'Enter' && !run.fault) {
            event.preventDefault();
            paint(true);
        }
    });
    document.addEventListener('fullscreenchange', () => {
        if (!document.fullscreenElement) close();
    });
    window.addEventListener('popstate', () => close(true));
    window.addEventListener('pagehide', () => close(true));
    display.addEventListener('pointermove', wakeCursor);
    display.addEventListener('pointerdown', (event) => {
        if (!run || !event.isPrimary || event.pointerType !== 'touch') return;
        run.touch = { x: event.clientX, y: event.clientY, id: event.pointerId };
        run.hold = setTimeout(() => {
            if (!run) return;
            run.touch = null;
            run.lastTap = -Infinity;
            if (!run.fault) paint(true);
        }, 640);
    });
    function cancelTouch() {
        if (!run) return;
        clearTimeout(run.hold);
        run.touch = null;
    }
    display.addEventListener('pointercancel', cancelTouch);
    display.addEventListener('pointermove', (event) => {
        const p = run?.touch;
        if (p && p.id === event.pointerId && Math.hypot(event.clientX - p.x, event.clientY - p.y) > 16)
            cancelTouch();
    });
    display.addEventListener('pointerup', (event) => {
        if (!run?.touch || run.touch.id !== event.pointerId) return;
        cancelTouch();
        const now = performance.now();
        if (now - run.lastTap < 350) {
            lastExitTap = { x: event.clientX, y: event.clientY, time: now };
            close();
        } else run.lastTap = now;
    });
})();