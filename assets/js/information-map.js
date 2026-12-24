const tileSize = 256;
const worldWest = -30;
const worldLevels = [0, 6];
const detailLevels = [3, 18];
const tileRetryDelay = 750;

function wrap(value, period = 1) {
    return ((value % period) + period) % period;
}

function clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(maximum, value));
}

function worldPoint({ latitude, longitude }) {
    return { x: wrap((longitude - worldWest) / 360), y: (90 - latitude) / 180 };
}

function mercator({ latitude, longitude }) {
    const radians = (clamp(latitude, -85.05112878, 85.05112878) * Math.PI) / 180;
    return {
        x: wrap((longitude + 180) / 360),
        y: 0.5 - Math.asinh(Math.tan(radians)) / (2 * Math.PI),
        metresAcross: 40075016.69 * Math.cos(radians)
    };
}

function landPath(polygons) {
    const path = new Path2D();
    for (const polygon of polygons) {
        for (const ring of polygon) {
            ring.forEach(([longitude, latitude], index) => {
                path[index === 0 ? "moveTo" : "lineTo"]((longitude + 180) / 360, (90 - latitude) / 180);
            });
            path.closePath();
        }
    }
    return path;
}

function requestTile(url, left, top, signal) {
    if (signal.aborted) return Promise.resolve(null);
    const tile = new Image(tileSize, tileSize);
    tile.alt = "";
    tile.draggable = false;
    tile.referrerPolicy = "strict-origin-when-cross-origin";
    tile.style.left = left + "px";
    tile.style.top = top + "px";
    return new Promise((resolve) => {
        function settle(result) {
            signal.removeEventListener("abort", cancel);
            tile.onload = tile.onerror = null;
            if (result !== tile) tile.removeAttribute("src");
            resolve(result);
        }
        const cancel = () => settle(null);
        signal.addEventListener("abort", cancel, { once: true });
        tile.onload = () => settle(tile);
        tile.onerror = () => settle(null);
        tile.src = url;
    });
}

async function tileAt(level, col, row, left, top, signal) {
    const url = `https://tile.openstreetmap.org/${level}/${col}/${row}.png`;
    const tile = await requestTile(url, left, top, signal);
    if (tile || signal.aborted) return tile;
    await new Promise(resolve => setTimeout(resolve, tileRetryDelay));
    return requestTile(url, left, top, signal);
}

export function mountMap(figure, modeButton, landUrl, labels) {
    const viewport = figure.querySelector(".info-map__viewport");
    const canvas = figure.querySelector("[data-info-map-world]");
    const context = canvas.getContext("2d");
    const tiles = figure.querySelector("[data-info-map-tiles]");
    const marker = figure.querySelector("[data-info-map-marker]");
    const accuracy = figure.querySelector("[data-info-map-accuracy]");
    const attribution = figure.querySelector("[data-info-map-attribution]");
    const zoomControls = figure.querySelector("[data-info-map-zoom]");
    const zoomIn = figure.querySelector("[data-info-map-zoom-in]");
    const zoomOut = figure.querySelector("[data-info-map-zoom-out]");
    const reset = figure.querySelector("[data-info-map-reset]");
    const status = figure.querySelector("[data-info-map-status]");
    const world = { x: 0.5, y: 0.5, level: 0 };
    let detail;
    let renderedDetail;
    let point;
    let land;
    let drag;
    let renderFrame;
    let wheelStep = -Infinity;
    let tileTimer;
    let tileRequest;

    function plane(view, bounds) {
        if (view === world) {
            const scale = 2 ** (view.level / 2);
            return { width: bounds.width * scale, height: bounds.height * scale };
        }
        const length = tileSize * 2 ** view.level;
        return { width: length, height: length };
    }

    function confine(view, bounds) {
        const height = plane(view, bounds).height;
        const margin = Math.min(0.5, bounds.height / (2 * height));
        view.x = wrap(view.x);
        view.y = clamp(view.y, margin, 1 - margin);
    }

    function placeMarker(target, view, bounds, radius, scale = 1) {
        const size = plane(view, bounds);
        const x = target && bounds.width / 2 + (wrap(target.x - view.x + 0.5) - 0.5) * size.width * scale;
        const y = target && bounds.height / 2 + (target.y - view.y) * size.height * scale;
        marker.hidden = !target || x < 0 || y < 0 || x > bounds.width || y > bounds.height;
        accuracy.hidden = marker.hidden || !radius;
        if (marker.hidden) return;
        marker.style.left = x + "px";
        marker.style.top = y + "px";
        if (radius) {
            accuracy.style.left = marker.style.left;
            accuracy.style.top = marker.style.top;
            accuracy.style.width = accuracy.style.height = radius * 2 + "px";
        }
    }

    function drawWorld(bounds) {
        const { width, height } = bounds;
        const size = plane(world, bounds);
        const left = width / 2 - (world.x + (worldWest + 180) / 360) * size.width;
        const top = height / 2 - world.y * size.height;
        if (context) {
            const ratio = Math.min(window.devicePixelRatio || 1, 2);
            const pixelsWide = Math.round(width * ratio);
            const pixelsHigh = Math.round(height * ratio);
            if (canvas.width !== pixelsWide) canvas.width = pixelsWide;
            if (canvas.height !== pixelsHigh) canvas.height = pixelsHigh;
            context.setTransform(ratio, 0, 0, ratio, 0, 0);
            context.fillStyle = "#eaf5fa";
            context.fillRect(0, 0, width, height);
            context.strokeStyle = "#d5e7ee";
            context.lineWidth = 1;
            context.beginPath();
            const spacing = size.width / 12;
            for (let x = wrap(left, spacing); x < width; x += spacing) {
                context.moveTo(x, 0);
                context.lineTo(x, height);
            }
            for (let i = 1; i < 6; i++) {
                const y = top + (i * size.height) / 6;
                context.moveTo(0, y);
                context.lineTo(width, y);
            }
            context.stroke();
            if (land) {
                context.fillStyle = "#ccdfe5";
                for (let x = left + Math.floor(-left / size.width) * size.width; x < width; x += size.width) {
                    context.save();
                    context.translate(x, top);
                    context.scale(size.width, size.height);
                    context.fill(land, "evenodd");
                    context.restore();
                }
            }
        }
        placeMarker(point && worldPoint(point), world, bounds);
    }

    function drawDetail(bounds) {
        const size = plane(detail, bounds);
        let view = detail;
        let viewScale = 1;
        let scale = 2 ** (detail.level - renderedDetail.level);
        let x =
            bounds.width / 2 -
            (renderedDetail.width * scale) / 2 +
            (wrap(renderedDetail.x - detail.x + 0.5) - 0.5) * size.width;
        let y = bounds.height / 2 - (renderedDetail.height * scale) / 2 + (renderedDetail.y - detail.y) * size.height;
        const { coverage } = renderedDetail;
        if (
            x + coverage.left * scale > 0.5 ||
            y + coverage.top * scale > 0.5 ||
            x + coverage.right * scale < bounds.width - 0.5 ||
            y + coverage.bottom * scale < bounds.height - 0.5
        ) {
            // Keep the last complete view while the new view would expose missing tiles.
            view = renderedDetail;
            viewScale = Math.max(bounds.width / view.width, bounds.height / view.height);
            scale = viewScale;
            x = (bounds.width - view.width * scale) / 2;
            y = (bounds.height - view.height * scale) / 2;
        }
        tiles.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
        const target = mercator(point);
        const width = plane(view, bounds).width * viewScale;
        const radius =
            point.accuracy &&
            Math.min((point.accuracy * width) / target.metresAcross, 2 * Math.max(bounds.width, bounds.height));
        placeMarker(target, view, bounds, radius, viewScale);
    }

    function draw() {
        const bounds = viewport.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return;
        if (detail && renderedDetail) drawDetail(bounds);
        else drawWorld(bounds);
    }

    function redraw() {
        if (renderFrame != null) return;
        renderFrame = requestAnimationFrame(() => {
            renderFrame = undefined;
            draw();
        });
    }

    function activeView() {
        return detail ? (renderedDetail ? detail : null) : world;
    }

    function updateControls() {
        const view = activeView();
        const [min, max] = detail ? detailLevels : worldLevels;
        zoomOut.disabled = !view || view.level <= min;
        zoomIn.disabled = !view || view.level >= max;
        reset.disabled = !view;
    }

    function clearTiles() {
        renderedDetail = undefined;
        tiles.replaceChildren();
        tiles.style.transform = "";
        canvas.hidden = false;
        tiles.hidden = attribution.hidden = accuracy.hidden = true;
    }

    function stopTileRequests() {
        clearTimeout(tileTimer);
        tileRequest?.abort();
        tileRequest = undefined;
    }

    function showWorld(message = "") {
        detail = undefined;
        stopTileRequests();
        clearTiles();
        modeButton.textContent = labels.map_detail;
        status.textContent = message;
        updateControls();
        redraw();
    }

    async function loadDetail() {
        const { width, height } = viewport.getBoundingClientRect();
        if (!detail || !width || !height) return;
        stopTileRequests();
        const controller = new AbortController();
        tileRequest = controller;
        const requested = { ...detail, width, height };
        const { width: size } = plane(detail, requested);
        const count = 2 ** requested.level;
        const left = requested.x * size - width / 2;
        const top = requested.y * size - height / 2;
        const firstRow = Math.max(0, Math.floor(top / tileSize));
        const lastRow = Math.min(count, Math.ceil((top + height) / tileSize));
        const firstCol = Math.floor(left / tileSize);
        const lastCol = Math.ceil((left + width) / tileSize);
        requested.coverage = {
            left: firstCol * tileSize - left,
            top: firstRow * tileSize - top,
            right: lastCol * tileSize - left,
            bottom: lastRow * tileSize - top
        };
        const requests = [];
        status.textContent = labels.map_loading;
        for (let row = firstRow; row < lastRow; row++) {
            for (let col = firstCol; col < lastCol; col++) {
                requests.push(
                    tileAt(requested.level, wrap(col, count), row, col * tileSize - left, row * tileSize - top, controller.signal)
                );
            }
        }
        const images = await Promise.all(requests);
        if (controller.signal.aborted) return;
        tileRequest = undefined;
        if (!images.length || images.some((image) => !image)) {
            if (renderedDetail) {
                const { x, y, level } = renderedDetail;
                detail = { x, y, level };
                status.textContent = labels.map_update_unavailable;
                updateControls();
                redraw();
            } else {
                showWorld(labels.map_unavailable);
            }
            return;
        }
        renderedDetail = requested;
        tiles.replaceChildren(...images);
        canvas.hidden = true;
        tiles.hidden = attribution.hidden = false;
        status.textContent = "";
        updateControls();
        draw();
    }

    function showDetail() {
        const bounds = viewport.getBoundingClientRect();
        const position = mercator(point);
        const level = point.accuracy
            ? Math.floor(
                  Math.log2(
                      (Math.min(bounds.width, bounds.height) * 0.32 * position.metresAcross) /
                          (tileSize * point.accuracy)
                  )
              )
            : 10;
        detail = { x: position.x, y: position.y, level: clamp(level, ...detailLevels) };
        confine(detail, bounds);
        stopTileRequests();
        clearTiles();
        modeButton.textContent = labels.map_world;
        updateControls();
        redraw();
        loadDetail();
    }

    function viewChanged(view, bounds) {
        confine(view, bounds);
        updateControls();
        redraw();
        if (view === detail) {
            stopTileRequests();
            tileTimer = setTimeout(loadDetail, 160);
        }
    }

    function zoomBy(step, pointer) {
        const view = activeView();
        if (!view) return;
        const level = clamp(view.level + step, ...(view === world ? worldLevels : detailLevels));
        if (level === view.level) return;
        const bounds = viewport.getBoundingClientRect();
        const previous = plane(view, bounds);
        view.level = level;
        if (pointer) {
            const next = plane(view, bounds);
            const offsetX = pointer.clientX - bounds.left - bounds.width / 2;
            const offsetY = pointer.clientY - bounds.top - bounds.height / 2;
            view.x += offsetX * (1 / previous.width - 1 / next.width);
            view.y += offsetY * (1 / previous.height - 1 / next.height);
        }
        viewChanged(view, bounds);
    }

    zoomControls.hidden = false;
    modeButton.addEventListener("click", () => (detail ? showWorld() : showDetail()));
    zoomIn.addEventListener("click", () => zoomBy(1));
    zoomOut.addEventListener("click", () => zoomBy(-1));
    reset.addEventListener("click", () => {
        if (detail) showDetail();
        else {
            Object.assign(world, { x: 0.5, y: 0.5, level: 0 });
            updateControls();
            redraw();
        }
    });
    viewport.addEventListener(
        "wheel",
        (event) => {
            if (event.ctrlKey || event.metaKey || !event.deltaY || event.target.closest("button, a")) return;
            const view = activeView();
            const step = event.deltaY < 0 ? 1 : -1;
            const [min, max] = detail ? detailLevels : worldLevels;
            if (!view || clamp(view.level + step, min, max) === view.level) return;
            event.preventDefault();
            if (event.timeStamp - wheelStep < 95) return;
            wheelStep = event.timeStamp;
            zoomBy(step, event);
        },
        { passive: false }
    );
    viewport.addEventListener("pointerdown", (event) => {
        if (drag || !event.isPrimary || event.button !== 0 || event.target.closest("button, a")) return;
        const view = activeView();
        if (!view) return;
        event.preventDefault();
        drag = { view, id: event.pointerId, x: event.clientX, y: event.clientY };
        viewport.setPointerCapture(event.pointerId);
        viewport.classList.add("info-map__viewport--dragging");
    });
    viewport.addEventListener("pointermove", (event) => {
        if (!drag || drag.view !== activeView() || drag.id !== event.pointerId) return;
        const bounds = viewport.getBoundingClientRect();
        const size = plane(drag.view, bounds);
        drag.view.x -= (event.clientX - drag.x) / size.width;
        drag.view.y -= (event.clientY - drag.y) / size.height;
        drag.x = event.clientX;
        drag.y = event.clientY;
        viewChanged(drag.view, bounds);
    });
    function endDrag(event) {
        if (drag?.id !== event.pointerId) return;
        drag = undefined;
        viewport.classList.remove("info-map__viewport--dragging");
    }

    viewport.addEventListener("pointerup", endDrag);
    viewport.addEventListener("pointercancel", endDrag);
    viewport.addEventListener("lostpointercapture", endDrag);

    function resize() {
        const bounds = viewport.getBoundingClientRect();
        if (detail) viewChanged(detail, bounds);
        else redraw();
    }
    if ("ResizeObserver" in window) new ResizeObserver(resize).observe(viewport);
    else window.addEventListener("resize", resize);
    fetch(landUrl)
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => {
            if (data) land = landPath(data.polygons);
            redraw();
        })
        .catch(() => {});
    updateControls();
    redraw();

    return (nextPoint) => {
        if (point === nextPoint) return;
        point = nextPoint;
        modeButton.disabled = !point;
        if (point && world.level > 0) {
            Object.assign(world, worldPoint(point));
            confine(world, viewport.getBoundingClientRect());
        }
        if (detail && point) showDetail();
        else showWorld();
    };
}