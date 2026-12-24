(() => {
    const scriptUrl = new URL(document.currentScript.src);
    const editor = document.querySelector("[data-web-editor]");
    if (!editor) return;

    const dialog = editor.querySelector("[data-editor-dialog]");
    const panes = editor.querySelector("[data-editor-panes]");
    const source = editor.querySelector("[data-editor-source]");
    const codeArea = source.parentElement;
    const codeGuide = editor.querySelector("[data-editor-code-guide]");
    const preview = editor.querySelector("[data-editor-preview]");
    const separator = editor.querySelector("[data-editor-separator]");
    const paneButtons = [...editor.querySelectorAll("[data-editor-toggle]")];
    const fullscreen = editor.querySelector("[data-editor-fullscreen]");
    const format = editor.querySelector("[data-editor-format]");
    const indent = editor.querySelector("[data-editor-indent]");
    const status = editor.querySelector("[data-editor-status]");
    const minimum = Number(separator.getAttribute("aria-valuemin"));
    const maximum = Number(separator.getAttribute("aria-valuemax"));
    let stacked = false;
    let hiddenPane;
    let split = Number(separator.getAttribute("aria-valuenow"));
    let dragPointer;
    let formatterPromise;
    let activeLine;

    const previewHead = [
        "<!doctype html>",
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' https:; style-src 'unsafe-inline' https:; img-src data: blob: https: ${location.origin}; form-action 'none'; base-uri 'none'">`
    ].join("");

    function run() {
        status.textContent = "";
        const html = source.value.replace(/^\s*<!doctype\s+html\s*>/i, "");
        preview.srcdoc = previewHead + html;
    }

    function updateActiveLine() {
        const caret = source.selectionDirection === "backward" ? source.selectionStart : source.selectionEnd;
        const index = source.value.slice(0, caret).split("\n").length - 1;
        const line = codeGuide.children[index];
        if (line === activeLine) return;

        activeLine?.classList.remove("web-editor__code-line--active");
        line?.classList.add("web-editor__code-line--active");
        activeLine = line;
    }

    function syncCodeScroll() {
        codeGuide.style.transform = `translateY(${-source.scrollTop}px)`;
    }

    function updateCodeGuide() {
        const lines = source.value.split("\n");
        const rows = document.createDocumentFragment();
        lines.forEach((text, index) => {
            const row = document.createElement("div");
            row.className = "web-editor__code-line";
            row.dataset.lineNumber = index + 1;

            // Match the textarea's wrapping while leaving the source text visible only in the textarea.
            const mirror = document.createElement("span");
            mirror.textContent = text;
            row.append(mirror);
            rows.append(row);
        });
        codeGuide.replaceChildren(rows);
        const digits = Math.max(2, String(lines.length).length);
        codeArea.style.setProperty("--code-digits", digits + "ch");
        updateActiveLine();
        syncCodeScroll();
    }

    source.addEventListener("input", updateCodeGuide);
    source.addEventListener("scroll", syncCodeScroll);
    for (const event of ["selectionchange", "select", "keyup", "click"]) {
        source.addEventListener(event, updateActiveLine);
    }
    new ResizeObserver(() => {
        const scrollbar = source.offsetWidth - source.clientWidth;
        codeGuide.style.setProperty("--code-scrollbar", scrollbar + "px");
        syncCodeScroll();
    }).observe(source);

    function replaceSourceRange(start, end, text) {
        source.setSelectionRange(start, end);
        const command = text ? "insertText" : "delete";
        // Use the browser's editing command so shortcuts participate in native undo and redo.
        if (document.execCommand?.(command, false, text)) return;

        source.setRangeText(text, start, end, "end");
        updateCodeGuide();
    }

    function columnWidth(text, tabWidth) {
        let column = 0;
        for (const character of text) {
            column += character === "\t" ? tabWidth - (column % tabWidth) : 1;
        }
        return column;
    }

    function indentSelectedLines(lineStart, tabWidth, outdent) {
        const { value, selectionStart: start, selectionEnd: end, selectionDirection: direction } = source;
        // A selection ending at the start of the next line excludes that line.
        const lastOffset = end > start && value[end - 1] === "\n" ? end - 1 : end;
        const nextBreak = value.indexOf("\n", lastOffset);
        const lineEnd = nextBreak === -1 ? value.length : nextBreak;
        const original = value.slice(lineStart, lineEnd);
        const lines = original.split("\n");
        const deltas = [];
        const modified = lines
            .map((line) => {
                if (!outdent) {
                    deltas.push(tabWidth);
                    return " ".repeat(tabWidth) + line;
                }

                const leading = line.match(/^[ \t]*/)[0];
                const tabIndex = leading.indexOf("\t");
                const firstIndent = tabIndex === -1 ? leading.length : tabIndex + 1;
                const removed = Math.min(tabWidth, firstIndent);
                deltas.push(-removed);
                return line.slice(removed);
            })
            .join("\n");
        if (modified === original) return;

        replaceSourceRange(lineStart, lineEnd, modified);
        const lastLineStart = lineEnd - lines.at(-1).length;
        const lastDelta = deltas.at(-1);
        const earlierDelta = modified.length - original.length - lastDelta;
        const newStart = Math.max(lineStart, start + deltas[0]);
        const newEnd = Math.max(lastLineStart, end + lastDelta) + earlierDelta;
        source.setSelectionRange(newStart, newEnd, direction);
        updateActiveLine();
    }

    indent.addEventListener("change", () => {
        codeArea.style.setProperty("--code-tab-width", indent.value);
    });

    let tabLeavesEditor = false;
    source.addEventListener("blur", () => {
        tabLeavesEditor = false;
    });
    source.addEventListener("keydown", (event) => {
        if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.key === "Tab" && tabLeavesEditor) {
            tabLeavesEditor = false;
            return;
        }
        if (event.key !== "Shift") tabLeavesEditor = event.key === "Escape";
        if (!["Tab", "Enter", "Backspace"].includes(event.key)) return;

        const { value, selectionStart: start, selectionEnd: end } = source;
        const lineStart = value.slice(0, start).lastIndexOf("\n") + 1;
        const beforeCaret = value.slice(lineStart, start);
        const tabWidth = Number(indent.value);

        if (event.key === "Tab") {
            event.preventDefault();
            if (event.shiftKey || start !== end) {
                indentSelectedLines(lineStart, tabWidth, event.shiftKey);
            } else {
                const spaces = tabWidth - (columnWidth(beforeCaret, tabWidth) % tabWidth);
                replaceSourceRange(start, end, " ".repeat(spaces));
            }
            return;
        }

        if (event.key === "Enter") {
            const leading = beforeCaret.match(/^[ \t]*/)[0];
            const extra = /[{[(][ \t]*$/.test(beforeCaret) ? " ".repeat(tabWidth) : "";
            if (leading || extra) {
                event.preventDefault();
                replaceSourceRange(start, end, "\n" + leading + extra);
            }
            return;
        }

        if (start === end && /^[ \t]+$/.test(beforeCaret)) {
            const trailingSpaces = beforeCaret.match(/ *$/)[0].length;
            const toPreviousStop = ((columnWidth(beforeCaret, tabWidth) - 1) % tabWidth) + 1;
            const spaces = Math.min(trailingSpaces, toPreviousStop);
            if (spaces > 1) {
                event.preventDefault();
                replaceSourceRange(start - spaces, start, "");
            }
        }
    });

    function setButton(button, label, icon) {
        button.setAttribute("aria-label", label);
        button.title = label;
        button.querySelector("i").className = "fa-solid " + icon;
    }

    function updatePanes() {
        panes.toggleAttribute("data-single", Boolean(hiddenPane));
        separator.hidden = Boolean(hiddenPane);
        separator.setAttribute("aria-orientation", stacked ? "horizontal" : "vertical");

        for (const button of paneButtons) {
            const name = button.dataset.editorToggle;
            const hidden = name === hiddenPane;
            const towardSource = (name === "source") !== hidden;
            const direction = stacked ? (towardSource ? "up" : "down") : towardSource ? "left" : "right";

            document.getElementById(button.getAttribute("aria-controls")).hidden = hidden;
            button.setAttribute("aria-expanded", String(!hidden));
            const icon = (hidden ? "fa-chevron-" : "fa-angles-") + direction;
            setButton(button, hidden ? button.dataset.openLabel : button.dataset.closeLabel, icon);
        }
    }

    function setSplit(value) {
        split = Math.max(minimum, Math.min(maximum, value));
        panes.style.setProperty("--source-fr", split + "fr");
        panes.style.setProperty("--preview-fr", 100 - split + "fr");
        separator.setAttribute("aria-valuenow", String(Math.round(split)));
    }

    function updateOrientation() {
        const width = panes.clientWidth || editor.clientWidth;
        if (!width) return;
        const nextStacked = width < 480;
        if (nextStacked === stacked) return;

        stacked = nextStacked;
        panes.toggleAttribute("data-stacked", stacked);
        updatePanes();
    }

    new ResizeObserver(updateOrientation).observe(editor.querySelector(".web-editor__toolbar"));

    for (const button of paneButtons) {
        button.addEventListener("click", () => {
            const name = button.dataset.editorToggle;
            hiddenPane = hiddenPane === name ? undefined : name;
            updatePanes();
        });
    }

    separator.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || dragPointer !== undefined) return;
        event.preventDefault();
        dragPointer = event.pointerId;
        separator.focus({ preventScroll: true });
        separator.setPointerCapture(dragPointer);
        panes.classList.add("web-editor__panes--resizing");
    });

    separator.addEventListener("pointermove", (event) => {
        if (event.pointerId !== dragPointer) return;
        const rect = panes.getBoundingClientRect();
        const grip = separator.getBoundingClientRect();
        const offset = stacked
            ? event.clientY - rect.top - grip.height / 2
            : event.clientX - rect.left - grip.width / 2;
        const span = stacked ? rect.height - grip.height : rect.width - grip.width;
        if (span > 0) setSplit((offset / span) * 100);
    });

    separator.addEventListener("lostpointercapture", (event) => {
        if (event.pointerId !== dragPointer) return;
        dragPointer = undefined;
        panes.classList.remove("web-editor__panes--resizing");
    });

    separator.addEventListener("keydown", (event) => {
        const previous = stacked ? "ArrowUp" : "ArrowLeft";
        const next = stacked ? "ArrowDown" : "ArrowRight";
        let value;
        if (event.key === previous) value = split - 5;
        else if (event.key === next) value = split + 5;
        else if (event.key === "Home") value = minimum;
        else if (event.key === "End") value = maximum;
        else return;

        event.preventDefault();
        setSplit(value);
    });

    function setFullscreen(expanded) {
        dialog.close();
        if (expanded) dialog.showModal();
        else dialog.show();
        updateOrientation();
        fullscreen.setAttribute("aria-pressed", String(expanded));
        setButton(
            fullscreen,
            expanded ? fullscreen.dataset.closeLabel : fullscreen.dataset.openLabel,
            expanded ? "fa-compress" : "fa-expand"
        );
        fullscreen.focus({ preventScroll: true });
    }

    fullscreen.addEventListener("click", () => setFullscreen(!dialog.matches(":modal")));
    dialog.addEventListener("cancel", (event) => {
        event.preventDefault();
        setFullscreen(false);
    });

    function loadFormatter() {
        if (!formatterPromise) {
            const base = new URL("vendor/prettier/", scriptUrl);
            const modules = ["standalone", "plugins/html", "plugins/postcss", "plugins/babel", "plugins/estree"];
            formatterPromise = Promise.all(
                modules.map((module) => {
                    const url = new URL(module + ".mjs", base);
                    url.search = scriptUrl.search;
                    return import(url.href);
                })
            ).catch((error) => {
                formatterPromise = undefined;
                throw error;
            });
        }
        return formatterPromise;
    }

    format.addEventListener("click", async () => {
        const originalCode = source.value;
        if (!originalCode.trim()) return;

        const cursor = source.selectionStart;
        const tabWidth = Number(indent.value);
        format.disabled = true;
        status.textContent = "";
        let failure = editor.dataset.formatLoadFailed;

        try {
            const [{ formatWithCursor }, ...plugins] = await loadFormatter();
            failure = editor.dataset.formatFailed;
            const result = await formatWithCursor(originalCode, {
                parser: "html",
                plugins,
                tabWidth,
                useTabs: false,
                cursorOffset: cursor
            });
            if (source.value !== originalCode) return;

            source.value = result.formatted.replace(/(?:\r?\n[ \t]*)+$/, "");
            const offset = Math.min(result.cursorOffset, source.value.length);
            source.setSelectionRange(offset, offset);
            updateCodeGuide();
        } catch {
            status.textContent = failure;
        } finally {
            format.disabled = false;
        }
    });

    const runButton = editor.querySelector("[data-editor-run]");
    runButton.setAttribute("aria-keyshortcuts", "Control+Enter Meta+Enter");
    runButton.addEventListener("click", run);
    source.addEventListener("keydown", (event) => {
        if (
            event.key === "Enter" &&
            (event.ctrlKey || event.metaKey) &&
            !event.altKey &&
            !event.isComposing &&
            !event.repeat
        ) {
            event.preventDefault();
            run();
        }
    });
    editor.querySelector("[data-editor-reset]").addEventListener("click", () => {
        source.value = source.defaultValue;
        source.setSelectionRange(0, 0);
        source.scrollTop = 0;
        updateCodeGuide();
        run();
    });
    updateOrientation();
    updateCodeGuide();
    run();
})();