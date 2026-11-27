const gallery = document.querySelector('.project-gallery');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const mouseHover = matchMedia('(any-hover: hover)');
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

let preview = null;
let playing = null;
let returnLeft = 0;
let scrollAnimation = 0;
let wheelTarget = null;
let lastWheelTime = -Infinity;
let wheelCaptured = false;

const cards = projectFormats.map((format, index) => {
    const card = document.createElement('article');
    card.className = 'project-card';
    card.dataset.format = format;
    card.style.setProperty('--ratio', formats[format]);
    card.style.setProperty('--hue', hues[index]);
    card.style.setProperty('--tint', `${hues[index] - 210}deg`);
    card.innerHTML = `
        <div class="project-cover" aria-hidden="true"></div>
        <h3 class="project-title"></h3>
        <button class="project-toggle" type="button"></button>
    `;

    const title = card.querySelector('.project-title');
    const button = card.querySelector('.project-toggle');
    const project = { card, title, button, format, number: String(index + 1).padStart(2, '0'), video: null };
    button.addEventListener('click', () => togglePlayback(project));
    gallery.append(card);
    return project;
});

const projectsByCard = new Map(cards.map(project => [project.card, project]));

function updateLabels() {
    const russian = document.documentElement.lang === 'ru';
    for (const project of cards) {
        const title = `${russian ? 'Проект' : 'Project'} ${project.number}`;
        const action = playing === project ? (russian ? 'Пауза' : 'Pause') : (russian ? 'Смотреть' : 'Play');
        project.title.textContent = title;
        project.button.setAttribute('aria-label', `${action} — ${title}`);
    }
}

function setPreview(project) {
    if (preview === project) return;
    preview?.card.classList.remove('is-previewing');
    preview = project;
    preview?.card.classList.add('is-previewing');
}

function fitPreview() {
    if (!preview || playing || wheelTarget !== null) return;
    const frame = gallery.getBoundingClientRect();
    const card = preview.card.getBoundingClientRect();
    if (card.left < frame.left) gallery.scrollLeft += card.left - frame.left;
    else if (card.right > frame.right) gallery.scrollLeft += card.right - frame.right;
}

const previewObserver = new ResizeObserver(() => {
    if (playing) gallery.scrollLeft = playing.card.offsetLeft;
    else if (!scrollAnimation) fitPreview();
});
for (const {card} of cards) previewObserver.observe(card);
previewObserver.observe(gallery);

function moveGalleryTo(left) {
    cancelAnimationFrame(scrollAnimation);
    const start = gallery.scrollLeft;
    const started = performance.now();
    const animate = now => {
        const progress = reducedMotion.matches ? 1 : Math.min(1, (now - started) / 330);
        gallery.scrollLeft = start + (left - start) * (1 - (1 - progress) ** 3);
        if (progress < 1) scrollAnimation = requestAnimationFrame(animate);
        else {
            scrollAnimation = 0;
            wheelTarget = null;
            fitPreview();
        }
    };
    if (reducedMotion.matches) animate(started);
    else scrollAnimation = requestAnimationFrame(animate);
}

function createVideo(project) {
    const video = document.createElement('video');
    video.className = 'project-video';
    video.preload = 'none';
    video.playsInline = true;
    video.muted = true;
    video.setAttribute('aria-hidden', 'true');
    video.src = `assets/project-${project.format}.mp4`;
    video.addEventListener('pause', () => finishPlayback(project));
    video.addEventListener('ended', () => finishPlayback(project));
    project.card.prepend(video);
    return video;
}

function finishPlayback(project) {
    if (playing !== project) return;
    playing = null;
    gallery.classList.remove('is-playing');
    project.card.classList.remove('is-playing');
    const keyboardFocus = project.button.matches(':focus-visible');
    if (project.card.matches(':hover') || keyboardFocus) setPreview(project);
    moveGalleryTo(keyboardFocus ? project.card.offsetLeft : returnLeft);
    updateLabels();
}

function togglePlayback(project) {
    if (playing === project) {
        project.video.pause();
        finishPlayback(project);
        return;
    }
    if (playing) return;
    returnLeft = gallery.scrollLeft;
    cancelAnimationFrame(scrollAnimation);
    scrollAnimation = 0;
    wheelTarget = null;
    setPreview(null);
    playing = project;
    project.video ??= createVideo(project);
    project.card.classList.add('is-playing');
    gallery.classList.add('is-playing');
    gallery.scrollLeft = project.card.offsetLeft;
    updateLabels();
    project.video.play().catch(() => finishPlayback(project));

    const top = gallery.getBoundingClientRect().top;
    const headerBottom = document.querySelector('.header').getBoundingClientRect().bottom;
    if (top < headerBottom || top + innerHeight * 0.68 > innerHeight) {
        window.scrollBy({ top: top - headerBottom, behavior: reducedMotion.matches ? 'instant' : 'smooth' });
    }
}

gallery.addEventListener('pointermove', event => {
    if (!mouseHover.matches || event.pointerType === 'touch' || playing || wheelTarget !== null) return;
    const project = projectsByCard.get(event.target.closest('.project-card'));
    setPreview(project ?? null);
});
gallery.addEventListener('pointerleave', () => setPreview(null));
gallery.addEventListener('focusin', event => {
    if (!playing && event.target.matches(':focus-visible')) {
        const project = projectsByCard.get(event.target.closest('.project-card'));
        if (project) setPreview(project);
    }
});
gallery.addEventListener('focusout', event => {
    if (event.target.matches('.project-toggle') && !preview?.card.matches(':hover')) setPreview(null);
});

gallery.addEventListener('wheel', event => {
    if (event.ctrlKey) return;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (!delta) return;
    if (playing) {
        event.preventDefault();
        return;
    }
    const time = performance.now();
    const max = gallery.scrollWidth - gallery.clientWidth;
    if (time - lastWheelTime > 160) {
        wheelCaptured = delta < 0 ? gallery.scrollLeft > 1 : gallery.scrollLeft < max - 1;
    }
    lastWheelTime = time;
    if (!wheelCaptured) return;
    event.preventDefault();
    setPreview(null);
    const multiplier = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? gallery.clientWidth : 1;
    wheelTarget = Math.max(0, Math.min(max, (wheelTarget ?? gallery.scrollLeft) + delta * multiplier));
    moveGalleryTo(wheelTarget);
}, { passive: false });

gallery.addEventListener('keydown', event => {
    if (event.key === 'Escape' && playing) {
        togglePlayback(playing);
    } else if (!playing && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault();
        setPreview(null);
        moveGalleryTo(gallery.scrollLeft + (event.key === 'ArrowLeft' ? -1 : 1) * gallery.clientWidth * 0.65);
    }
});

document.addEventListener('portfolio-languagechange', updateLabels);
updateLabels();
