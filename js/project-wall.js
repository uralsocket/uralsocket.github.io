const gap = 19;
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function arrangeProjects(projects) {
    const perRow = Math.max(1, Math.ceil(Math.sqrt(projects.length * 1.16)));
    const ordered = [...projects];
    const featured = ordered.shift();
    if (featured) {
        const featuredIndex = Math.min(ordered.length, perRow + Math.floor(perRow / 2));
        ordered.splice(featuredIndex, 0, featured);
        const next = featuredIndex + 1;
        const vertical = ordered.findIndex((project, index) =>
            index >= perRow && index < perRow * 2 && project !== featured && project.width < project.height);
        if (vertical >= 0 && next < ordered.length && featuredIndex < perRow * 2 - 1 && vertical !== next) {
            [ordered[vertical], ordered[next]] = [ordered[next], ordered[vertical]];
        }
    }

    const positions = [];
    let y = 0;
    let contentWidth = 0;
    for (let i = 0; i < ordered.length; i += perRow) {
        const row = i / perRow;
        const projectsInRow = ordered.slice(i, i + perRow);
        const rowHeight = [150, 226, 168, 156][row % 4];
        let x = 0;
        for (const [column, project] of projectsInRow.entries()) {
            const originalRatio = project.width / project.height;
            // Extreme source ratios get a usable thumbnail, then open at the measured ratio.
            const ratio = clamp(originalRatio, .44, 2.55);
            const height = Math.round(rowHeight * (project === featured ? 1 : [1, .86, .94][(row + column) % 3]));
            const width = Math.round(height * ratio);
            const top = y + Math.round((rowHeight - height) * [0, .5, 1][column % 3]);
            positions.push({ project, x, y: top, width, height, ratio: originalRatio });
            x += width + gap;
        }
        const rowWidth = x - gap;
        contentWidth = Math.max(contentWidth, rowWidth);
        y += rowHeight + gap;
        for (const position of positions.slice(-projectsInRow.length)) position.rowWidth = rowWidth;
    }

    const contentHeight = Math.max(1, y - gap);
    for (const position of positions) {
        position.x += (contentWidth - position.rowWidth) / 2;
        delete position.rowWidth;
    }
    return {
        positions,
        contentWidth,
        contentHeight,
        width: Math.max(1450, contentWidth + gap * 4),
        height: Math.max(785, contentHeight + gap * 4),
        featured: positions.find(item => item.project === featured),
    };
}

export function createCamera(view, plane, layout, clearPreview) {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const cards = layout.positions.map(position => ({
        ...position,
        node: plane.querySelector(`[data-id="${position.project.id}"]`),
        wrapX: 0, wrapY: 0,
    })).map(card => ({ ...card, button: card.node.querySelector('button') }));
    let width = view.clientWidth;
    let height = view.clientHeight;
    let frame = 0;
    let overview = false;
    let frozen = false;
    let offsetX = 0;
    let offsetY = 0;
    let originX = 0;
    let originY = 0;
    let scale = 1;
    let x;
    let y;
    let fullWidthScale;
    const defaultCenter = layout.featured
        ? { x: layout.featured.x + layout.featured.width / 2, y: layout.featured.y + layout.featured.height / 2 }
        : { x: layout.contentWidth / 2, y: layout.contentHeight / 2 };
    let lastCenter = { ...defaultCenter };
    x = defaultCenter.x;
    y = defaultCenter.y;

    function compactScale() {
        const largest = layout.featured || { width: 280, height: 200 };
        return Math.max(.62, Math.min(1.24, width / 1220),
            width / Math.max(1, layout.width - largest.width - 60),
            height / Math.max(1, layout.height - largest.height - 45));
    }

    function mapScale() {
        return Math.min((width - Math.min(78, width * .13)) / Math.max(1, layout.contentWidth),
            (height - 45) / layout.contentHeight, 1.1);
    }

    function measure() {
        if (view.clientWidth === 0 || view.clientHeight === 0) return;
        width = view.clientWidth;
        height = view.clientHeight;
        fullWidthScale = compactScale();
        scale = overview ? mapScale() : fullWidthScale;
        paint();
    }

    function paint() {
        const viewX = width / 2;
        const viewY = height / 2;
        const radiusX = viewX / scale;
        const radiusY = viewY / scale;
        for (const card of cards) {
            const wrapX = overview ? originX : Math.round((x - card.x - card.width / 2) / layout.width) * layout.width;
            const wrapY = overview ? originY : Math.round((y - card.y - card.height / 2) / layout.height) * layout.height;
            if (wrapX !== card.wrapX || wrapY !== card.wrapY) {
                card.node.style.setProperty('--wrap-x', `${wrapX}px`);
                card.node.style.setProperty('--wrap-y', `${wrapY}px`);
                card.wrapX = wrapX;
                card.wrapY = wrapY;
            }
            const left = card.x + wrapX - x;
            const top = card.y + wrapY - y;
            const visible = overview || (left < radiusX - 24 && top < radiusY - 24
                && left + card.width > 24 - radiusX && top + card.height > 24 - radiusY);
            if (card.button.tabIndex !== (visible ? 0 : -1)) card.button.tabIndex = visible ? 0 : -1;
        }
        offsetX = viewX - x * scale;
        offsetY = viewY - y * scale;
        plane.style.transform = `translate3d(${offsetX}px,${offsetY}px,0) scale(${scale})`;
    }

    function stop() {
        cancelAnimationFrame(frame);
        frame = 0;
        view.classList.remove('is-moving');
    }

    function pan(dx, dy) {
        if (overview || frozen) return;
        stop();
        x += dx / scale;
        y += dy / scale;
        // Rebase long sessions before coordinates lose subpixel precision.
        if (Math.abs(x) > layout.width * 32) x %= layout.width;
        if (Math.abs(y) > layout.height * 32) y %= layout.height;
        paint();
    }

    function glide(vx, vy) {
        if (overview || frozen || motion.matches || Math.hypot(vx, vy) < .09) return;
        view.classList.add('is-moving');
        let last = performance.now();
        function step(now) {
            const elapsed = Math.min(24, now - last);
            last = now;
            x += vx * elapsed / scale;
            y += vy * elapsed / scale;
            const resistance = Math.exp(-elapsed / 117);
            vx *= resistance;
            vy *= resistance;
            paint();
            if (Math.hypot(vx, vy) > .032) frame = requestAnimationFrame(step);
            else stop();
        }
        frame = requestAnimationFrame(step);
    }

    function animateTo(nextX, nextY, nextScale) {
        const startX = x;
        const startY = y;
        const startScale = scale;
        const startTime = performance.now();
        if (motion.matches) {
            x = nextX;
            y = nextY;
            scale = nextScale;
            paint();
            return;
        }
        view.classList.add('is-moving');
        function step(now) {
            const fraction = clamp((now - startTime) / 430, 0, 1);
            const easing = 1 - (1 - fraction) ** 4;
            x = startX + (nextX - startX) * easing;
            y = startY + (nextY - startY) * easing;
            scale = startScale + (nextScale - startScale) * easing;
            paint();
            if (fraction < 1) frame = requestAnimationFrame(step);
            else stop();
        }
        frame = requestAnimationFrame(step);
    }

    function showOverview(enabled, targetId) {
        if (frozen || !width || !height || (enabled === overview && !targetId)) return;
        stop();
        clearPreview();
        const selected = cards.find(item => item.project.id === targetId);
        if (enabled) {
            lastCenter = { x, y };
            originX = Math.round((x - layout.contentWidth / 2) / layout.width) * layout.width;
            originY = Math.round((y - layout.contentHeight / 2) / layout.height) * layout.height;
        }
        overview = enabled;
        view.classList.toggle('is-overview', overview);
        if (overview) {
            animateTo(originX + layout.contentWidth / 2, originY + layout.contentHeight / 2, mapScale());
        } else if (selected) {
            animateTo(selected.x + selected.wrapX + selected.width / 2,
                selected.y + selected.wrapY + selected.height / 2, fullWidthScale);
        } else {
            animateTo(lastCenter.x, lastCenter.y, fullWidthScale);
        }
    }

    function screenRect(card) {
        return {
            x: (card.x + card.wrapX) * scale + offsetX,
            y: (card.y + card.wrapY) * scale + offsetY,
            width: card.width * scale,
            height: card.height * scale,
        };
    }

    const resize = new ResizeObserver(() => {
        if (view.clientWidth === width && view.clientHeight === height) return;
        if (!view.clientWidth || !view.clientHeight) return;
        stop();
        if (!frozen) clearPreview();
        measure();
    });
    resize.observe(view);
    measure();

    return {
        cards, screenRect, pan, glide, showOverview, stop,
        get scale() { return scale; },
        get overview() { return overview; },
        get busy() { return frame !== 0; },
        freeze(value) {
            frozen = value;
            if (value) stop();
            else measure();
        },
        destroy() {
            stop();
            resize.disconnect();
        },
    };
}
