function durationLabel(milliseconds, countdown) {
    const seconds = countdown ? Math.ceil(milliseconds / 1000) : Math.floor(milliseconds / 1000);
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        .map((value) => String(value).padStart(2, "0"))
        .join(":");
}

export function utcOffset(date = new Date()) {
    const offset = -date.getTimezoneOffset();
    const hour = String(Math.floor(Math.abs(offset) / 60)).padStart(2, "0");
    const minute = String(Math.abs(offset) % 60).padStart(2, "0");
    return "UTC" + (offset < 0 ? "−" : "+") + hour + ":" + minute;
}

export function mountClock(root, labels, language) {
    const launcher = root.querySelector("[data-clock-launch]");
    const dialog = root.querySelector("[data-clock-dialog]");
    const times = root.querySelectorAll("[data-clock-time]");
    const dates = root.querySelectorAll("[data-clock-date]");
    const zones = root.querySelectorAll("[data-clock-zone]");
    const timeFormat = new Intl.DateTimeFormat(language, {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23"
    });
    const dateFormat = new Intl.DateTimeFormat(language, {
        weekday: "short",
        year: "numeric",
        month: "short",
        day: "numeric"
    });
    let clockTimeout;

    function showTime() {
        clearTimeout(clockTimeout);
        if (document.hidden) return;
        const now = new Date();
        const time = timeFormat.format(now);
        const date = dateFormat.format(now);
        for (const element of times) {
            element.textContent = time;
            element.dateTime = now.toISOString();
        }
        for (const element of dates) element.textContent = date;
        const zone = utcOffset(now);
        for (const element of zones) element.textContent = labels.local_time + " " + zone;
        root.style.setProperty("--info-hour", ((now.getHours() % 12) + now.getMinutes() / 60) * 30 + "deg");
        root.style.setProperty("--info-minute", (now.getMinutes() + now.getSeconds() / 60) * 6 + "deg");
        root.style.setProperty("--info-second", now.getSeconds() * 6 + "deg");
        clockTimeout = setTimeout(showTime, 1000 - now.getMilliseconds());
    }

    document.addEventListener("visibilitychange", showTime);
    showTime();
    if (typeof dialog.showModal !== "function") return;
    launcher.disabled = false;
    launcher.addEventListener("click", () => dialog.showModal());

    const modes = [...dialog.querySelectorAll("[data-clock-mode]")];
    const views = dialog.querySelectorAll("[data-clock-view]");
    for (const mode of modes) {
        mode.addEventListener("click", () => {
            for (const button of modes) button.setAttribute("aria-pressed", String(button === mode));
            for (const view of views) view.hidden = view.dataset.clockView !== mode.dataset.clockMode;
        });
    }

    const form = dialog.querySelector("[data-timer-form]");
    const minutes = form.querySelector("[data-timer-minutes]");
    const seconds = form.querySelector("[data-timer-seconds]");
    const steppers = [...form.querySelectorAll("[data-timer-step]")];
    const status = dialog.querySelector("[data-timer-status]");
    const timers = {
        stopwatch: { elapsed: 0, startedAt: null },
        countdown: { elapsed: 0, startedAt: null, duration: 0 }
    };
    let timerInterval;

    function requestedDuration() {
        return ((minutes.valueAsNumber || 0) * 60 + (seconds.valueAsNumber || 0)) * 1000;
    }

    for (const [name, timer] of Object.entries(timers)) {
        timer.display = dialog.querySelector('[data-timer-value="' + name + '"]');
        timer.toggle = dialog.querySelector('[data-timer-toggle="' + name + '"]');
        dialog.querySelector('[data-timer-reset="' + name + '"]').addEventListener("click", () => {
            timer.elapsed = 0;
            timer.startedAt = null;
            if (name === "countdown") {
                timer.duration = 0;
                status.textContent = "";
            }
            renderTimers();
        });
    }

    function elapsed(timer, now) {
        return timer.elapsed + (timer.startedAt === null ? 0 : now - timer.startedAt);
    }

    function renderTimers() {
        const now = performance.now();
        const { stopwatch, countdown } = timers;
        const countdownElapsed = elapsed(countdown, now);
        if (countdown.duration && countdownElapsed >= countdown.duration) {
            countdown.elapsed = countdown.duration;
            countdown.startedAt = null;
            if (status.textContent !== labels.finished) status.textContent = labels.finished;
        }
        stopwatch.display.textContent = durationLabel(elapsed(stopwatch, now), false);
        countdown.display.textContent = durationLabel(
            Math.max(0, (countdown.duration || requestedDuration()) - countdownElapsed),
            true
        );
        for (const timer of Object.values(timers)) {
            const paused = timer.elapsed > 0 && timer.elapsed !== timer.duration;
            timer.toggle.textContent = timer.startedAt !== null ? labels.pause : paused ? labels.resume : labels.start;
        }
        const running = Object.values(timers).some((timer) => timer.startedAt !== null);
        if (!running && timerInterval) {
            clearInterval(timerInterval);
            timerInterval = undefined;
        }
        const locked =
            countdown.startedAt !== null || (countdown.elapsed > 0 && countdown.elapsed < countdown.duration);
        for (const control of [minutes, seconds, ...steppers]) control.disabled = locked;
    }

    function toggle(timer) {
        const now = performance.now();
        if (timer.startedAt === null) {
            timer.startedAt = now;
            timerInterval ??= setInterval(renderTimers, 150);
        } else {
            timer.elapsed = elapsed(timer, now);
            timer.startedAt = null;
        }
        renderTimers();
    }

    timers.stopwatch.toggle.addEventListener("click", () => toggle(timers.stopwatch));
    for (const button of steppers) {
        button.addEventListener("click", () => {
            const input = button.closest(".info-timer-stepper").querySelector("input");
            input.stepUp(Number(button.dataset.timerStep));
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
    }
    form.addEventListener("input", () => {
        timers.countdown.elapsed = 0;
        timers.countdown.duration = 0;
        status.textContent = "";
        renderTimers();
    });
    form.addEventListener("submit", (event) => {
        event.preventDefault();
        const timer = timers.countdown;
        if (timer.startedAt === null && timer.elapsed >= timer.duration) {
            const duration = requestedDuration();
            if (duration <= 0) {
                status.textContent = labels.invalid_duration;
                return;
            }
            timer.elapsed = 0;
            timer.duration = duration;
            status.textContent = "";
        }
        toggle(timer);
    });
    document.addEventListener("visibilitychange", renderTimers);
    renderTimers();
}