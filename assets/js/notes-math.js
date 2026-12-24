(() => {
    "use strict";

    const prose = document.querySelector("[data-note-prose]");
    if (!prose) return;

    const chinese = document.documentElement.lang === "zh";
    const labels = chinese
        ? {
              tex: "复制 TeX 源码",
              svgCode: "复制 SVG 源码",
              svgImage: "复制 SVG 图片",
              pngImage: "复制 PNG 图片",
              copied: "已复制",
              failed: "复制失败",
              unsupported: "当前浏览器不支持此图片格式"
          }
        : {
              tex: "Copy TeX source",
              svgCode: "Copy SVG source",
              svgImage: "Copy SVG image",
              pngImage: "Copy PNG image",
              copied: "Copied",
              failed: "Copy failed",
              unsupported: "This image format is not supported by the browser"
          };
    let activeMenu = null;
    let closeTimer;

    function closeMenu() {
        clearTimeout(closeTimer);
        activeMenu?.remove();
        activeMenu = null;
    }

    async function copyText(value) {
        if (navigator.clipboard?.writeText) {
            try {
                await navigator.clipboard.writeText(value);
                return;
            } catch {
                // Fall back to the browser's selection-based clipboard operation.
            }
        }

        const input = document.createElement("textarea");
        input.value = value;
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.append(input);
        input.select();
        const success = document.execCommand("copy");
        input.remove();
        if (!success) throw new Error(labels.failed);
    }

    function exportSvg(svg) {
        const clone = svg.cloneNode(true);
        const bounds = svg.getBoundingClientRect();
        const width = Math.max(1, bounds.width);
        const height = Math.max(1, bounds.height);
        clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
        clone.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink");
        clone.setAttribute("width", width + "px");
        clone.setAttribute("height", height + "px");
        clone.style.color = "#000000";

        const group = clone.querySelector("g");
        if (group) {
            group.setAttribute("fill", "#000000");
            group.setAttribute("stroke", "#000000");
        }

        const namespace = "http://www.w3.org/2000/svg";
        const definitions =
            clone.querySelector("defs") ||
            clone.insertBefore(document.createElementNS(namespace, "defs"), clone.firstChild);
        const style = document.createElementNS(namespace, "style");
        style.textContent = `
            svg a { fill: blue; stroke: blue; }
            [data-mml-node="merror"] > g { fill: red; stroke: red; }
            [data-mml-node="merror"] > rect[data-background] { fill: yellow; stroke: none; }
            [data-frame], [data-line] { stroke-width: 70px; fill: none; }
            .mjx-dashed { stroke-dasharray: 140; }
            .mjx-dotted { stroke-linecap: round; stroke-dasharray: 0,140; }
            use[data-c] { stroke-width: 3px; }
        `;
        definitions.append(style);

        return { source: new XMLSerializer().serializeToString(clone), width, height };
    }

    async function copySvgImage(source) {
        if (!navigator.clipboard?.write || !window.ClipboardItem || !ClipboardItem.supports?.("image/svg+xml")) {
            throw new Error(labels.unsupported);
        }
        const blob = new Blob([source], { type: "image/svg+xml" });
        await navigator.clipboard.write([new ClipboardItem({ "image/svg+xml": blob })]);
    }

    async function copyPngImage({ source, width, height }) {
        if (!navigator.clipboard?.write || !window.ClipboardItem) {
            throw new Error(labels.unsupported);
        }
        const scale = Math.min(20, 8192 / Math.max(width, height), Math.sqrt(24000000 / (width * height)));
        const png = new Promise((resolve, reject) => {
            const url = URL.createObjectURL(new Blob([source], { type: "image/svg+xml" }));
            const image = new Image();
            image.onload = () => {
                try {
                    const canvas = document.createElement("canvas");
                    canvas.width = Math.ceil(width * scale);
                    canvas.height = Math.ceil(height * scale);
                    const context = canvas.getContext("2d");
                    if (!context) throw new Error(labels.failed);
                    context.drawImage(image, 0, 0, canvas.width, canvas.height);
                    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error(labels.failed))), "image/png");
                } catch (error) {
                    reject(error);
                } finally {
                    URL.revokeObjectURL(url);
                }
            };
            image.onerror = () => {
                URL.revokeObjectURL(url);
                reject(new Error(labels.failed));
            };
            image.src = url;
        });
        await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    }

    prose.addEventListener(
        "contextmenu",
        (event) => {
            const container = event.target.closest?.("mjx-container");
            const mathList = window.MathJax?.startup?.document?.math;
            if (!container || !mathList) return;
            const item = Array.from(mathList).find((math) => math.typesetRoot === container);
            if (!item) return;

            event.preventDefault();
            event.stopImmediatePropagation();
            closeMenu();

            const svg = container.querySelector("svg");
            const exported = svg ? exportSvg(svg) : null;
            const menu = document.createElement("div");
            menu.className = "math-copy-menu";
            menu.setAttribute("role", "menu");

            function addOption(label, action) {
                const button = document.createElement("button");
                button.type = "button";
                button.textContent = label;
                button.setAttribute("role", "menuitem");
                button.addEventListener("click", async () => {
                    clearTimeout(closeTimer);
                    try {
                        await action();
                        if (activeMenu !== menu) return;
                        const check = document.createElement("i");
                        check.className = "fa-solid fa-check";
                        check.setAttribute("aria-hidden", "true");
                        button.replaceChildren(check, " " + labels.copied);
                        closeTimer = setTimeout(closeMenu, 900);
                    } catch (error) {
                        if (activeMenu !== menu) return;
                        button.textContent = labels.failed;
                        button.title = error.message;
                        closeTimer = setTimeout(() => {
                            button.textContent = label;
                        }, 1800);
                    }
                });
                menu.append(button);
            }

            addOption(labels.tex, () => copyText(item.math));
            if (exported) {
                addOption(labels.svgCode, () => copyText(exported.source));
                addOption(labels.svgImage, () => copySvgImage(exported.source));
                addOption(labels.pngImage, () => copyPngImage(exported));
            }

            document.body.append(menu);
            activeMenu = menu;
            menu.style.left = Math.max(8, Math.min(event.clientX, innerWidth - menu.offsetWidth - 8)) + "px";
            menu.style.top = Math.max(8, Math.min(event.clientY, innerHeight - menu.offsetHeight - 8)) + "px";
            menu.querySelector("button").focus({ preventScroll: true });

            menu.addEventListener("keydown", (event) => {
                if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
                event.preventDefault();
                const buttons = [...menu.querySelectorAll("button")];
                const current = buttons.indexOf(document.activeElement);
                const offset = event.key === "ArrowDown" ? 1 : -1;
                buttons[(current + offset + buttons.length) % buttons.length].focus({ preventScroll: true });
            });
        },
        true
    );

    document.addEventListener(
        "pointerdown",
        (event) => {
            if (activeMenu && !activeMenu.contains(event.target)) closeMenu();
        },
        true
    );
    document.addEventListener(
        "keydown",
        (event) => {
            if (event.key === "Escape" && activeMenu) {
                event.preventDefault();
                event.stopImmediatePropagation();
                closeMenu();
            }
        },
        true
    );
    window.addEventListener("scroll", closeMenu, { capture: true, passive: true });
    window.addEventListener("resize", closeMenu);
})();