const screen = document.getElementById("terminal");
const base = new URL("./vendor/", import.meta.url);
const genactBuildPath = "genact/genact-e62f4bb856e25a19";

try {
    const [{ Terminal }, { FitAddon }, { default: initGenact }, wasm] = await Promise.all([
        import(new URL("xterm/xterm.js", base)),
        import(new URL("xterm/xterm-fit.js", base)),
        import(new URL(genactBuildPath + ".js", base)),
        fetch(new URL(genactBuildPath + "_bg.wasm", base))
    ]);
    if (!wasm.ok) throw new Error("Could not load Genact: HTTP " + wasm.status);

    const terminal = new Terminal({
        scrollback: 0,
        fontFamily: "courier-new, courier, monospace"
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(screen);
    fit.fit();
    new ResizeObserver(() => fit.fit()).observe(screen);

    // Genact's Wasm bindings use this terminal for their output.
    window.xterm = terminal;
    await initGenact({ module_or_path: wasm });
} catch (error) {
    console.warn("Genact startup", error);
}