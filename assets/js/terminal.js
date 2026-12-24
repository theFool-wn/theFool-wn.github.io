import { guardSessionExit } from "./session-exit-guard.js";

(() => {
    let runtimePromise;
    const encoder = new TextEncoder();
    const xtermBase = new URL("./vendor/xterm/", import.meta.url);

    async function fetchBinary(url, signal) {
        const response = await fetch(url, { signal });
        if (!response.ok) throw new Error("Could not load " + url);
        return new Uint8Array(await response.arrayBuffer());
    }

    function loadTerminalStyle(url) {
        return new Promise((resolve, reject) => {
            const link = document.createElement("link");
            link.rel = "stylesheet";
            link.href = url;
            link.addEventListener("load", resolve, { once: true });
            link.addEventListener(
                "error",
                () => {
                    link.remove();
                    reject(new Error("Could not load xterm.css"));
                },
                { once: true }
            );
            document.head.append(link);
        });
    }

    function loadRuntime(base) {
        if (!runtimePromise) {
            runtimePromise = Promise.all([
                import(new URL("v86.js", base)),
                import(new URL("xterm.js", xtermBase)),
                import(new URL("xterm-fit.js", xtermBase)),
                loadTerminalStyle(new URL("xterm.css", xtermBase))
            ]).catch((error) => {
                runtimePromise = undefined;
                throw error;
            });
        }
        return runtimePromise;
    }

    function downloadFile(name, bytes) {
        const url = URL.createObjectURL(new Blob([bytes]));
        const link = document.createElement("a");
        link.href = url;
        link.download = name;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function wireTerminal(root) {
        const base = new URL(root.dataset.runtime, document.baseURI);
        const relayUrl = root.dataset.relayUrl.trim();
        const netDevice = {
            type: "ne2k",
            relay_url: relayUrl,
            doh_server: root.dataset.dohServer.trim(),
            cors_proxy: root.dataset.corsProxy.trim()
        };
        const networkMode = relayUrl === "fetch" ? "fetch" : relayUrl ? "relay" : "offline";
        const environment = root.dataset.environment === "buildroot" ? "buildroot" : "alpine";
        const start = root.querySelector("[data-terminal-start]");
        const welcome = root.querySelector("[data-terminal-welcome]");
        const screen = root.querySelector("[data-terminal-screen]");
        const status = root.querySelector("[data-terminal-status]");
        const controls = root.querySelector("[data-terminal-controls]");
        const interrupt = root.querySelector("[data-terminal-interrupt]");
        const stop = root.querySelector("[data-terminal-stop]");
        const files = root.querySelector("[data-terminal-files]");
        const importButton = root.querySelector("[data-terminal-import]");
        const fileInput = root.querySelector("[data-terminal-file]");
        const exportForm = root.querySelector("[data-terminal-export]");
        const fileName = exportForm.elements.namedItem("filename");
        const fileStatus = root.querySelector("[data-terminal-file-status]");
        let session;
        let starting = false;

        const setState = (state, message) => {
            root.dataset.session = state;
            status.textContent = message;
        };
        function validName(name) {
            return name && name !== "." && name !== ".." && !/[/\\\u0000-\u001f\u007f]/.test(name);
        }

        async function endSession(message) {
            const active = session;
            session = undefined;
            if (active) {
                active.loading.abort();
                active.clearExitWarning();
                window.clearTimeout(active.bootTimeout);
                window.cancelAnimationFrame(active.writeFrame);
                active.resize?.disconnect();
                active.terminal.dispose();
            }
            interrupt.disabled = true;
            controls.hidden = true;
            files.hidden = true;
            files.open = false;
            fileName.value = "";
            fileStatus.textContent = "";
            screen.hidden = true;
            welcome.hidden = false;
            setState(message === root.dataset.failed ? "error" : "idle", message);
            try {
                if (active?.loaded) await active.emulator.destroy();
            } catch (error) {
                console.warn("Browser Linux shutdown", error);
            } finally {
                starting = false;
                start.disabled = false;
                start.focus({ preventScroll: true });
            }
        }

        function writeSerial(active, byte) {
            if (active !== session) return;
            active.output.push(byte);
            if (!active.writeFrame) {
                active.writeFrame = window.requestAnimationFrame(() => {
                    active.terminal.write(Uint8Array.from(active.output));
                    active.output.length = 0;
                    active.writeFrame = 0;
                });
            }
            if (active.ready) return;
            active.tail = (active.tail + String.fromCharCode(byte)).slice(-160);
            const tail = active.tail
                .replace(/\r/g, "")
                .replace(/\x1b\[[0-9;]*m/g, "");

            if (!active.preparing && tail.endsWith("\n~% ")) {
                active.preparing = true;
                setState("loading", root.dataset.preparing);
                active.emulator.serial0_send(
                    "sh /mnt/.terminal-bootstrap.sh " + networkMode + " " + environment + " " +
                    active.terminal.cols + " " + active.terminal.rows + "\n"
                );
                return;
            }
            if (!active.preparing) return;

            if (!active.bootstrapReady) {
                const onlineReady = tail.endsWith("\n__TERMINAL_READY__\n");
                const offlineReady = tail.endsWith("\n__TERMINAL_READY_OFFLINE__\n");
                if (!onlineReady && !offlineReady) {
                    if (tail.endsWith("\n~% ")) void endSession(root.dataset.failed);
                    return;
                }

                window.cancelAnimationFrame(active.writeFrame);
                active.writeFrame = 0;
                active.output.length = 0;
                active.tail = "";
                active.terminal.reset();
                active.bootstrapReady = true;
                active.readyStatus = offlineReady ? root.dataset.offlineReady :
                    networkMode === "fetch" ? root.dataset.fetchReady : root.dataset.ready;
                if (environment === "buildroot") return;
            } else if (!tail.endsWith("\n~% ")) {
                return;
            }

            window.clearTimeout(active.bootTimeout);
            active.ready = true;
            setState("running", active.readyStatus);
            interrupt.disabled = false;
            controls.hidden = false;
            files.hidden = false;
            active.terminal.focus();
        }

        start.addEventListener("click", async () => {
            if (session || starting) return;
            starting = true;
            start.disabled = true;
            setState("loading", root.dataset.loading);
            let active;
            try {
                const [{ V86 }, { Terminal }, { FitAddon }] = await loadRuntime(base);
                const terminal = new Terminal({
                    fontFamily: '"Cascadia Mono", Consolas, monospace',
                    fontSize: window.innerWidth < 480 ? 12 : 14,
                    lineHeight: 1.15,
                    scrollback: 1000,
                    cursorBlink: !matchMedia("(prefers-reduced-motion: reduce)").matches,
                    theme: {
                        background: "#0a111a",
                        foreground: "#e5eef7",
                        cursor: "#8ce2b8",
                        selectionBackground: "#35536e"
                    }
                });
                active = {
                    terminal,
                    loading: new AbortController(),
                    output: [],
                    tail: "",
                    writeFrame: 0,
                    ready: false,
                    preparing: false,
                    clearExitWarning: guardSessionExit()
                };
                session = active;
                const fit = new FitAddon();
                terminal.loadAddon(fit);
                screen.hidden = false;
                welcome.hidden = true;
                terminal.open(screen);
                terminal.attachCustomKeyEventHandler((event) => {
                    if (event.type !== "keydown" || !event.ctrlKey || !event.shiftKey ||
                        event.altKey || event.metaKey || !active.ready || session !== active) {
                        return true;
                    }

                    const clipboard = navigator.clipboard;
                    if (!clipboard) return true;

                    const clipboardError = () => {
                        if (session === active) status.textContent = root.dataset.clipboardError;
                    };

                    if (event.code === "KeyC") {
                        event.preventDefault();
                        if (terminal.hasSelection()) {
                            void clipboard.writeText(terminal.getSelection()).then(() => {
                                if (session === active) status.textContent = active.readyStatus;
                            }).catch(clipboardError);
                        }
                        return false;
                    }

                    if (event.code === "KeyV") {
                        event.preventDefault();
                        void clipboard.readText().then((text) => {
                            if (session === active && active.ready) {
                                terminal.paste(text);
                                status.textContent = active.readyStatus;
                            }
                        }).catch(clipboardError);
                        return false;
                    }

                    return true;
                });
                fit.fit();
                active.resize = new ResizeObserver(() => {
                    terminal.options.fontSize = screen.clientWidth < 450 ? 12 : 14;
                    fit.fit();
                });
                active.resize.observe(screen);
                controls.hidden = false;
                active.bootTimeout = window.setTimeout(() => endSession(root.dataset.failed), 150000);

                const [alpineRootfs, bootstrapScript] = await Promise.all([
                    fetchBinary(new URL("alpine-minirootfs-3.25.1-x86-fish.tar.gz", base), active.loading.signal),
                    fetchBinary(new URL(root.dataset.bootstrap, document.baseURI), active.loading.signal)
                ]);
                if (session !== active) return;

                const emulator = new V86({
                    wasm_path: new URL("v86.wasm", base).href,
                    bios: { url: new URL("seabios.bin", base).href },
                    vga_bios: { url: new URL("vgabios.bin", base).href },
                    bzimage: { url: new URL("buildroot-bzimage68.bin", base).href },
                    cmdline: "console=ttyS0,115200 tsc=reliable random.trust_cpu=on",
                    filesystem: {},
                    memory_size: Number(root.dataset.memoryMb) * 1024 * 1024,
                    net_device: netDevice,
                    vga_memory_size: 2 * 1024 * 1024,
                    disable_keyboard: true,
                    disable_mouse: true,
                    disable_speaker: true,
                    autostart: false
                });
                active.emulator = emulator;
                // A cancelled emulator must finish initialization before it can be destroyed.
                emulator.add_listener("emulator-loaded", async () => {
                    try {
                        if (session === active) {
                            await emulator.create_file("/.alpine-rootfs.tar.gz", alpineRootfs);
                            if (session === active) await emulator.create_file("/.terminal-bootstrap.sh", bootstrapScript);
                        }
                        active.loaded = true;
                        if (session === active) {
                            await emulator.run();
                        } else {
                            await emulator.destroy();
                        }
                    } catch (error) {
                        console.warn("Browser Linux startup or shutdown", error);
                        if (session === active) {
                            active.loaded = true;
                            await endSession(root.dataset.failed);
                        } else if (!active.loaded) {
                            active.loaded = true;
                            await emulator.destroy().catch((shutdownError) => console.warn("Browser Linux shutdown", shutdownError));
                        }
                    }
                });
                emulator.add_listener("emulator-started", () => {
                    if (session !== active) return;
                    setState("loading", root.dataset.booting);
                });
                emulator.add_listener("download-error", (error) => {
                    if (session !== active) return;
                    console.warn("Browser Linux download", error.file_name);
                    void endSession(root.dataset.failed);
                });
                emulator.add_listener("serial0-output-byte", (byte) => writeSerial(active, byte));
                terminal.onData((data) => {
                    if (active.ready && session === active) emulator.serial_send_bytes(0, encoder.encode(data));
                });
            } catch (error) {
                if (active && session !== active) return;
                console.warn("Browser Linux startup", error);
                await endSession(root.dataset.failed);
            }
        });

        stop.addEventListener("click", () => {
            if (!session) return;
            if (session.ready && !window.confirm(root.dataset.confirmEnd)) return;
            void endSession(root.dataset.ended);
        });
        interrupt.addEventListener("click", () => {
            session?.emulator.serial0_send("\x03");
            session?.terminal.focus();
        });
        document.addEventListener("pointerdown", (event) => {
            if (files.open && !files.contains(event.target)) files.open = false;
        }, true);
        files.addEventListener("keydown", (event) => {
            if (event.key !== "Escape" || !files.open) return;
            event.preventDefault();
            files.open = false;
            files.querySelector("summary").focus();
        });
        importButton.addEventListener("click", () => fileInput.click());
        fileInput.addEventListener("change", async () => {
            const file = fileInput.files[0];
            const active = session;
            fileInput.value = "";
            if (!file || !active?.ready) return;
            if (!validName(file.name)) {
                fileStatus.textContent = files.dataset.fileError;
                return;
            }
            if (file.size > 16 * 1024 * 1024) {
                fileStatus.textContent = files.dataset.fileLarge;
                return;
            }
            try {
                const bytes = new Uint8Array(await file.arrayBuffer());
                if (session !== active) return;
                await active.emulator.create_file("/" + file.name, bytes);
                if (session === active) {
                    fileName.value = file.name;
                    fileStatus.textContent = files.dataset.imported + " · /mnt/" + file.name;
                }
            } catch {
                if (session === active) fileStatus.textContent = files.dataset.fileError;
            }
        });
        exportForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            const name = fileName.value;
            const active = session;
            if (!active?.ready) return;
            try {
                if (!validName(name)) {
                    throw new Error("Invalid shared file name");
                }
                const bytes = await active.emulator.read_file("/" + name);
                if (session === active) {
                    downloadFile(name, bytes);
                    fileStatus.textContent = files.dataset.downloaded;
                }
            } catch {
                if (session === active) fileStatus.textContent = files.dataset.fileError;
            }
        });
    }

    document.querySelectorAll("[data-terminal]").forEach(wireTerminal);
})();