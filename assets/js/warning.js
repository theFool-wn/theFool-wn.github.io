(() => {
    const root = document.documentElement;
    const preferred = navigator.languages?.[0] || navigator.language || "en";
    const language = preferred.toLowerCase().startsWith("zh") ? "zh" : "en";
    const themeColor = document.querySelector('meta[name="theme-color"]');
    root.lang = language;
    root.dataset.warningState = "intro";
    themeColor.content = "#080608";

    document.addEventListener("DOMContentLoaded", () => {
        const incident = document.getElementById("qr-incident");
        const status = incident.querySelector("[data-warning-status]");
        const bar = incident.querySelector("[data-warning-progress]");
        const percent = incident.querySelector("[data-warning-percent]");
        const steps = Array.from(incident.querySelectorAll("[data-warning-step]"));
        const returnLink = document.querySelector("[data-warning-return]");
        const duration = 4600;
        const endDelay = 1000;
        const signalDuration = 320;
        let started;
        let previousProgress = -1;

        root.style.setProperty("--warning-signal-duration", signalDuration + "ms");
        returnLink.href = language === "zh" ? returnLink.dataset.returnZh : returnLink.dataset.returnEn;
        status.textContent = steps[0].dataset[language];

        const preventContextMenu = (event) => event.preventDefault();
        document.addEventListener("contextmenu", preventContextMenu);

        function reveal() {
            document.removeEventListener("contextmenu", preventContextMenu);
            root.dataset.warningState = "advice";
            document.getElementById("advice-title").focus({ preventScroll: true });
        }

        function interruptSignal() {
            root.dataset.warningState = "signal-out";
            window.setTimeout(() => {
                root.dataset.warningState = "signal-in";
                themeColor.content = "#0b121e";
                window.setTimeout(reveal, signalDuration);
            }, signalDuration);
        }

        function animate(now) {
            if (started === undefined) started = now;
            const progress = Math.min(100, Math.floor((now - started) / duration * 100));
            if (progress !== previousProgress) {
                previousProgress = progress;
                bar.style.transform = "scaleX(" + progress / 100 + ")";
                percent.textContent = progress + "%";

                let current = steps[0];
                for (const step of steps) {
                    if (progress >= Number(step.dataset.warningStep)) {
                        current = step;
                        step.classList.add("warning-scene__log--visible");
                    }
                }

                status.textContent = progress === 100
                    ? (language === "zh" ? incident.dataset.endZh : incident.dataset.endEn)
                    : current.dataset[language];
            }

            if (progress < 100) {
                requestAnimationFrame(animate);
            } else {
                root.dataset.warningState = "hold";
                window.setTimeout(interruptSignal, endDelay);
            }
        }

        requestAnimationFrame(animate);
    }, { once: true });
})();