(() => {
    const engine = document.getElementById("fireworks-engine");

    // The upstream script schedules its audio preload with setTimeout.
    // Set the local asset URL on its load event, before the queued preload runs.
    engine.addEventListener("load", () => {
        soundManager.baseURL = new URL("audio/", engine.src).href;
    }, { once: true });
})();