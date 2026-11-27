export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function arrangeFrames(projects, width, height, focusedId) {
    const compact = width < 620;
    const columns = Math.min(projects.length, compact ? 3 : Math.ceil(Math.sqrt(projects.length * 1.2)));
    const gap = compact ? 7 : 12;
    const side = compact ? 12 : clamp(width * .04, 28, 58);
    const edge = compact ? 12 : 24;
    const availableWidth = width - 2 * side;
    const rows = [];
    for (let index = 0; index < projects.length; index += columns) {
        const frames = projects.slice(index, index + columns);
        const ratios = frames.map(project => clamp(project.width / project.height, .74, 2.25));
        const available = availableWidth - gap * (frames.length - 1);
        const ideal = available / ratios.reduce((sum, ratio) => sum + ratio, 0);
        rows.push({ frames, ratios, available, ideal: Math.min(ideal, compact ? 115 : 215) });
    }

    const space = height - 2 * edge - gap * (rows.length - 1);
    const average = space / rows.reduce((sum, row) => sum + row.ideal, 0);
    const focusRow = rows.findIndex(row => row.frames.some(project => project.id === focusedId));
    const baseline = rows.map(row => row.ideal * average);
    const focusHeight = baseline[focusRow] ?? 0;
    const extra = focusRow < 0 ? 0 : Math.min(focusHeight * .85, (space - focusHeight) * .27);
    const reduction = focusRow < 0 || space === focusHeight ? 1 : 1 - extra / (space - focusHeight);

    const output = new Map();
    let rowTop = edge;
    for (const [index, row] of rows.entries()) {
        const isFocusRow = index === focusRow;
        const rowHeight = isFocusRow ? baseline[index] + extra : baseline[index] * reduction;
        const focusIndex = row.frames.findIndex(project => project.id === focusedId);
        const heights = row.frames.map((_, column) => {
            if (!isFocusRow || column === focusIndex) return rowHeight;
            const distance = Math.abs(column - focusIndex);
            return baseline[index] * (distance === 1 ? .7 : .83);
        });
        const widths = row.ratios.map((ratio, column) => {
            const project = row.frames[column];
            return heights[column] * (column === focusIndex ? project.width / project.height : ratio);
        });
        const rawWidth = widths.reduce((sum, value) => sum + value, 0);
        const factor = Math.min(1, row.available / rawWidth);
        const totalWidth = rawWidth * factor + gap * (row.frames.length - 1);
        let x = (width - totalWidth) / 2;
        if (isFocusRow) {
            const neutralWidths = row.ratios.map(ratio => ratio * baseline[index]);
            const neutralWidth = neutralWidths.reduce((sum, value) => sum + value, 0);
            const neutralFactor = Math.min(1, row.available / neutralWidth);
            const neutralLeft = (width - neutralWidth * neutralFactor - gap * (row.frames.length - 1)) / 2;
            const leftOfFocus = list => list.slice(0, focusIndex).reduce((sum, value) => sum + value, 0) + list[focusIndex] / 2;
            x = clamp(neutralLeft + leftOfFocus(neutralWidths) * neutralFactor - leftOfFocus(widths) * factor,
                side, Math.max(side, width - side - totalWidth));
        }
        for (const [column, project] of row.frames.entries()) {
            const targetHeight = heights[column] * factor;
            const targetWidth = widths[column] * factor;
            output.set(project.id, {
                x, y: rowTop + (rowHeight - targetHeight) / 2,
                width: targetWidth, height: targetHeight,
            });
            x += targetWidth + gap;
        }
        rowTop += rowHeight + gap;
    }
    return output;
}

export function createWall(stage, plane, projects, reducedMotion) {
    const frames = new Map([...plane.children].map(node => [node.dataset.id, node]));
    const animations = new Map();
    let selected = null;
    let previousWidth = 0;
    let previousHeight = 0;
    let positions;

    function apply(id, animate = true) {
        const width = stage.clientWidth;
        const height = stage.clientHeight;
        if (!width || !height || !projects.length) return;
        if (selected === id && width === previousWidth && height === previousHeight) return;
        const before = animate && positions && !reducedMotion.matches
            ? new Map([...frames].map(([key, node]) => [key, node.getBoundingClientRect()]))
            : null;
        positions = arrangeFrames(projects, width, height, id);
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
                { duration: 360, easing: 'cubic-bezier(.17,.75,.24,1)' }));
        }
    }

    const resize = new ResizeObserver(() => apply(selected, false));
    resize.observe(stage);
    apply(null, false);
    return {
        focus: apply,
        rect(id) { return positions?.get(id); },
        destroy() {
            resize.disconnect();
            for (const animation of animations.values()) animation.cancel();
        },
    };
}
