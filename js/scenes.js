const chapters = [...document.querySelectorAll('[data-scene]')];
const sceneNav = document.querySelector('.scene-nav');
const canvas = document.createElement('canvas');
const context = canvas.getContext('2d');
const sampler = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
if (context && sampler && chapters.length === 3) setupScenes();

function setupScenes() {
    const root = document.documentElement;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const cover = new Image();
    cover.src = 'assets/cover.webp';
    const links = [...sceneNav.querySelectorAll('a')];
    const palette = '·:;=+x#%@';
    const light = '01×+░▒∷╱';
    let active = indexFromHash();
    let target = active;
    let frame = 0;
    let wheelTime = -Infinity;
    let wheelDistance = 0;
    let wheelUsed = false;
    let touch;
    let focusTitle = false;
    let entering = false;
    let initialInteraction = false;
    let stagedEffects = [];
    const stageElements = '.hero-bg,.hud-block,h1 > span,.body-text,.btn-primary,.btn-secondary,h2,.project-card,.footer-copy';

    canvas.className = 'ascii-scene';
    canvas.hidden = true;
    canvas.setAttribute('aria-hidden', 'true');
    document.body.append(canvas);
    root.classList.add('scene-mode');
    sceneNav.hidden = false;
    show(active);

    function indexFromHash() {
        return Math.max(0, chapters.findIndex(chapter => '#' + chapter.id === location.hash));
    }

    function show(index) {
        chapters.forEach((chapter, i) => {
            chapter.classList.toggle('scene-current', i === index);
            chapter.classList.remove('scene-transition');
            chapter.inert = i !== index;
        });
        links.forEach((link, i) => {
            if (i === index) link.setAttribute('aria-current', 'page');
            else link.removeAttribute('aria-current');
        });
    }

    function raster(chapter, width, height, cellWidth, cellHeight) {
        const columns = Math.ceil(width / cellWidth);
        const rows = Math.ceil(height / cellHeight);
        const stride = 3;
        sampler.canvas.width = columns * stride;
        sampler.canvas.height = rows * stride;
        sampler.setTransform(stride / cellWidth, 0, 0, stride / cellHeight, 0, 0);
        const elements = chapter.querySelectorAll([
            '.hero-bg', '.hud-block', '.hud-block h3', '.hud-desc p',
            'h1 > span', '.body-text', '.btn-primary', '.btn-secondary',
            'h2', '.project-card', '.project-projection', '.project-note', '.footer-copy',
        ].join(','));
        let group = 0;

        function imageCrop(image, rect, anchor = .5, radius = 0) {
            const iw = image?.naturalWidth || image?.videoWidth;
            const ih = image?.naturalHeight || image?.videoHeight;
            if (!iw || !ih || (image.tagName === 'VIDEO' && image.readyState < 2)) return;
            const scale = Math.max(rect.width / iw, rect.height / ih);
            sampler.save();
            sampler.beginPath();
            sampler.roundRect(rect.x, rect.y, rect.width, rect.height, radius);
            sampler.clip();
            sampler.drawImage(image, rect.x + (rect.width - iw * scale) * .5,
                rect.y + (rect.height - ih * scale) * anchor, iw * scale, ih * scale);
            sampler.restore();
        }

        function shape(rect, radius, style) {
            sampler.beginPath();
            sampler.roundRect(rect.x, rect.y, rect.width, rect.height, radius);
            sampler.fillStyle = style;
            sampler.fill();
        }

        function text(element, parentRect) {
            const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
            const range = document.createRange();
            while (walker.nextNode()) {
                const node = walker.currentNode;
                if (!node.data.trim()) continue;
                const style = getComputedStyle(node.parentElement);
                if (style.display === 'none' || Number(style.opacity) < .15) continue;
                sampler.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
                sampler.textBaseline = 'middle';
                sampler.fillStyle = style.color;
                let offset = 0;
                for (const letter of node.data) {
                    range.setStart(node, offset);
                    offset += letter.length;
                    if (/\s/u.test(letter)) continue;
                    range.setEnd(node, offset);
                    const rect = range.getBoundingClientRect();
                    if (rect.width && rect.height && rect.right <= parentRect.right + 3) {
                        sampler.fillText(letter, rect.left, rect.top + rect.height * .53);
                    }
                }
            }
        }

        const patches = [];
        for (const element of elements) {
            const style = getComputedStyle(element);
            const rect = element.getBoundingClientRect();
            if (!rect.width || !rect.height || Number(style.opacity) < .15) continue;
            const radius = Math.min(Number.parseFloat(style.borderRadius) || 0, rect.height * .5, rect.width * .5);
            const identity = ++group;
            if (element.matches('.hero-bg')) {
                imageCrop(cover, rect, .22);
            } else if (element.matches('.project-card,.project-projection')) {
                const image = element.querySelector('img,video');
                shape(rect, radius || 8, '#29322a');
                imageCrop(image, rect, .5, radius || 8);
                const caption = element.querySelector('.project-caption');
                if (caption) text(caption, rect);
            } else {
                if (element.matches('.hud-block,.btn-primary,.btn-secondary,.project-note')) {
                    shape(rect, radius, element.matches('.btn-primary') ? '#9d9e99' : '#3a423b');
                }
                if (!element.matches('.hud-block')) text(element, rect);
            }
            patches.push({ rect, identity });
        }

        const data = sampler.getImageData(0, 0, columns * stride, rows * stride).data;
        const cells = [];
        for (let row = 0; row < rows; row++) {
            for (let column = 0; column < columns; column++) {
                let red = 0, green = 0, blue = 0, alpha = 0;
                for (let y = 0; y < stride; y++) {
                    for (let x = 0; x < stride; x++) {
                        const pixel = ((row * stride + y) * columns * stride + column * stride + x) * 4;
                        const weight = data[pixel + 3] / 255;
                        red += data[pixel] * weight;
                        green += data[pixel + 1] * weight;
                        blue += data[pixel + 2] * weight;
                        alpha += weight;
                    }
                }
                const luma = (red * .22 + green * .69 + blue * .09) / (255 * stride ** 2);
                if (luma < .052 || !alpha) continue;
                const x = column * cellWidth + cellWidth / 2;
                const y = row * cellHeight + cellHeight / 2;
                const patch = patches.findLast(({ rect }) => x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom);
                const id = patch?.identity || 1;
                const seed = ((row * 73 + column * 47 + id * 31 + (row ^ column) * 11) % 101) / 101;
                const delay = ((id * .618) % 1) * .19 + (x / width + y / height) * .13 + seed * .12;
                cells.push({ x, y, seed, delay, luma, color: `rgb(${Math.round(70 + .72 * red / alpha)},${Math.round(80 + .68 * green / alpha)},${Math.round(65 + .72 * blue / alpha)})` });
            }
        }
        sampler.clearRect(0, 0, width, height);
        return cells;
    }

    function settle() {
        cancelAnimationFrame(frame);
        frame = 0;
        canvas.hidden = true;
        for (const effect of stagedEffects) effect.cancel();
        stagedEffects = [];
        chapters.forEach(chapter => { chapter.style.opacity = ''; });
        active = target;
        show(active);
        if (focusTitle) {
            const heading = chapters[active].querySelector('h1,h2');
            heading.tabIndex = -1;
            heading.focus({ preventScroll: true });
        }
        focusTitle = false;
        entering = false;
    }

    function cut(index, { updateHistory = true, focus = false, intro = false } = {}) {
        if ((index === target && !intro) || index < 0 || index >= chapters.length) return;
        if (frame) settle();
        focusTitle = focus;
        const outgoing = intro ? null : chapters[active];
        const incoming = chapters[index];
        const direction = index < active ? -1 : 1;
        target = index;
        entering = !intro;
        if (outgoing) outgoing.dispatchEvent(new Event('sceneleave'));
        if (updateHistory) history.pushState(null, '', index === 0 ? location.pathname + location.search : '#' + incoming.id);
        if (reduced.matches || document.hidden) return settle();

        const width = innerWidth;
        const height = innerHeight;
        const cellWidth = width < 700 ? 7 : 9;
        const cellHeight = width < 700 ? 10 : 13;
        const scale = Math.min(devicePixelRatio, 1.6);
        canvas.width = width * scale;
        canvas.height = height * scale;
        context.setTransform(scale, 0, 0, scale, 0, 0);
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.font = `${cellHeight - 1}px ui-monospace, monospace`;
        let from, to;
        try {
            from = outgoing ? raster(outgoing, width, height, cellWidth, cellHeight) : [];
            to = raster(incoming, width, height, cellWidth, cellHeight);
        } catch {
            settle();
            return;
        }
        if (outgoing) {
            outgoing.inert = true;
            outgoing.classList.add('scene-transition');
        }
        incoming.classList.add('scene-transition');
        incoming.style.opacity = '0';
        canvas.hidden = false;
        const start = performance.now();
        const duration = intro ? 650 : 870;
        animateElements(outgoing, duration, false);
        animateElements(incoming, duration, true);

        function animateElements(chapter, total, assemble) {
            if (!chapter) return;
            for (const [index, element] of [...chapter.querySelectorAll(stageElements)].entries()) {
                const stagger = ((index * .618) % 1) * total * .12;
                const effect = element.animate(assemble ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }],
                    { delay: assemble ? total * (intro ? .34 : .58) + stagger : stagger,
                        duration: total * (assemble ? .27 : .26), easing: 'ease-in-out', fill: 'both' });
                stagedEffects.push(effect);
            }
        }
        let lastDraw = -Infinity;
        const ease = progress => Math.min(1, Math.max(0, progress));
        function draw(cells, phase, assembling) {
            for (const cell of cells) {
                const local = ease((phase - cell.delay) / .54);
                const distance = assembling ? 1 - local : local;
                const alpha = assembling ? ease(phase * 5) * (1 - ease((local - .74) / .26) * .8)
                    : ease(phase * 6) * (1 - ease((local - .56) / .44));
                const glyph = distance > .32
                    ? light[(Math.floor(cell.seed * 102 + phase * 19)) % light.length]
                    : palette[Math.min(palette.length - 1, Math.floor(Math.sqrt(cell.luma) * palette.length))];
                context.globalAlpha = alpha * Math.min(.98, .33 + cell.luma * 1.5);
                context.fillStyle = cell.color;
                context.fillText(glyph, cell.x + (cell.seed - .5) * distance * 26,
                    cell.y - direction * distance * (6 + cell.seed * 24));
            }
        }
        function paint(now) {
            const progress = (now - start) / duration;
            if (progress >= 1) return settle();
            if (now - lastDraw >= 28) {
                lastDraw = now;
                context.clearRect(0, 0, width, height);
                if (outgoing) {
                    outgoing.style.opacity = 1 - ease((progress - .14) / .18);
                    draw(from, progress / .63, false);
                }
                const offset = intro ? 0 : .32;
                incoming.style.opacity = ease((progress - (intro ? .33 : .58)) / (intro ? .63 : .42));
                if (progress > offset) draw(to, (progress - offset) / (1 - offset), true);
                context.globalAlpha = 1;
            }
            frame = requestAnimationFrame(paint);
        }
        paint(start);
    }

    function step(direction, focus) {
        initialInteraction = true;
        if (!entering && !document.querySelector('dialog[open], .project-player:not([hidden])')) {
            cut(target + direction, { focus });
        }
    }

    document.addEventListener('click', event => {
        const anchor = event.target.closest('a[href^="#"]');
        if (!anchor || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        const index = chapters.findIndex(chapter => '#' + chapter.id === anchor.getAttribute('href'));
        if (index === -1) return;
        event.preventDefault();
        initialInteraction = true;
        cut(index, { focus: event.detail === 0 || !sceneNav.contains(anchor) });
    });
    window.addEventListener('popstate', () => cut(indexFromHash(), { updateHistory: false, focus: true }));
    window.addEventListener('wheel', event => {
        if (event.ctrlKey || event.target.closest('.more-dialog')) return;
        event.preventDefault();
        if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
        if (performance.now() - wheelTime > 180) {
            wheelUsed = false;
            wheelDistance = 0;
        }
        wheelTime = performance.now();
        if (wheelUsed) return;
        wheelDistance += event.deltaY * (event.deltaMode ? 18 : 1);
        if (Math.abs(wheelDistance) < 36) return;
        wheelUsed = true;
        step(Math.sign(wheelDistance), false);
    }, { passive: false });
    document.addEventListener('keydown', event => {
        if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.target.matches('input,textarea,select')) return;
        const directions = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 };
        if (!directions[event.key] || document.querySelector('dialog[open], .project-player:not([hidden])')) return;
        event.preventDefault();
        if (!event.repeat) step(directions[event.key], true);
    });
    document.addEventListener('touchstart', event => {
        if (event.touches.length !== 1 || event.target.closest('dialog,input')) { touch = null; return; }
        const finger = event.touches[0];
        touch = { x: finger.clientX, y: finger.clientY };
    }, { passive: true });
    document.addEventListener('touchend', event => {
        if (!touch || event.touches.length) return;
        const finger = event.changedTouches[0];
        const dx = finger.clientX - touch.x;
        const dy = touch.y - finger.clientY;
        touch = null;
        if (Math.abs(dy) > 52 && Math.abs(dy) > Math.abs(dx) * 1.3) step(Math.sign(dy), false);
    }, { passive: true });
    window.addEventListener('resize', () => { if (frame) settle(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && frame) settle(); });
    reduced.addEventListener('change', () => { if (frame) settle(); });

    async function intro() {
        const images = active === 0 ? [cover] : [...chapters[active].querySelectorAll('.project-poster')];
        await Promise.race([
            Promise.allSettled([document.fonts.ready, ...images.map(image => image.decode())]),
            new Promise(resolve => setTimeout(resolve, 280)),
        ]);
        if (!initialInteraction && !frame) cut(active, { updateHistory: false, intro: true });
    }
    requestAnimationFrame(() => requestAnimationFrame(intro));
}
