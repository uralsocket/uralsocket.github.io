export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function layoutMosaic(projects, width, height) {
    const compact = width < 620;
    const gap = compact ? 7 : 12;
    const bounds = { x: compact ? 12 : clamp(width * .042, 29, 56), y: compact ? 14 : 26 };
    bounds.width = width - bounds.x * 2;
    bounds.height = height - bounds.y * 2;
    const count = Math.min(projects.length, compact ? 3 : Math.max(1,
        Math.round(Math.sqrt(projects.length * width / height * .88))));
    const columns = Array.from({ length: count }, () => ({ total: 0, items: [] }));

    for (const project of projects) {
        const column = columns.reduce((best, item) => item.total < best.total ? item : best);
        const ratio = clamp(project.width / project.height, .71, 2.3);
        column.items.push({ project, ratio });
        column.total += 1 / ratio;
    }

    const widths = columns.map(({ items, total }, index) =>
        (bounds.height * [.96, .9, 1, .94, .98, .92][index % 6] - gap * (items.length - 1)) / total);
    const total = widths.reduce((sum, columnWidth) => sum + columnWidth, 0);
    const scale = Math.min(1, (bounds.width - gap * (count - 1)) / total);
    const base = new Map();
    let x = (width - total * scale - gap * (count - 1)) / 2;
    for (const [index, column] of columns.entries()) {
        const cardWidth = widths[index] * scale;
        const contentHeight = cardWidth * column.total + gap * (column.items.length - 1);
        const offset = Math.max(0, bounds.height - contentHeight);
        let y = bounds.y + offset * [.18, .7, .34, .82, .46][index % 5];
        for (const { project, ratio } of column.items) {
            const cardHeight = cardWidth / ratio;
            base.set(project.id, { x, y, width: cardWidth, height: cardHeight });
            y += cardHeight + gap;
        }
        x += cardWidth + gap;
    }
    return { base, bounds };
}

function axisLens(start, size, nextStart, nextSize, min, max) {
    const end = start + size;
    const nextEnd = nextStart + nextSize;
    return value => {
        if (value < start) return min + (value - min) * (nextStart - min) / (start - min);
        if (value > end) return max - (max - value) * (max - nextEnd) / (max - end);
        return nextStart + (value - start) * nextSize / size;
    };
}

function focusMosaic({ base, bounds }, project) {
    if (!project) return base;
    const from = base.get(project.id);
    const ratio = project.width / project.height;
    const context = .55;
    const availableWidth = bounds.width - (bounds.width - from.width) * context;
    const availableHeight = bounds.height - (bounds.height - from.height) * context;
    const height = Math.min(from.height * 1.67, bounds.height * .57, availableHeight, availableWidth / ratio);
    const width = height * ratio;
    const endX = bounds.x + bounds.width;
    const endY = bounds.y + bounds.height;
    const x = clamp(from.x + (from.width - width) / 2,
        bounds.x + (from.x - bounds.x) * context,
        endX - (endX - from.x - from.width) * context - width);
    const y = clamp(from.y + (from.height - height) / 2,
        bounds.y + (from.y - bounds.y) * context,
        endY - (endY - from.y - from.height) * context - height);
    const mapX = axisLens(from.x, from.width, x, width, bounds.x, endX);
    const mapY = axisLens(from.y, from.height, y, height, bounds.y, endY);

    // Monotonic axes keep each frame inside its own space while the focus expands.
    return new Map([...base].map(([id, rect]) => {
        if (id === project.id) return [id, { x, y, width, height }];
        const left = mapX(rect.x);
        const top = mapY(rect.y);
        const spanX = mapX(rect.x + rect.width) - left;
        const spanY = mapY(rect.y + rect.height) - top;
        const scale = Math.min(spanX / rect.width, spanY / rect.height, .98);
        return [id, {
            x: left + (spanX - rect.width * scale) / 2,
            y: top + (spanY - rect.height * scale) / 2,
            width: rect.width * scale,
            height: rect.height * scale,
        }];
    }));
}

export function createWall(stage, plane, projects, reducedMotion) {
    const frames = new Map([...plane.children].map(node => [node.dataset.id, node]));
    const animations = new Map();
    let selected = null;
    let previousWidth = 0;
    let previousHeight = 0;
    let positions;
    let mosaic;

    function apply(id, animate = true) {
        const width = stage.clientWidth;
        const height = stage.clientHeight;
        if (!width || !height || !projects.length) return;
        if (selected === id && width === previousWidth && height === previousHeight) return;
        const before = animate && positions && !reducedMotion.matches
            ? new Map([...frames].map(([key, node]) => [key, node.getBoundingClientRect()]))
            : null;
        if (!mosaic || width !== previousWidth || height !== previousHeight) {
            mosaic = layoutMosaic(projects, width, height);
        }
        positions = focusMosaic(mosaic, projects.find(project => project.id === id));
        previousWidth = width;
        previousHeight = height;
        selected = id;
        for (const [key, node] of frames) {
            animations.get(key)?.cancel();
            const { x, y, width: w, height: h } = positions.get(key);
            Object.assign(node.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
            node.classList.toggle('is-preview', key === id);
        }
        if (!before) return;
        const stageRect = stage.getBoundingClientRect();
        for (const [key, node] of frames) {
            const old = before.get(key);
            const next = positions.get(key);
            const move = `translate3d(${old.left - stageRect.left - next.x}px,${old.top - stageRect.top - next.y}px,0) scale(${old.width / next.width},${old.height / next.height})`;
            animations.set(key, node.animate([{ transform: move }, { transform: 'none' }],
                { duration: 460, easing: 'cubic-bezier(.24,.82,.28,1)' }));
        }
    }

    const resize = new ResizeObserver(() => apply(selected, false));
    resize.observe(stage);
    apply(null, false);
    return {
        focus: apply,
        rect(id) { return positions?.get(id); },
        rest(id) { return mosaic?.base.get(id); },
        destroy() {
            resize.disconnect();
            for (const animation of animations.values()) animation.cancel();
        },
    };
}
