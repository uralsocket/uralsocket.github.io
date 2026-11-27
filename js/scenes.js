{
    const scenes = [...document.querySelectorAll('[data-scene]')];
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { alpha: true });
    if (context && 'IntersectionObserver' in window) {
        canvas.className = 'ascii-scene';
        canvas.setAttribute('aria-hidden', 'true');
        canvas.hidden = true;
        setupScenes(context, canvas, scenes, reduced);
    }
}

function setupScenes(context, canvas, scenes, reduced) {
    const sampler = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const glyphs = ' .·:-=+*#%░▒▓@';
    const noise = '01×+:.□∷╱-';
    const cover = new Image();
    cover.src = 'assets/cover.webp';
    let current;
    let frame = 0;
    let renderTime = 0;

    function snapshot(scene, width, height, cellWidth, cellHeight) {
        const sceneBounds = scene.getBoundingClientRect();
        const overlays = scene.querySelectorAll('h1,h2,.hud-block,.hero-buttons,.footer-contacts,.project-card');
        const marks = [...overlays].map(node => {
            const bounds = node.getBoundingClientRect();
            return {
                rect: {
                    left: bounds.left - sceneBounds.left, right: bounds.right - sceneBounds.left,
                    top: bounds.top - sceneBounds.top, bottom: bounds.bottom - sceneBounds.top,
                    width: bounds.width, height: bounds.height,
                },
                card: node.classList.contains('project-card'),
                image: node.querySelector('.project-poster'),
            };
        });
        const columns = Math.ceil(width / cellWidth);
        const rows = Math.ceil(height / cellHeight);
        let pixels;
        if (sampler) {
            sampler.canvas.width = columns;
            sampler.canvas.height = rows;
            if (scene.dataset.scene === 'hero' && cover.naturalWidth) {
                const factor = Math.max(sceneBounds.width / cover.naturalWidth, sceneBounds.height / cover.naturalHeight);
                const w = cover.naturalWidth * factor;
                const h = cover.naturalHeight * factor;
                sampler.drawImage(cover, (sceneBounds.width - w) / 2 / cellWidth,
                    (sceneBounds.height - h) * .22 / cellHeight, w / cellWidth, h / cellHeight);
            }
            for (const { rect, image } of marks) {
                if (!image?.naturalWidth) continue;
                sampler.drawImage(image, rect.left / cellWidth, rect.top / cellHeight,
                    rect.width / cellWidth, rect.height / cellHeight);
            }
            pixels = sampler.getImageData(0, 0, columns, rows).data;
        }

        const cells = [];
        for (let row = 0; row < rows; row++) {
            const y = row * cellHeight;
            for (let col = 0; col < columns; col++) {
                const x = col * cellWidth;
                const mark = marks.find(({ rect }) =>
                    x + cellWidth / 2 >= rect.left && x < rect.right && y + cellHeight / 2 >= rect.top && y < rect.bottom);
                const index = (row * columns + col) * 4;
                const lit = pixels?.[index + 3];
                const light = lit ? (pixels[index] * .24 + pixels[index + 1] * .68 + pixels[index + 2] * .08) / 255 : 0;
                const variation = ((row * 73 + col * 47 + (row ^ col) * 11) % 101) / 101;
                const value = mark && !mark.card ? .45 + variation * .27 : light * .86 + variation * .12;
                const color = lit ? `rgb(${Math.min(245, 86 + pixels[index])},${Math.min(245, 109 + pixels[index + 1])},${Math.min(235, 80 + pixels[index + 2])})` : '#bdd6a4';
                cells.push({ x, y, value, variation, color,
                    order: .76 * x / width + .24 * y / height + Math.sin(y / height * 5) * .045,
                });
            }
        }
        return cells;
    }

    function finish() {
        cancelAnimationFrame(frame);
        canvas.hidden = true;
        frame = 0;
    }

    function reveal(scene) {
        finish();
        if (reduced.matches || document.visibilityState === 'hidden') return;
        scene.append(canvas);
        const width = scene.clientWidth;
        const height = scene.clientHeight;
        const cellWidth = width < 760 ? 9 : 11;
        const cellHeight = 15;
        const deviceScale = Math.min(devicePixelRatio, 1.6);
        canvas.width = width * deviceScale;
        canvas.height = height * deviceScale;
        context.setTransform(deviceScale, 0, 0, deviceScale, 0, 0);
        context.font = '12px ui-monospace, monospace';
        context.textBaseline = 'top';
        let cells = snapshot(scene, width, height, cellWidth, cellHeight);
        let imageReady = cover.naturalWidth || scene.dataset.scene !== 'hero';
        const duration = { hero: 800, work: 735, contact: 580 }[scene.dataset.scene];
        const started = performance.now();
        renderTime = 0;
        canvas.hidden = false;

        function paint(now) {
            const progress = (now - started) / duration;
            if (progress >= 1) {
                finish();
                return;
            }
            if (now - renderTime >= 30 || !renderTime) {
                renderTime = now;
                if (!imageReady && cover.naturalWidth) {
                    imageReady = true;
                    cells = snapshot(scene, width, height, cellWidth, cellHeight);
                }
                const front = progress * 1.42 - .23;
                const tick = Math.floor(progress * 22);
                context.clearRect(0, 0, width, height);
                context.globalAlpha = 1;
                for (const cell of cells) {
                    const distance = cell.order - front;
                    if (distance < -.065) continue;
                    const coverAlpha = Math.min(1, Math.max(0, (distance + .065) * 8));
                    context.fillStyle = '#090b08';
                    context.globalAlpha = coverAlpha * .94;
                    context.fillRect(cell.x, cell.y, cellWidth + .5, cellHeight + .5);
                    if (cell.value < .12 && cell.variation < .89) continue;
                    const wave = Math.max(0, 1 - Math.abs(distance) * 3.8);
                    context.globalAlpha = Math.min(.9, (.18 + wave * .53) * (cell.value + .33)) * coverAlpha;
                    context.fillStyle = cell.color;
                    const index = Math.floor(cell.variation * 83 + tick * 5);
                    const char = wave > .45 && cell.variation > .48
                        ? noise[index % noise.length]
                        : glyphs[Math.min(glyphs.length - 1, Math.floor(cell.value * glyphs.length))];
                    context.fillText(char, cell.x + 1, cell.y + 1);
                }
                context.globalAlpha = 1;
            }
            frame = requestAnimationFrame(paint);
        }
        frame = requestAnimationFrame(paint);
    }

    const visibility = new Map();
    const startAt = location.hash === '#portfolio' ? 'work' : location.hash === '#footer' ? 'contact' : 'hero';
    let initial = true;
    // The anchor gets the opening reveal when the browser starts directly at a chapter.
    window.addEventListener('scroll', () => { initial = false; }, { once: true, passive: true });
    const observer = new IntersectionObserver(entries => {
        for (const entry of entries) visibility.set(entry.target, entry.intersectionRatio);
        const highest = scenes.reduce((best, scene) => (visibility.get(scene) || 0) > (visibility.get(best) || 0) ? scene : best);
        if ((visibility.get(highest) || 0) < .48 || highest === current) return;
        if (initial && highest.dataset.scene !== startAt) return;
        initial = false;
        current = highest;
        reveal(highest);
    }, { threshold: [0, .25, .48, .64, .8, 1] });
    scenes.forEach(scene => observer.observe(scene));
    reduced.addEventListener('change', finish);
    window.addEventListener('resize', finish, { passive: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) finish(); });
}
