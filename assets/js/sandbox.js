import { guardSessionExit } from "./session-exit-guard.js";

(() => {
    const root = document.querySelector("[data-sandbox]");
    if (!root) return;

    const base = new URL(root.dataset.runtime, document.baseURI);
    const relayUrl = root.dataset.relayUrl.trim();
    const netDevice = {
        type: "ne2k",
        relay_url: relayUrl,
        doh_server: root.dataset.dohServer.trim(),
        cors_proxy: root.dataset.corsProxy.trim()
    };
    const asset = (name) => new URL(name, base).href;
    const system = new URLSearchParams(window.location.search).get("system");
    const windows = system === "windows";
    const welcome = root.querySelector("[data-sandbox-welcome]");
    const start = root.querySelector("[data-sandbox-start]");
    const controls = root.querySelector("[data-sandbox-controls]");
    const fullscreen = root.querySelector("[data-sandbox-fullscreen]");
    const stop = root.querySelector("[data-sandbox-stop]");
    const stage = root.querySelector("[data-sandbox-stage]");
    const screen = root.querySelector("[data-sandbox-screen]");
    const frameHost = root.querySelector("[data-sandbox-frame]");
    const windowsView = root.querySelector("[data-sandbox-windows-view]");
    const bootScreen = screen.querySelector(".sandbox__boot-screen");
    const leaveFullscreen = root.querySelector("[data-sandbox-leave-fullscreen]");
    const canvas = screen.querySelector("canvas");
    const status = root.querySelector("[data-sandbox-status]");
    let session;
    let pointerCaptured = false;

    document.body.dataset.system = windows ? "windows" : "linux";
    const currentChoice = root.querySelector('[data-sandbox-choice="' + document.body.dataset.system + '"]');
    currentChoice.setAttribute("aria-current", "page");
    const name = currentChoice.textContent.trim();
    const remoteUrl = new URL(root.dataset.windowsSrc, document.baseURI);
    if (relayUrl) remoteUrl.searchParams.set("relay_url", relayUrl);
    root.querySelector("[data-sandbox-windows-link]").href = remoteUrl.href;
    const setState = (state, message) => {
        root.dataset.session = state;
        status.textContent = message;
    };
    document.title = name + " | " + document.title.split(" | ").slice(1).join(" | ");

    function resetScreenSize() {
        screen.classList.remove("sandbox__screen--graphic");
        screen.style.removeProperty("inline-size");
        screen.style.removeProperty("block-size");
    }

    async function endSession(message) {
        const active = session;
        if (!active) return;
        session = undefined;

        active.clearExitWarning();
        active.resize?.disconnect();
        clearTimeout(active.timeout);
        active.bootMenu?.disconnect();
        frameHost.replaceChildren();
        frameHost.style.removeProperty("inline-size");
        frameHost.style.removeProperty("block-size");
        windowsView.hidden = true;
        windowsView.textContent = windowsView.dataset.desktopLabel;
        windowsView.setAttribute("aria-pressed", "false");
        if (document.pointerLockElement === screen) document.exitPointerLock();
        if (document.fullscreenElement === stage) await document.exitFullscreen().catch(() => {});

        try {
            if (active.loaded) await active.emulator.destroy();
        } catch (error) {
            console.warn("Browser desktop shutdown", error);
        } finally {
            bootScreen.replaceChildren();
            canvas.hidden = true;
            resetScreenSize();
            screen.hidden = true;
            frameHost.hidden = true;
            stage.hidden = true;
            controls.hidden = true;
            fullscreen.hidden = true;
            welcome.hidden = false;
            setState(
                message === root.dataset.failed || message === root.dataset.windowsFailed ? "error" : "idle",
                message
            );
            start.focus({ preventScroll: true });
        }
    }

    function setInputEnabled(enabled) {
        session?.emulator?.keyboard_set_enabled(enabled);
        session?.emulator?.mouse_set_enabled(enabled);
    }

    function startWindows(active) {
        setState("loading", root.dataset.windowsLoading);
        const frame = document.createElement("iframe");
        // Keep the upstream loading progress and error messages visible at startup.
        // The user can switch to the centred, clipped desktop once it appears.
        const fullWindow = { width: 1104, height: 868 };
        const desktop = { width: 1024, height: 768 };
        const desktopViewport = { width: 1600, height: 1200 };
        const pixelRatio = window.devicePixelRatio || 1;
        // copy.sh divides the graphical canvas dimensions by fractional DPR at scale 1.
        const guestPixelRatio = Number.isInteger(pixelRatio) ? 1 : pixelRatio;
        frame.title = name;
        frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-pointer-lock");
        frame.setAttribute("scrolling", "no");
        frame.allowFullscreen = true;
        frame.referrerPolicy = "no-referrer";
        frame.addEventListener(
            "load",
            () => {
                if (session !== active) return;
                clearTimeout(active.timeout);
                active.documentLoaded = true;
                windowsView.hidden = false;
                // iframe load only reports the remote document, not the Windows boot.
                setState("remote", root.dataset.windowsLoaded);
            },
            { once: true }
        );
        active.timeout = window.setTimeout(() => {
            if (session === active) void endSession(root.dataset.windowsFailed);
        }, 45000);
        frame.src = remoteUrl.href;
        frameHost.hidden = false;
        frameHost.append(frame);

        function fitFrame() {
            if (session !== active) return;
            const availableWidth = stage.clientWidth;
            const availableHeight = stage.clientHeight;
            if (availableWidth <= 0 || availableHeight <= 0) return;

            const viewport = active.desktopOnly ? desktopViewport : fullWindow;
            let frameWidth = Math.ceil(viewport.width / guestPixelRatio);
            let frameHeight = Math.ceil(viewport.height / guestPixelRatio);
            if (!active.desktopOnly && guestPixelRatio !== 1) {
                frameWidth = Math.max(frameWidth, availableWidth);
                frameHeight = Math.max(frameHeight, availableHeight);
            }
            if (frame.width !== String(frameWidth)) frame.width = frameWidth;
            if (frame.height !== String(frameHeight)) frame.height = frameHeight;

            const width = active.desktopOnly ? desktop.width / guestPixelRatio : frameWidth;
            const height = active.desktopOnly ? desktop.height / guestPixelRatio : frameHeight;
            const scale = Math.min(availableWidth / width, availableHeight / height);
            frameHost.style.inlineSize = width * scale + "px";
            frameHost.style.blockSize = height * scale + "px";
            frame.style.transform = `translate(-50%, -50%) scale(${scale})`;
        }

        active.toggleWindowsView = () => {
            if (session !== active || !active.documentLoaded) return;
            active.desktopOnly = !active.desktopOnly;
            windowsView.textContent = active.desktopOnly ? windowsView.dataset.windowLabel : windowsView.dataset.desktopLabel;
            windowsView.setAttribute("aria-pressed", String(active.desktopOnly));
            fitFrame();
            if (active.desktopOnly) {
                active.desktopConfirmed = true;
                setState("running", root.dataset.windowsDesktop);
            } else {
                setState("remote", root.dataset.windowsLoaded);
            }
        };

        fitFrame();
        active.resize = new ResizeObserver(fitFrame);
        active.resize.observe(stage);
    }

    async function startLinux(active) {
        setState("loading", root.dataset.loading);
        screen.hidden = false;

        function fitScreen() {
            if (session !== active || !active.screenSize) return;
            const { width, height } = active.screenSize;
            const scale = Math.min(stage.clientWidth / width, stage.clientHeight / height);
            if (scale <= 0) return;
            screen.style.inlineSize = Math.floor(width * scale) + "px";
            screen.style.blockSize = Math.floor(height * scale) + "px";
        }

        active.resize = new ResizeObserver(fitScreen);
        active.resize.observe(stage);

        try {
            const { V86 } = await import(asset("v86.js"));
            if (session !== active) return;
            const emulator = new V86({
                wasm_path: asset("v86.wasm"),
                bios: { url: asset("seabios.bin") },
                vga_bios: { url: asset("vgabios.bin") },
                cdrom: { url: asset("TinyCore-11.0.iso"), async: false },
                memory_size: Number(root.dataset.memoryMb) * 1024 * 1024,
                net_device: netDevice,
                vga_memory_size: 8 * 1024 * 1024,
                screen_container: screen,
                disable_speaker: true,
                autostart: false
            });
            active.emulator = emulator;
            // A cancelled emulator must finish initialization before it can be destroyed.
            emulator.add_listener("emulator-loaded", async () => {
                active.loaded = true;
                try {
                    if (session === active) {
                        active.timeout = window.setTimeout(() => {
                            if (session === active) void endSession(root.dataset.failed);
                        }, 120000);
                        await emulator.run();
                    } else {
                        await emulator.destroy();
                    }
                } catch (error) {
                    console.warn("Browser desktop startup or shutdown", error);
                    if (session === active) await endSession(root.dataset.failed);
                }
            });

            active.bootMenu = new MutationObserver(() => {
                if (!bootScreen.textContent.includes("Boot TinyCore")) return;
                active.bootMenu.disconnect();
                emulator.keyboard_send_scancodes([0x1c, 0x9c]);
            });
            active.bootMenu.observe(bootScreen, { childList: true, subtree: true, characterData: true });

            emulator.add_listener("emulator-started", () => {
                if (session !== active) return;
                setInputEnabled(document.activeElement === screen);
                setState("loading", root.dataset.booting);
            });
            emulator.add_listener("screen-set-size", ([width, height, depth]) => {
                if (session !== active) return;
                if (depth === 0) {
                    active.screenSize = undefined;
                    resetScreenSize();
                    return;
                }
                if (!active.ready && (width < 800 || height < 480)) return;

                const firstFrame = !active.ready;
                active.ready = true;
                active.screenSize = { width, height };
                canvas.hidden = false;
                screen.classList.add("sandbox__screen--graphic");
                fitScreen();

                if (firstFrame) {
                    clearTimeout(active.timeout);
                    active.bootMenu.disconnect();
                    const message = matchMedia("(pointer: coarse)").matches ? root.dataset.runningTouch : root.dataset.running;
                    const networkStatus = relayUrl === "fetch" ? root.dataset.fetchSuffix :
                        !relayUrl ? root.dataset.offlineSuffix : "";
                    setState("running", networkStatus ? message + " · " + networkStatus : message);
                }
            });
            emulator.add_listener("download-error", () => {
                if (session === active) void endSession(root.dataset.failed);
            });
        } catch (error) {
            console.warn("Browser desktop startup", error);
            if (session === active) await endSession(root.dataset.failed);
        }
    }

    function startDesktop() {
        if (session) return;
        const active = { clearExitWarning: guardSessionExit() };
        session = active;
        welcome.hidden = true;
        stage.hidden = false;
        controls.hidden = false;
        fullscreen.hidden = !document.fullscreenEnabled;

        if (windows) startWindows(active);
        else void startLinux(active);
    }

    start.addEventListener("click", startDesktop);
    screen.addEventListener("focus", () => setInputEnabled(true));
    screen.addEventListener("blur", () => setInputEnabled(false));
    screen.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && document.pointerLockElement !== screen) stop.focus();
    });
    screen.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        screen.focus({ preventScroll: true });
        if (event.pointerType !== "touch" && document.pointerLockElement !== screen && screen.requestPointerLock) {
            try {
                Promise.resolve(screen.requestPointerLock()).catch(() => {});
            } catch {}
        }
    });
    document.addEventListener("pointerlockchange", () => {
        const locked = document.pointerLockElement === screen;
        if (!locked && pointerCaptured && document.activeElement === screen) screen.blur();
        pointerCaptured = locked;
    });
    fullscreen.addEventListener("click", async () => {
        try {
            await stage.requestFullscreen();
            if (!screen.hidden) screen.focus({ preventScroll: true });
        } catch {
            status.textContent = root.dataset.fullscreenFailed;
        }
    });
    leaveFullscreen?.addEventListener("click", () => {
        if (document.fullscreenElement === stage) document.exitFullscreen().catch(() => {});
    });
    if (windows) {
        windowsView.addEventListener("click", () => session?.toggleWindowsView?.());
        // A cross-origin iframe does not expose the guest's boot progress.
        window.addEventListener("blur", () => {
            const active = session;
            if (!active) return;

            window.setTimeout(() => {
                if (session === active && active.documentLoaded && document.activeElement === frameHost.querySelector("iframe")) {
                    active.interacted = true;
                }
            }, 0);
        });
    }

    stop.addEventListener("click", () => {
        if (!session) return;
        const shouldConfirm = windows ? session.interacted || session.desktopConfirmed : session.ready;
        if (shouldConfirm && !window.confirm(root.dataset.confirmEnd)) return;
        void endSession(root.dataset.ended);
    });

    if (windows || system === "linux") {
        const language = document.querySelector("[data-sandbox-language] a, a[data-sandbox-language]");
        if (language) {
            const alternate = new URL(language.href);
            alternate.searchParams.set("system", system);
            language.href = alternate.href;
        }
    }
})();