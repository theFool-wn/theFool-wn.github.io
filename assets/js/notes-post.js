(() => {
    "use strict";

    const article = document.querySelector("[data-note-article]");
    if (!article) return;

    const prose = article.querySelector("[data-note-prose]");
    const chinese = document.documentElement.lang === "zh";
    const mobile = window.matchMedia("(max-width: 860px)");

    function localizeNavigation() {
        const requested = new URLSearchParams(location.search).get("nav");
        const language = requested === "en" || requested === "zh" ? requested : chinese ? "zh" : "en";

        for (const element of document.querySelectorAll("[data-site-nav], [data-note-chrome]")) {
            element.lang = language;
        }

        const localized = document.querySelectorAll("[data-note-label-en], [data-note-href-en], [data-note-aria-en]");
        for (const element of localized) {
            const label = element.getAttribute("data-note-label-" + language);
            const href = element.getAttribute("data-note-href-" + language);
            const aria = element.getAttribute("data-note-aria-" + language);
            const textLanguage = element.getAttribute("data-note-text-lang-" + language);

            if (label !== null) element.textContent = label;
            if (textLanguage) element.lang = textLanguage;
            if (href !== null) {
                if (href) {
                    element.setAttribute("href", href);
                    element.removeAttribute("aria-disabled");
                    element.removeAttribute("role");
                } else {
                    element.removeAttribute("href");
                    element.setAttribute("role", "link");
                    element.setAttribute("aria-disabled", "true");
                }
            }
            if (aria !== null) {
                element.setAttribute("aria-label", aria);
                if (element.hasAttribute("title")) element.title = aria;
            }
        }
    }

    function enhanceDirectory() {
        const directory = article.querySelector("[data-note-directory]");
        if (!directory) return;

        const panel = directory.querySelector(".note-directory__panel");
        const current = panel.querySelector('[aria-current="page"]')?.closest(".notes-list__entry");
        directory.addEventListener("toggle", () => {
            if (!directory.open || !current) return;
            const bounds = panel.getBoundingClientRect();
            const link = current.getBoundingClientRect();
            if (link.top < bounds.top) {
                panel.scrollTop += link.top - bounds.top;
            } else if (link.bottom > bounds.bottom) {
                panel.scrollTop += link.bottom - bounds.bottom;
            }
        });

        document.addEventListener("click", (event) => {
            if (directory.open && !directory.contains(event.target)) directory.open = false;
        });
        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape" && directory.open) {
                directory.open = false;
                directory.querySelector("summary").focus({ preventScroll: true });
            }
        });
    }

    function enhanceOutline() {
        const outline = article.querySelector("[data-note-outline]");
        const details = outline.querySelector("details");
        const navigation = outline.querySelector("nav");
        const list = outline.querySelector("[data-note-outline-list]");
        const headings = [...prose.querySelectorAll("h2, h3, h4, h5, h6")].filter((heading) =>
            heading.textContent.trim()
        );

        if (!headings.length) {
            article.classList.add("note-article--no-outline");
            return;
        }
        article.classList.remove("note-article--no-outline");

        // Keep Markdown and author-supplied anchors, including non-Latin IDs.
        const headingSet = new Set(headings);
        const usedIds = new Set(
            [...document.querySelectorAll("[id]")]
                .filter((element) => !headingSet.has(element))
                .map((element) => element.id)
        );

        function reserveId(base) {
            let id = base;
            let suffix = 2;
            while (usedIds.has(id)) id = base + "-" + suffix++;
            usedIds.add(id);
            return id;
        }

        let initialHash = "";
        try {
            initialHash = decodeURIComponent(window.location.hash.slice(1));
        } catch {
            // A malformed hash is harmless.
        }
        const unresolvedHash = initialHash && !document.getElementById(initialHash);

        const roots = [];
        const entries = [];
        const stack = [];

        for (const heading of headings) {
            const title = heading.textContent.trim();
            const slug =
                title
                    .normalize("NFKC")
                    .toLowerCase()
                    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
                    .replace(/^-+|-+$/g, "") || "section";
            heading.id = reserveId(heading.id || slug);

            const level = Number(heading.tagName.slice(1));
            while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
            const parent = stack[stack.length - 1] || null;
            const entry = {
                heading,
                title,
                level,
                parent,
                children: [],
                manuallyOpen: false
            };
            (parent ? parent.children : roots).push(entry);
            entries.push(entry);
            stack.push(entry);
        }

        function setExpanded(entry, expanded) {
            entry.toggle.setAttribute("aria-expanded", String(expanded));
            entry.childList.hidden = !expanded;
        }

        function render(entries, container, depth = 0) {
            for (const entry of entries) {
                const item = document.createElement("li");
                const row = document.createElement("div");
                row.className = "note-outline__row";

                const link = document.createElement("a");
                link.className = "note-outline__link";
                link.style.setProperty("--note-outline-depth", depth);
                link.textContent = entry.title;
                link.href = "#" + encodeURIComponent(entry.heading.id);
                link.addEventListener("click", () => {
                    if (mobile.matches) details.open = false;
                });
                entry.link = link;
                row.append(link);
                item.append(row);

                if (entry.children.length) {
                    const toggle = document.createElement("button");
                    toggle.type = "button";
                    toggle.className = "note-outline__toggle";
                    toggle.setAttribute(
                        "aria-label",
                        (chinese ? "展开或收起 " : "Toggle subsections of ") + entry.title
                    );
                    const children = document.createElement("ul");
                    children.id = reserveId("note-outline-" + entry.heading.id);
                    toggle.setAttribute("aria-controls", children.id);
                    entry.toggle = toggle;
                    entry.childList = children;
                    setExpanded(entry, false);

                    toggle.addEventListener("click", () => {
                        const expanded = children.hidden;
                        entry.manuallyOpen = expanded;
                        setExpanded(entry, expanded);
                    });

                    row.append(toggle);
                    item.append(children);
                    render(entry.children, children, depth + 1);
                }
                container.append(item);
            }
        }

        render(roots, list);
        outline.hidden = false;

        function syncOutline() {
            details.open = !mobile.matches;
        }

        syncOutline();
        mobile.addEventListener("change", syncOutline);
        document.addEventListener("click", (event) => {
            if (mobile.matches && details.open && !outline.contains(event.target)) {
                details.open = false;
            }
        });
        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape" && mobile.matches && details.open) {
                details.open = false;
                details.querySelector("summary").focus({ preventScroll: true });
            }
        });

        let active = null;
        const bar = document.querySelector(".site-nav__bar");
        const supportsHover = window.matchMedia("(hover: hover)");

        function revealActive() {
            if (!active || !details.open) return;
            const viewport = navigation.getBoundingClientRect();
            const link = active.link.getBoundingClientRect();
            if (link.top < viewport.top) {
                navigation.scrollTop += link.top - viewport.top;
            } else if (link.bottom > viewport.bottom) {
                navigation.scrollTop += link.bottom - viewport.bottom;
            }
        }

        details.addEventListener("toggle", () => {
            if (details.open) revealActive();
        });

        function setActive(entry) {
            if (entry === active) return;
            if (active) active.link.removeAttribute("aria-current");

            active = entry;
            entry.link.setAttribute("aria-current", "location");

            // Long tutorials keep inactive chapter branches folded. Manual openings survive.
            const branch = new Set();
            for (let node = entry; node; node = node.parent) branch.add(node);
            for (const node of entries) {
                if (node.toggle) setExpanded(node, branch.has(node) || node.manuallyOpen);
            }

            if (!supportsHover.matches || !navigation.matches(":hover")) revealActive();
        }

        let frame = 0;
        function updateActive() {
            frame = 0;
            const barBottom = bar ? bar.getBoundingClientRect().bottom : 0;
            const outlineBox = outline.getBoundingClientRect();
            const obstruction = mobile.matches && outlineBox.top <= barBottom + 1 ? outlineBox.bottom : barBottom;
            const readingLine = obstruction + 32;
            let current = entries[0];
            for (const entry of entries) {
                if (!entry.heading.getClientRects().length) continue;
                if (entry.heading.getBoundingClientRect().top > readingLine) break;
                current = entry;
            }

            if (
                window.scrollY > 0 &&
                window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 3
            ) {
                current = entries[entries.length - 1];
            }
            setActive(current);
        }

        function scheduleUpdate() {
            if (!frame) frame = requestAnimationFrame(updateActive);
        }

        window.addEventListener("scroll", scheduleUpdate, { passive: true });
        window.addEventListener("resize", scheduleUpdate, { passive: true });
        window.addEventListener("hashchange", scheduleUpdate);
        window.addEventListener("load", scheduleUpdate, { once: true });
        if (document.fonts) document.fonts.ready.then(scheduleUpdate);
        if ("ResizeObserver" in window) {
            const observer = new ResizeObserver(scheduleUpdate);
            observer.observe(prose);
        }

        if (unresolvedHash) {
            const target = document.getElementById(initialHash);
            if (headingSet.has(target)) target.scrollIntoView();
        }
        scheduleUpdate();
    }

    function enhanceCode() {
        const labels = chinese
            ? { code: "代码", copy: "复制代码", copied: "已复制", select: "已选中代码，请手动复制" }
            : { code: "Code", copy: "Copy code", copied: "Copied", select: "Code selected; copy manually" };

        for (const pre of prose.querySelectorAll("pre")) {
            const code = pre.querySelector(":scope > code");
            if (!code || !pre.isConnected || pre.closest(".note-code")) continue;

            const original = pre.closest(".highlighter-rouge") || pre.closest("figure.highlight, div.highlight") || pre;
            const languageClass = [...original.classList, ...code.classList].find((name) =>
                name.startsWith("language-")
            );
            const language = languageClass ? languageClass.slice(9) : "";

            // Normalize explicitly numbered Rouge blocks to the same gutter without losing highlighted tokens.
            const rougeTable = code.querySelector(".rouge-table");
            const lineNumbers = rougeTable?.querySelector(".lineno")?.textContent.replace(/\n$/, "");
            const numberedSource = rougeTable?.querySelector(".code pre, .rouge-code pre");
            if (numberedSource) code.replaceChildren(...numberedSource.childNodes);
            pre.classList.add("note-code__source");

            const block = document.createElement("div");
            block.className = "note-code";

            const toolbar = document.createElement("div");
            toolbar.className = "note-code__toolbar";
            const label = document.createElement("span");
            label.className = "note-code__language";
            label.textContent = code.dataset.lang || (language === "plaintext" ? "" : language) || labels.code;

            const copy = document.createElement("button");
            copy.className = "note-code__copy";
            copy.type = "button";
            const icon = document.createElement("i");
            icon.setAttribute("aria-hidden", "true");
            copy.append(icon);
            const setCopyState = (symbol, label, copied = false) => {
                icon.className = "fa-solid " + symbol;
                copy.title = label;
                copy.setAttribute("aria-label", label);
                copy.classList.toggle("note-code__copy--copied", copied);
            };
            setCopyState("fa-copy", labels.copy);
            let resetTimer;

            copy.addEventListener("click", async () => {
                clearTimeout(resetTimer);
                try {
                    await navigator.clipboard.writeText(code.textContent);
                    setCopyState("fa-check", labels.copied, true);
                } catch {
                    const selection = window.getSelection();
                    if (!selection) return;
                    const range = document.createRange();
                    range.selectNodeContents(code);
                    selection.removeAllRanges();
                    selection.addRange(range);
                    setCopyState("fa-circle-exclamation", labels.select);
                }
                resetTimer = setTimeout(() => {
                    setCopyState("fa-copy", labels.copy);
                }, 2000);
            });

            toolbar.append(label, copy);
            original.before(block);
            block.append(toolbar);

            const body = document.createElement("div");
            body.className = "note-code__body";
            const numbers = document.createElement("div");
            numbers.className = "note-code__numbers";
            numbers.setAttribute("aria-hidden", "true");
            const lineCount = code.textContent.replace(/\n$/, "").split("\n").length;
            numbers.textContent = lineNumbers || Array.from({ length: lineCount }, (_, index) => index + 1).join("\n");
            body.append(numbers, original);
            block.append(body);
        }
    }

    function enhanceReferences() {
        // A labelled standalone Markdown image can use its alt text or title as a caption.
        for (const image of prose.querySelectorAll("img")) {
            if (image.closest("figure")) continue;
            const paragraph = image.parentElement;
            const id = image.id || paragraph.id;
            if (
                !id.startsWith("fig-") ||
                paragraph.tagName !== "P" ||
                paragraph.children.length !== 1 ||
                paragraph.textContent.trim()
            )
                continue;

            const figure = document.createElement("figure");
            figure.className = "note-figure";
            figure.id = id;
            const caption = document.createElement("figcaption");
            caption.textContent = image.title || image.alt;
            paragraph.replaceWith(figure);
            if (image.id === id) image.removeAttribute("id");
            figure.append(image, caption);
        }

        const labels = new Map();
        function numberCaption(element, caption, label) {
            caption.prepend(label + (caption.textContent.trim() ? ". " : ""));
            if (element.id) labels.set(element.id, label);
        }

        let figureNumber = 0;
        for (const figure of prose.querySelectorAll("figure")) {
            if (figure.closest(".note-code, .highlight")) continue;
            let caption = figure.querySelector(":scope > figcaption");
            if (!caption && !figure.id) continue;
            if (!caption) {
                caption = document.createElement("figcaption");
                figure.append(caption);
            }
            numberCaption(figure, caption, (chinese ? "图 " : "Figure ") + ++figureNumber);
        }

        let tableNumber = 0;
        for (const table of prose.querySelectorAll("table")) {
            if (table.closest(".note-code, .highlight")) continue;
            const caption = table.caption || table.createCaption();
            if (!caption.textContent.trim() && table.title) caption.textContent = table.title;
            numberCaption(table, caption, (chinese ? "表 " : "Table ") + ++tableNumber);
        }

        for (const link of prose.querySelectorAll('a[href^="#"]')) {
            let id;
            try {
                id = decodeURIComponent(link.getAttribute("href").slice(1));
            } catch {
                continue;
            }
            const label = labels.get(id);
            const shorthand = /^(图|表|figure|fig\.?|table)?$/i.test(link.textContent.trim());
            if (label && (shorthand || link.classList.contains("note-ref"))) {
                link.textContent = label;
                link.classList.add("note-prose__reference");
                if (/^[\p{L}\p{N}]/u.test(link.nextSibling?.textContent || "")) {
                    link.after(" ");
                }
            }
        }
    }

    function enhanceTables() {
        for (const table of prose.querySelectorAll("table")) {
            if (table.closest(".note-code, .highlight, .note-table")) continue;
            const wrapper = document.createElement("div");
            wrapper.className = "note-table";
            wrapper.tabIndex = 0;
            wrapper.setAttribute("role", "region");
            wrapper.setAttribute("aria-label", table.caption?.textContent.trim() || (chinese ? "表格" : "Table"));
            table.before(wrapper);
            wrapper.append(table);
        }
    }

    function preparePrintCode() {
        for (const block of prose.querySelectorAll(".note-code")) {
            if (block.querySelector(".note-code__print")) continue;

            const source = block.querySelector(".note-code__source code");
            const numbers = block.querySelector(".note-code__numbers");
            if (!source || !numbers) continue;

            const lineNumbers = numbers.textContent.split("\n");
            const digits = lineNumbers.reduce((maximum, number) => Math.max(maximum, number.trim().length), 1);
            const printBody = document.createElement("div");
            printBody.className = "note-code__print highlight";
            printBody.style.setProperty("--note-code-print-gutter", digits + 1 + "ch");

            const range = document.createRange();
            range.setStart(source, 0);
            let lineIndex = 0;

            function appendLine() {
                const line = document.createElement("div");
                line.className = "note-code__print-line";
                const number = document.createElement("span");
                number.className = "note-code__print-number";
                number.setAttribute("aria-hidden", "true");
                number.textContent = lineNumbers[lineIndex];
                const code = document.createElement("code");
                code.className = "note-code__print-source";

                let content = range.cloneContents();
                let ancestor = range.commonAncestorContainer;
                if (ancestor.nodeType === Node.TEXT_NODE) ancestor = ancestor.parentElement;
                while (ancestor !== source) {
                    // A range inside a multiline token needs its surrounding highlight span as well.
                    const wrapper = ancestor.cloneNode(false);
                    wrapper.append(content);
                    content = wrapper;
                    ancestor = ancestor.parentElement;
                }
                code.append(content);
                for (const element of code.querySelectorAll("[id]")) element.removeAttribute("id");
                line.append(number, code);
                printBody.append(line);
                lineIndex++;
            }

            // Preserve Rouge spans while giving every printed line its own number and wrapping area.
            const walker = document.createTreeWalker(source, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                let offset = node.data.indexOf("\n");
                while (offset !== -1) {
                    range.setEnd(node, offset);
                    appendLine();
                    range.setStart(node, offset + 1);
                    offset = node.data.indexOf("\n", offset + 1);
                }
            }

            if (lineIndex < lineNumbers.length) {
                range.setEnd(source, source.childNodes.length);
                appendLine();
            }

            block.append(printBody);
        }
    }

    function enhancePrinting() {
        const button = article.querySelector("[data-note-print]");
        if (!button) return;

        const root = document.documentElement;
        const title = article.querySelector(".note-heading h1").textContent.trim();
        root.style.setProperty("--note-print-site", JSON.stringify(article.dataset.notePrintSite));
        root.style.setProperty("--note-print-title", JSON.stringify(title));

        const frameLoads = [...prose.querySelectorAll("iframe")].map((frame) => {
            if (performance.getEntriesByName(frame.src).some((entry) => entry.initiatorType === "iframe")) {
                return Promise.resolve();
            }
            return new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
        });
        const pageLoaded = document.readyState === "complete"
            ? Promise.resolve()
            : new Promise((resolve) => window.addEventListener("load", resolve, { once: true }));

        function preparePrint() {
            const date = new Date();
            const year = date.getFullYear();
            const month = String(date.getMonth() + 1).padStart(2, "0");
            const day = String(date.getDate()).padStart(2, "0");
            const label = chinese ? "打印日期 " : "Printed ";
            root.style.setProperty("--note-print-date", JSON.stringify(label + `${year}-${month}-${day}`));

            for (const media of prose.querySelectorAll('img[loading="lazy"], iframe[loading="lazy"]')) {
                media.loading = "eager";
            }
            preparePrintCode();
        }

        window.addEventListener("beforeprint", preparePrint);
        button.hidden = false;
        button.addEventListener("click", async () => {
            button.disabled = true;
            button.setAttribute("aria-busy", "true");

            try {
                preparePrint();
                const images = Array.from(prose.querySelectorAll("img"), (image) => image.decode());
                const resources = [
                    ...images,
                    ...frameLoads,
                    document.fonts?.ready,
                    pageLoaded.then(() => window.MathJax?.startup?.promise)
                ];
                let timer;
                await Promise.race([
                    Promise.allSettled(resources),
                    new Promise((resolve) => { timer = setTimeout(resolve, 5000); })
                ]);
                clearTimeout(timer);
                window.print();
            } finally {
                button.disabled = false;
                button.removeAttribute("aria-busy");
            }
        });
    }

    localizeNavigation();
    enhanceDirectory();
    enhanceCode();
    enhanceReferences();
    enhanceTables();
    enhanceOutline();
    enhancePrinting();
})();