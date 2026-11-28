export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function layoutMosaic(projects, width, height) {
    const compact = width < 620;
    const gap = Math.min(compact ? 7 : 12, height / 35, width / 35);
    const bounds = { x: compact ? 12 : clamp(width * .042, 29, 56), y: compact ? 14 : 26 };
    bounds.width = width - bounds.x * 2;
    bounds.height = height - bounds.y * 2;
    const count = Math.min(Math.ceil(projects.length / 2), compact ? 3 : Math.max(1,
        Math.round(Math.sqrt(projects.length * width / height * .88))));
    const columns = Array.from({ length: count }, () => ({ total: 0, items: [] }));

    for (const project of projects) {
        const column = columns.reduce((best, item) => item.total < best.total ? item : best);
        const ratio = clamp(project.width / project.height, .71, 2.3);
        column.items.push({ project, ratio });
        column.total += 1 / ratio;
    }

    const weights = columns.map(column => 1 / column.total);
    const sum = weights.reduce((total, value) => total + value, 0);
    const base = new Map();
    let x = bounds.x;
    for (const [index, column] of columns.entries()) {
        const cardWidth = bounds.width * weights[index] / sum;
        let y = bounds.y;
        for (const { project, ratio } of column.items) {
            const cardHeight = bounds.height / (column.total * ratio);
            base.set(project.id, { x, y, width: cardWidth, height: cardHeight });
            y += cardHeight;
        }
        x += cardWidth;
    }
    return { base, bounds, gap };
}

function inset(rect, gap) {
    return {
        x: rect.x + gap / 2, y: rect.y + gap / 2,
        width: rect.width - gap, height: rect.height - gap,
    };
}

function axisLens(start, size, nextStart, nextSize, min, max) {
    const end = start + size;
    const nextEnd = nextStart + nextSize;
    return value => {
        if (value <= min + 1e-6) return min;
        if (value >= max - 1e-6) return max;
        if (value < start) return min + (value - min) * (nextStart - min) / (start - min);
        if (value > end) return max - (max - value) * (max - nextEnd) / (max - end);
        return nextStart + (value - start) * nextSize / size;
    };
}

function focusStart(start, size, expanded, min, max, context, anchor) {
    if (start - min < 1e-6) return min;
    if (max - start - size < 1e-6) return max - expanded;
    const bias = clamp(((anchor ?? (start + size / 2)) - start) / size, 0, 1);
    return clamp(start + (size - expanded) * bias,
        min + (start - min) * context,
        max - (max - start - size) * context - expanded);
}

function focusMosaic({ base, bounds, gap }, project, anchor) {
    if (!project) return new Map([...base].map(([id, rect]) => [id, inset(rect, gap)]));
    const from = base.get(project.id);
    const ratio = project.width / project.height;
    const narrowest = Math.min(...[...base.values()].map(rect => Math.min(rect.width, rect.height)));
    const context = clamp((gap + 3) / narrowest, .30, .65);
    const availableWidth = bounds.width - (bounds.width - from.width) * context;
    const availableHeight = bounds.height - (bounds.height - from.height) * context;
    const preferredHeight = Math.sqrt((from.width - gap) * (from.height - gap) * 4.6 / ratio);
    const height = gap + Math.min(preferredHeight, bounds.height * .79 - gap,
        availableHeight - gap, (availableWidth - gap) / ratio);
    const width = (height - gap) * ratio + gap;
    const endX = bounds.x + bounds.width;
    const endY = bounds.y + bounds.height;
    const x = focusStart(from.x, from.width, width, bounds.x, endX, context, anchor?.x);
    const y = focusStart(from.y, from.height, height, bounds.y, endY, context, anchor?.y);
    const mapX = axisLens(from.x, from.width, x, width, bounds.x, endX);
    const mapY = axisLens(from.y, from.height, y, height, bounds.y, endY);

    // Remap shared edges before applying the gutter, so every pixel of the mosaic has a parent tile.
    return new Map([...base].map(([id, rect]) => {
        const left = mapX(rect.x);
        const top = mapY(rect.y);
        return [id, inset({
            x: left, y: top,
            width: mapX(rect.x + rect.width) - left,
            height: mapY(rect.y + rect.height) - top,
        }, gap)];
    }));
}

export function restingFrames(projects, width, height) {
    if (!projects.length) return new Map();
    return focusMosaic(layoutMosaic(projects, width, height), null);
}

export function createWall(stage, plane, projects, reducedMotion) {
    const frames = new Map([...plane.children].map(node => [node.dataset.id, node]));
    const animations = new Map();
    let selected = null;
    let previousWidth = 0;
    let previousHeight = 0;
    let positions;
    let mosaic;
    let anchor;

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
        positions = focusMosaic(mosaic, projects.find(project => project.id === id), anchor);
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
            const effect = node.animate([{ transform: move }, { transform: 'none' }],
                { duration: id ? 690 : 470, easing: 'cubic-bezier(.25,.58,.23,1)' });
            animations.set(key, effect);
        }
    }

    const resize = new ResizeObserver(() => apply(selected, false));
    resize.observe(stage);
    apply(null, false);
    return {
        focus(id, point) { anchor = point; apply(id); },
        rect(id) { return positions?.get(id); },
        destroy() {
            resize.disconnect();
            for (const animation of animations.values()) animation.cancel();
        },
    };
}
