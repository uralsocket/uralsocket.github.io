export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function layoutMosaic(projects, width, height, style) {
    const compact = width < 620;
    const gap = Math.min(compact ? 7 : 12, height / 35, width / 35);
    const bounds = { x: compact ? 12 : clamp(width * .042, 29, 56), y: compact ? 14 : 26 };
    bounds.width = width - bounds.x * 2;
    bounds.height = height - bounds.y * 2;
    const baseline = Math.min(Math.ceil(projects.length / 2), compact ? 3 : Math.max(1,
        Math.round(Math.sqrt(projects.length * width / height * .88))));
    const count = style === 'wide' ? Math.max(1, baseline - 1)
        : style === 'tall' ? Math.min(projects.length, baseline + 1) : baseline;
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
    return { base, gap };
}

function inset(rect, spacing) {
    const gap = Math.min(spacing, rect.width * .4, rect.height * .4);
    return {
        x: rect.x + gap / 2, y: rect.y + gap / 2,
        width: rect.width - gap, height: rect.height - gap,
    };
}

export function restingFrames(projects, width, height, style = 'mosaic') {
    if (!projects.length) return new Map();
    const { base, gap } = layoutMosaic(projects, width, height, style);
    return new Map([...base].map(([id, bounds]) => [id, inset(bounds, gap)]));
}

export function previewFrame(tile, field, ratio, anchor) {
    // Keep the frame inside the opaque area of the gallery's feathered edge.
    const edgeX = field.width * .06;
    const edgeY = field.height * .09;
    const coverWidth = Math.max(tile.width, tile.height * ratio) * 1.15;
    const areaWidth = Math.sqrt(tile.width * tile.height * ratio) * 1.38;
    const width = Math.min(coverWidth, areaWidth, field.width - 2 * edgeX, (field.height - 2 * edgeY) * ratio);
    const height = width / ratio;
    const x = clamp(tile.x + (tile.width - width) * anchor.x, edgeX, field.width - edgeX - width);
    const y = clamp(tile.y + (tile.height - height) * anchor.y, edgeY, field.height - edgeY - height);
    return { x, y, width, height };
}

export function createWall(stage, plane, projects, onLayout, style) {
    const cards = [...plane.children];
    let positions;

    function layout() {
        if (!stage.clientWidth || !stage.clientHeight) return;
        positions = restingFrames(projects, stage.clientWidth, stage.clientHeight, style);
        for (const node of cards) {
            const { x, y, width, height } = positions.get(node.dataset.id);
            Object.assign(node.style, {
                left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px`,
            });
        }
        onLayout?.();
    }

    const resize = new ResizeObserver(layout);
    resize.observe(stage);
    layout();
    return {
        rect(id) { return positions?.get(id); },
        destroy() { resize.disconnect(); },
    };
}
