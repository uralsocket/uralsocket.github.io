const gallery = document.querySelector('.project-gallery');
const gridWindow = gallery.querySelector('.project-window');
const plane = gallery.querySelector('.project-plane');
const player = gallery.querySelector('.project-player');
const video = player.querySelector('video');
const pauseButton = player.querySelector('.project-pause');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const formats = {
    landscape: 16 / 9,
    portrait: 9 / 16,
    square: 1,
};
const projectFormats = [
    'landscape', 'portrait', 'landscape', 'square', 'landscape',
    'portrait', 'square', 'landscape', 'portrait', 'landscape',
    'square', 'landscape', 'portrait', 'landscape', 'square',
    'portrait', 'landscape', 'square', 'landscape', 'portrait',
];
const hues = [210, 277, 160, 25, 332, 182, 232, 43, 311, 142,
    195, 357, 255, 76, 14, 292, 171, 216, 115, 325];
const projects = projectFormats.map((format, index) => ({
    number: String(index + 1).padStart(2, '0'),
    format,
    hue: hues[index],
    time: 0,
}));

for (let index = projects.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [projects[index], projects[other]] = [projects[other], projects[index]];
}

const visible = new Map();
const spare = [];
const tileLookup = new WeakMap();
const gap = 12;
let layout;
let x = 30;
let y = 22;
let targetX = x;
let targetY = y;
let startCol;
let startRow;
let originCol = 0;
let originRow = 0;
let frame = 0;
let preview = null;
let centered = null;
let drag = null;
let dragFrame = 0;
let playing = null;
let playerAnimation;
let keyboard = false;

function projectAt(col, row) {
    // Adjacent coordinates use disjoint sets. Revisiting a tile gives the same project.
    const group = (col & 1) + (row & 1) * 2;
    let hash = Math.imul(col, 0x9e3779b1) ^ Math.imul(row, 0x85ebca77);
    hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
    return projects[group * 5 + ((hash ^ (hash >>> 16)) >>> 0) % 5];
}

function titleFor(project) {
    return `${document.documentElement.lang === 'ru' ? 'Проект' : 'Project'} ${project.number}`;
}

function labelTile(tile) {
    const title = titleFor(tile.project);
    const play = document.documentElement.lang === 'ru' ? 'Смотреть' : 'Play';
    tile.title.textContent = title;
    tile.button.setAttribute('aria-label', `${play} — ${title}`);
}

function makeTile() {
    const element = document.createElement('div');
    element.className = 'project-slot';
    element.innerHTML = `
        <button type="button" class="project-tile" tabindex="-1">
            <span class="project-title"></span>
            <span class="project-icon" aria-hidden="true"></span>
        </button>`;
    const button = element.firstElementChild;
    const tile = { element, button, title: button.firstElementChild };
    tileLookup.set(button, tile);
    return tile;
}

function positionTile(tile) {
    tile.element.style.left = `${(tile.col - originCol) * layout.cellW}px`;
    tile.element.style.top = `${(tile.row - originRow) * layout.cellH}px`;
}

function updateTiles(firstCol, firstRow) {
    const endCol = firstCol + layout.cols;
    const endRow = firstRow + layout.rows;
    for (const [key, tile] of visible) {
        if (tile.col >= firstCol && tile.col < endCol && tile.row >= firstRow && tile.row < endRow) continue;
        visible.delete(key);
        spare.push(tile);
    }

    const nextOriginCol = Math.floor(firstCol / 24) * 24;
    const nextOriginRow = Math.floor(firstRow / 24) * 24;
    if (originCol !== nextOriginCol || originRow !== nextOriginRow) {
        originCol = nextOriginCol;
        originRow = nextOriginRow;
        for (const tile of visible.values()) positionTile(tile);
    }

    const batch = document.createDocumentFragment();
    for (let row = firstRow; row < endRow; row++) {
        for (let col = firstCol; col < endCol; col++) {
            const key = `${col},${row}`;
            if (visible.has(key)) continue;
            const tile = spare.pop() || makeTile();
            tile.col = col;
            tile.row = row;
            tile.project = projectAt(col, row);
            tile.element.className = 'project-slot';
            tile.element.style.cssText = '';
            tile.element.style.setProperty('--hue', tile.project.hue);
            positionTile(tile);
            labelTile(tile);
            if (!tile.element.isConnected) batch.append(tile.element);
            visible.set(key, tile);
        }
    }
    plane.append(batch);
    for (const tile of spare) tile.element.remove();
}

function centerTile() {
    const col = Math.floor((x + layout.width / 2 + gap / 2) / layout.cellW);
    const row = Math.floor((y + layout.height / 2 + gap / 2) / layout.cellH);
    return visible.get(`${col},${row}`);
}

function highlightCenter() {
    const tile = keyboard ? centerTile() : null;
    if (centered === tile) return;
    centered?.element.classList.remove('is-centered');
    centered = tile;
    centered?.element.classList.add('is-centered');
}

function render() {
    const col = Math.floor(x / layout.cellW) - 1;
    const row = Math.floor(y / layout.cellH) - 1;
    if (col !== startCol || row !== startRow) {
        centered?.element.classList.remove('is-centered');
        updateTiles(col, row);
        startCol = col;
        startRow = row;
        centered = null;
    }
    plane.style.transform = `translate3d(${originCol * layout.cellW - x}px, ${originRow * layout.cellH - y}px, 0)`;
    highlightCenter();
}

function measure(width, height) {
    if (!width || !height) return;
    setPreview(null);
    centered?.element.classList.remove('is-centered');
    centered = null;
    const columns = Math.max(2, Math.round(width / 260));
    const tileW = Math.floor((width - gap * (columns - 1)) / columns);
    const tileH = Math.round(Math.max(115, Math.min(178, tileW * .63)));
    const cellW = tileW + gap;
    const cellH = tileH + gap;
    if (layout) {
        x *= cellW / layout.cellW;
        y *= cellH / layout.cellH;
        for (const tile of visible.values()) spare.push(tile);
        visible.clear();
    }
    targetX = x;
    targetY = y;
    layout = {
        width, height, tileW, tileH, cellW, cellH,
        cols: Math.ceil(width / cellW) + 3,
        rows: Math.ceil(height / cellH) + 3,
    };
    plane.style.setProperty('--tile-width', `${tileW}px`);
    plane.style.setProperty('--tile-height', `${tileH}px`);
    startCol = undefined;
    render();
}
const gallerySize = new ResizeObserver(([entry]) => measure(entry.contentRect.width, entry.contentRect.height));
gallerySize.observe(gridWindow);

function setPreview(tile) {
    if (preview === tile) return;
    if (preview) {
        preview.element.classList.remove('is-previewing');
        preview.element.classList.add('is-collapsing');
    }
    preview = tile;
    if (!tile) {
        for (const item of visible.values()) {
            for (const prop of ['--shift-x', '--shift-y', '--preview-width', '--preview-height']) {
                item.element.style.removeProperty(prop);
            }
        }
        return;
    }

    const ratio = formats[tile.project.format];
    const height = Math.min(layout.height - 20, (layout.width - 20) / ratio,
        ratio < 1 ? layout.tileH * 2.9 : layout.tileH * 1.65);
    const width = height * ratio;
    const left = tile.col * layout.cellW - x;
    const top = tile.row * layout.cellH - y;
    const localLeft = Math.max(8, Math.min(layout.width - width - 8, left + (layout.tileW - width) / 2));
    const localTop = Math.max(8, Math.min(layout.height - height - 8, top + (layout.tileH - height) / 2));
    const dx = localLeft - left;
    const dy = localTop - top;

    for (const item of visible.values()) {
        if (item === tile) {
            item.element.style.setProperty('--preview-width', `${width}px`);
            item.element.style.setProperty('--preview-height', `${height}px`);
            item.element.style.setProperty('--shift-x', `${dx}px`);
            item.element.style.setProperty('--shift-y', `${dy}px`);
            item.element.classList.remove('is-collapsing');
            item.element.classList.add('is-previewing');
        } else {
            item.element.style.removeProperty('--preview-width');
            item.element.style.removeProperty('--preview-height');
            const gx = item.row === tile.row
                ? (item.col < tile.col ? Math.min(dx, 0) : Math.max(dx + width - layout.tileW, 0))
                : 0;
            const gy = item.row === tile.row ? 0 : item.row < tile.row ? Math.min(dy, 0) : Math.max(dy + height - layout.tileH, 0);
            item.element.style.setProperty('--shift-x', `${gx}px`);
            item.element.style.setProperty('--shift-y', `${gy}px`);
        }
    }
}

function stopPan() {
    cancelAnimationFrame(frame);
    frame = 0;
    targetX = x;
    targetY = y;
    gridWindow.classList.remove('is-moving');
}

function panBy(dx, dy) {
    if (!layout) return;
    gridWindow.classList.add('is-moving');
    setPreview(null);
    targetX += dx;
    targetY += dy;
    if (reducedMotion.matches) {
        x = targetX;
        y = targetY;
        render();
        stopPan();
    } else if (!frame) {
        lastFrame = performance.now();
        frame = requestAnimationFrame(animatePan);
    }
}

let lastFrame = 0;
function animatePan(now) {
    const progress = 1 - Math.exp(-Math.min(40, now - lastFrame) / 56);
    lastFrame = now;
    x += (targetX - x) * progress;
    y += (targetY - y) * progress;
    if (Math.hypot(targetX - x, targetY - y) < .35) {
        x = targetX;
        y = targetY;
        stopPan();
    } else {
        frame = requestAnimationFrame(animatePan);
    }
    render();
}

gridWindow.addEventListener('wheel', event => {
    if (event.ctrlKey || playing || !layout) return;
    event.preventDefault();
    keyboard = false;
    const factor = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? layout.height : 1;
    const dx = event.deltaX || (event.shiftKey ? event.deltaY : 0);
    panBy(dx * factor, (event.shiftKey && !event.deltaX ? 0 : event.deltaY) * factor);
}, { passive: false });

gridWindow.addEventListener('pointerdown', event => {
    if (event.button !== 0 || playing || !layout) return;
    keyboard = false;
    highlightCenter();
    stopPan();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
});
gridWindow.addEventListener('pointermove', event => {
    if (playing || !layout) return;
    if (drag?.id === event.pointerId) {
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) < 5) return;
        if (!drag.moved) {
            drag.moved = true;
            gridWindow.setPointerCapture(event.pointerId);
            gridWindow.classList.add('is-dragging', 'is-moving');
            setPreview(null);
        }
        x -= dx;
        y -= dy;
        targetX = x;
        targetY = y;
        drag.x = event.clientX;
        drag.y = event.clientY;
        if (!dragFrame) dragFrame = requestAnimationFrame(() => {
            dragFrame = 0;
            render();
        });
        return;
    }
    if (frame || event.pointerType !== 'mouse') return;
    keyboard = false;
    highlightCenter();
    setPreview(tileLookup.get(event.target.closest('.project-tile')) ?? null);
});
function endDrag(event) {
    if (drag?.id !== event.pointerId) return;
    drag = null;
    gridWindow.classList.remove('is-dragging', 'is-moving');
}
gridWindow.addEventListener('pointerup', endDrag);
gridWindow.addEventListener('pointercancel', endDrag);
gridWindow.addEventListener('lostpointercapture', endDrag);
gridWindow.addEventListener('pointerleave', event => {
    if (drag?.id === event.pointerId && !drag.moved) endDrag(event);
    if (!playing && !drag) setPreview(null);
});
gridWindow.addEventListener('click', event => {
    const tile = tileLookup.get(event.target.closest('.project-tile'));
    if (tile && !playing) openProject(tile);
});

gallery.addEventListener('focus', () => {
    if (!layout || !gallery.matches(':focus-visible')) return;
    keyboard = true;
    highlightCenter();
});
gallery.addEventListener('blur', () => {
    keyboard = false;
    centered?.element.classList.remove('is-centered');
    centered = null;
});
gallery.addEventListener('keydown', event => {
    if (playing) {
        if (event.key === 'Escape') closeProject();
        return;
    }
    if (!layout || event.target !== gallery) return;
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (direction) {
        event.preventDefault();
        keyboard = true;
        panBy(direction[0] * layout.cellW, direction[1] * layout.cellH);
    } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        const tile = centerTile();
        if (tile) openProject(tile);
    }
});

function playerTransform(tile) {
    const from = tile.button.getBoundingClientRect();
    const to = player.getBoundingClientRect();
    return `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`;
}

function setPauseLabel() {
    const pause = document.documentElement.lang === 'ru' ? 'Пауза' : 'Pause';
    pauseButton.setAttribute('aria-label', playing ? `${pause} — ${titleFor(playing.project)}` : pause);
}

function openProject(tile) {
    stopPan();
    playing = { project: tile.project, tile };
    const asset = `assets/project-${tile.project.format}.mp4`;
    if (video.getAttribute('src') !== asset) video.src = asset;
    video.currentTime = tile.project.time;
    video.style.filter = `hue-rotate(${tile.project.hue - 210}deg)`;
    player.hidden = false;
    gridWindow.inert = true;
    setPauseLabel();
    if (!reducedMotion.matches) {
        playerAnimation = player.animate([
            { transform: playerTransform(tile), opacity: .45, borderRadius: '13px' },
            { transform: 'none', opacity: 1, borderRadius: '0px' },
        ], { duration: 330, easing: 'cubic-bezier(.18, .78, .24, 1)' });
    }
    pauseButton.focus({ preventScroll: true });
    video.play().catch(() => {
        if (playing?.tile === tile) closeProject();
    });

    const bounds = gallery.getBoundingClientRect();
    if (bounds.top < 12 || bounds.bottom > innerHeight) {
        window.scrollBy({ top: bounds.top - 12, behavior: reducedMotion.matches ? 'instant' : 'smooth' });
    }
}

async function closeProject() {
    if (!playing || playing.closing) return;
    playing.closing = true;
    playing.project.time = video.ended ? 0 : video.currentTime;
    video.pause();
    playerAnimation?.cancel();
    const tile = playing.tile;
    // A resize can recycle this tile while the full-width player is open.
    if (!reducedMotion.matches && tile.project === playing.project && tile.element.isConnected) {
        playerAnimation = player.animate([
            { transform: 'none', opacity: 1, borderRadius: '0px' },
            { transform: playerTransform(tile), opacity: 0, borderRadius: '13px' },
        ], { duration: 260, easing: 'cubic-bezier(.18, .78, .24, 1)' });
        await playerAnimation.finished.catch(() => {});
    }
    const restoreFocus = document.activeElement === pauseButton;
    player.hidden = true;
    gridWindow.inert = false;
    playing = null;
    if (restoreFocus) gallery.focus({ preventScroll: true });
}

pauseButton.addEventListener('click', closeProject);
video.addEventListener('ended', closeProject);
document.addEventListener('portfolio-languagechange', () => {
    for (const tile of visible.values()) labelTile(tile);
    setPauseLabel();
});
