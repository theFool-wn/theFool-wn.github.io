(() => {
    const settings = {
        particles: {
            areaPerParticle: 10_000,        // 窄屏每个粒子对应的面积，单位为平方像素
            desktopAreaPerParticle: 9_000,  // 宽屏的面积，调低能增加背景粒子的数量
            maxCount:  150,
            radiusMin: 1.8,
            radiusMax: 4.2,
            driftMin: 15,                   // 自由漂动速度，单位为像素/秒
            driftMax: 80,
            color: "#228b22",
            centerOpacity: 0.10,
            edgeOpacity: 0.50,
            edgeBand: 0,                    // 四边较深的绿点范围
            edgeFade: 0                     // 深浅之间的过渡宽度，占视口对应边长的比例
        },
        attraction: {
            radius: 150,                    // 鼠标吸附范围，设为 0 可以关闭吸附
            viewportFraction: 0.42,         // 小窗最多取视口短边的比例
            edgeSpeed: 30,                  // 刚进入吸附范围时的速度，单位为像素/秒
            centerSpeed: 50,                // 靠近鼠标时的速度
            captureRadius: 2,               // 进入这个范围后开始缩小和淡出
            disappearMs: 300,               // 吸入后缩小和淡出的时间，单位为毫秒
            respawnGap: 50,                 // 重生时尽量离吸附范围再远一些
            respawnFadeMs: 220              // 在新位置淡入的时间，单位为毫秒
        },
        trail: {
            pointsPerBurst: 2,              // 每次移动发出几粒，移动很快时最多增加到 maxPerBurst
            maxPerBurst: 10,
            emitIntervalMs: 10,
            minTravel: 2,                   // 移动达到这个距离才继续发出粒子，单位为像素
            sampleDistance: 36,             // 只在鼠标最近走过的这一小段上取样
            maxLag: 5,                      // 顺着轨迹向后错开，单位为像素
            sideSpread: 3,                  // 刚出现时可以向两侧散开多少像素
            sideSpeed: 25,                  // 横向漂动速度上限，单位为像素/秒
            backwardSpeedMin: 6,
            backwardSpeedMax: 34,
            lifetimeMinMs: 700,
            lifetimeMaxMs: 1200,
            fadePortion: 0.64,              // 粒子寿命的最后这部分逐渐淡出
            maxCount: 100,                  // 拖尾上限，设为 0 可以关闭
            breakAfterMs: 160,              // 停顿超过这段时间后开始一段新轨迹
            radiusMin: 1.7,
            radiusMax: 4.6,
            color: "#add8e6",
            opacityMin: 0.30,
            opacityMax: 0.52
        },
        links: {
            minDistance: 45,
            maxDistance: 84,                // 宽屏连线范围，单位为像素
            viewportFraction: 0.15,
            color: "#add8e6",
            opacity: 0.30,                  // 单次绘线的透明度，实际合成深浅在下面换算
            width: 1
        },
        display: {
            compactWidth: 720,
            desktopDensityWidth: 1120,
            desktopFps: 144,
            compactFps: 60,
            compactDrift: 0.7,
            compactRadius: 0.78,
            maxPixelRatio: 1.5
        }
    };

    const canvas = document.querySelector(".particle-background");
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    const { particles: particleStyle, attraction, trail, links, display } = settings;
    const smallScreen = matchMedia(`(max-width: ${display.compactWidth}px), (pointer: coarse)`);
    const particles = [];
    const trailPoints = [];
    let pointer = null;
    let trailOrigin = null;
    let width = 0;
    let height = 0;
    let linkRange = 0;
    let attractionRange = 0;
    let captureRange = 0;
    let radiusScale = 1;
    let driftScale = 1;
    let frameInterval = 1000 / display.desktopFps;
    let needsResize = true;
    let frameId = null;
    let lastFrame = null;

    function clearPointer() {
        pointer = null;
        trailOrigin = null;
    }

    function randomBetween(min, max) {
        return min + Math.random() * (max - min);
    }

    function spawnPosition(captureOrigin) {
        const avoid = pointer || captureOrigin;
        const clearance = Math.min(attractionRange + attraction.respawnGap, Math.min(width, height) * 0.5);
        for (let attempt = 0; attempt < 12; attempt++) {
            const x = Math.random() * width;
            const y = Math.random() * height;
            if (!avoid || Math.hypot(x - avoid.x, y - avoid.y) >= clearance) 
                return { x, y };
        }

        // 窗口很小时也要在有限次数内找到一个远离鼠标的位置
        return {
            x: avoid.x < width / 2 ? width * 0.98 : width * 0.02,
            y: avoid.y < height / 2 ? height * 0.98 : height * 0.02
        };
    }

    function newParticle(bornAt = null, captureOrigin = null) {
        const { x, y } = spawnPosition(captureOrigin);
        const angle = Math.random() * 2 * Math.PI;
        const speed = randomBetween(particleStyle.driftMin, particleStyle.driftMax);
        return {
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            radius: randomBetween(particleStyle.radiusMin, particleStyle.radiusMax),
            opacity: bornAt === null ? 1 : 0,
            bornAt,
            capture: null
        };
    }

    function resizeCanvas() {
        const newWidth = canvas.clientWidth;
        const newHeight = canvas.clientHeight;
        if (!newWidth || !newHeight) return false;

        if (width && height) {
            const scaleX = newWidth / width;
            const scaleY = newHeight / height;
            for (const particle of particles) {
                particle.x *= scaleX;
                particle.y *= scaleY;
                if (particle.capture) {
                    particle.capture = null;
                    particle.opacity = 1;
                }
            }
        }

        width = newWidth;
        height = newHeight;
        const shortSide = Math.min(width, height);
        const compact = smallScreen.matches;
        clearPointer();
        trailPoints.length = 0;

        const densityWidth = Math.max(1, display.desktopDensityWidth - display.compactWidth);
        const densityBlend = Math.max(0, Math.min(1, (width - display.compactWidth) / densityWidth));
        const area = particleStyle.areaPerParticle + (particleStyle.desktopAreaPerParticle - particleStyle.areaPerParticle) * densityBlend;
        const densityCount = Math.round(width * height / Math.max(1, area));
        const targetCount = Math.max(0, Math.min(Math.floor(particleStyle.maxCount), densityCount));
        if (particles.length > targetCount) particles.length = targetCount;
        while (particles.length < targetCount) particles.push(newParticle());

        linkRange = Math.min(links.maxDistance, Math.max(links.minDistance, Math.round(shortSide * links.viewportFraction)));
        attractionRange = Math.min(attraction.radius, shortSide * attraction.viewportFraction);
        captureRange = Math.min(attraction.captureRadius, attractionRange);
        radiusScale = compact ? display.compactRadius : 1;
        driftScale = compact ? display.compactDrift : 1;
        frameInterval = 1000 / (compact ? display.compactFps : display.desktopFps);

        const pixelRatio = Math.min(window.devicePixelRatio || 1, display.maxPixelRatio);
        const pixelWidth = Math.round(width * pixelRatio);
        const pixelHeight = Math.round(height * pixelRatio);
        if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
        if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
        context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
        return true;
    }

    function pullTowardPointer(particle, seconds, now) {
        if (!pointer || attractionRange <= 0) return false;

        const dx = pointer.x - particle.x;
        const dy = pointer.y - particle.y;
        const distanceSquared = dx * dx + dy * dy;
        if (distanceSquared > attractionRange * attractionRange) return false;

        const distance = Math.sqrt(distanceSquared);
        const closeness = 1 - distance / attractionRange;
        const speed = attraction.edgeSpeed + (attraction.centerSpeed - attraction.edgeSpeed) * closeness;
        const step = Math.min(distance, speed * seconds);
        if (distance > 0) {
            particle.x += dx * step / distance;
            particle.y += dy * step / distance;
        }

        if (distance - step <= captureRange) {
            particle.capture = {
                time: now,
                x: pointer.x,
                y: pointer.y,
                offsetX: particle.x - pointer.x,
                offsetY: particle.y - pointer.y,
                opacity: particle.opacity
            };
            particle.bornAt = null;
        }
        return true;
    }

    function moveParticles(seconds, now) {
        for (let i = 0; i < particles.length; i++) {
            const particle = particles[i];
            if (particle.capture) {
                const capture = particle.capture;
                const remaining = 1 - (now - capture.time) / Math.max(1, attraction.disappearMs);
                if (remaining <= 0) {
                    particles[i] = newParticle(now, capture);
                    continue;
                }
                const offsetScale = remaining * remaining;
                particle.x = capture.x + capture.offsetX * offsetScale;
                particle.y = capture.y + capture.offsetY * offsetScale;
                particle.opacity = capture.opacity * remaining;
                continue;
            }

            if (particle.bornAt !== null) {
                particle.opacity = Math.min(1, (now - particle.bornAt) / Math.max(1, attraction.respawnFadeMs));
                if (particle.opacity === 1) particle.bornAt = null;
            }
            if (pullTowardPointer(particle, seconds, now)) continue;

            particle.x += particle.vx * driftScale * seconds;
            particle.y += particle.vy * driftScale * seconds;
            if (particle.x < 0 || particle.x > width) {
                particle.x = Math.min(width, Math.max(0, particle.x));
                particle.vx *= -1;
            }
            if (particle.y < 0 || particle.y > height) {
                particle.y = Math.min(height, Math.max(0, particle.y));
                particle.vy *= -1;
            }
        }
    }

    function recordPointer(x, y, now) {
        const previous = pointer;
        pointer = { x, y, time: now };
        if (!previous || now - previous.time > trail.breakAfterMs) {
            trailOrigin = pointer;
            return;
        }
        if (trail.maxCount <= 0 || now - trailOrigin.time < trail.emitIntervalMs) return;

        const dx = x - trailOrigin.x;
        const dy = y - trailOrigin.y;
        const distance = Math.hypot(dx, dy);
        if (distance < Math.max(0.1, trail.minTravel)) return;
        trailOrigin = pointer;

        const forwardX = dx / distance;
        const forwardY = dy / distance;
        const depth = Math.min(distance, trail.sampleDistance);
        const count = Math.min(trail.maxPerBurst, Math.floor(trail.pointsPerBurst) + Math.floor(distance / 28));
        for (let i = 0; i < count; i++) {
            const behind = randomBetween(0, depth) + randomBetween(0, trail.maxLag);
            const side = randomBetween(-trail.sideSpread, trail.sideSpread);
            const backward = randomBetween(trail.backwardSpeedMin, trail.backwardSpeedMax);
            const spread = randomBetween(-trail.sideSpeed, trail.sideSpeed);
            trailPoints.push({
                x: x - forwardX * behind - forwardY * side,
                y: y - forwardY * behind + forwardX * side,
                vx: -forwardX * backward - forwardY * spread,
                vy: -forwardY * backward + forwardX * spread,
                radius: randomBetween(trail.radiusMin, trail.radiusMax),
                opacity: randomBetween(trail.opacityMin, trail.opacityMax),
                lifetime: randomBetween(trail.lifetimeMinMs, trail.lifetimeMaxMs),
                time: now
            });
        }
        const extra = trailPoints.length - Math.floor(trail.maxCount);
        if (extra > 0) trailPoints.splice(0, extra);
    }

    function backgroundOpacity(x, y) {
        const edgeDistance = Math.min(x / width, 1 - x / width, y / height, 1 - y / height);
        const fade = Math.max(0.001, particleStyle.edgeFade);
        const edge = Math.max(0, Math.min(1, (particleStyle.edgeBand + fade - edgeDistance) / fade));
        return particleStyle.centerOpacity + (particleStyle.edgeOpacity - particleStyle.centerOpacity) * edge;
    }

    function paintDot(x, y, radius, opacity) {
        context.globalAlpha = opacity;
        context.beginPath();
        context.arc(x, y, radius, 0, Math.PI * 2);
        context.fill();
    }

    function drawLinks() {
        context.strokeStyle = links.color;
        context.lineWidth = links.width;
        const rangeSquared = linkRange * linkRange;
        for (let i = 0; i < particles.length; i++) {
            const first = particles[i];
            if (first.opacity === 0) continue;
            for (let j = i + 1; j < particles.length; j++) {
                const second = particles[j];
                if (second.opacity === 0) continue;
                const dx = first.x - second.x;
                const dy = first.y - second.y;
                const distanceSquared = dx * dx + dy * dy;
                if (distanceSquared >= rangeSquared) continue;

                const proximity = 1 - Math.sqrt(distanceSquared) / linkRange;
                const passOpacity = links.opacity * proximity;
                // 每对粒子只画一次，透明度等于原版叠画两次后的效果
                context.globalAlpha = passOpacity * (2 - passOpacity) * Math.min(first.opacity, second.opacity);
                context.beginPath();
                context.moveTo(first.x, first.y);
                context.lineTo(second.x, second.y);
                context.stroke();
            }
        }
    }

    function draw(now) {
        context.clearRect(0, 0, width, height);
        drawLinks();

        context.fillStyle = particleStyle.color;
        for (const particle of particles) {
            const shrink = particle.capture ? 0.2 + 0.8 * particle.opacity : 1;
            const opacity = backgroundOpacity(particle.x, particle.y) * particle.opacity;
            paintDot(particle.x, particle.y, particle.radius * radiusScale * shrink, opacity);
        }

        context.fillStyle = trail.color;
        let liveTrails = 0;
        for (const point of trailPoints) {
            const age = Math.max(0, now - point.time);
            if (age >= point.lifetime) continue;
            trailPoints[liveTrails++] = point;
            const remaining = 1 - age / point.lifetime;
            const seconds = age / 1000;
            const x = point.x + point.vx * seconds;
            const y = point.y + point.vy * seconds;
            const fade = Math.sqrt(Math.min(1, remaining / Math.max(0.001, trail.fadePortion)));
            paintDot(x, y, point.radius * radiusScale * (0.72 + 0.28 * fade), point.opacity * fade);
        }
        trailPoints.length = liveTrails;
        context.globalAlpha = 1;
    }

    function requestFrame() {
        if (frameId === null && !document.hidden) frameId = requestAnimationFrame(update);
    }

    function update(now) {
        frameId = null;
        if (document.hidden) return;

        if (needsResize) {
            needsResize = false;
            lastFrame = null;
            if (!resizeCanvas()) return;
        }

        const elapsed = lastFrame === null ? 0 : now - lastFrame;
        if (lastFrame === null || elapsed >= frameInterval - 0.75) {
            const step = Math.min(elapsed, Math.max(50, frameInterval)) / 1000;
            moveParticles(step, now);
            draw(now);
            lastFrame = now;
        }
        requestFrame();
    }

    function handleResize() {
        needsResize = true;
        requestFrame();
    }

    window.addEventListener("pointermove", (event) => {
        if (event.pointerType !== "mouse") return;

        const now = performance.now();
        const samples = event.getCoalescedEvents?.() ?? [];
        for (const sample of samples) recordPointer(sample.clientX, sample.clientY, now);
        recordPointer(event.clientX, event.clientY, now);
    }, {
        passive: true
    });
    document.documentElement.addEventListener("pointerleave", clearPointer);
    window.addEventListener("blur", clearPointer);
    window.addEventListener("resize", handleResize, {
        passive: true
    });
    smallScreen.addEventListener("change", handleResize);

    document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
            if (frameId !== null) cancelAnimationFrame(frameId);
            frameId = null;
            lastFrame = null;
            clearPointer();
            trailPoints.length = 0;
        } else {
            requestFrame();
        }
    });

    requestFrame();
})();