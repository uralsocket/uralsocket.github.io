const chapters = [...document.querySelectorAll('[data-scene]')];
const sceneNav = document.querySelector('.scene-nav');
if (chapters.length > 1 && sceneNav) setupScenes();

function setupScenes() {
    const root = document.documentElement;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const links = [...sceneNav.querySelectorAll('a')];
    let active = indexFromHash();
    let transition;
    let wheelTime = -Infinity;
    let wheelDistance = 0;
    let wheelUsed = false;
    let touch;

    root.classList.add('scene-mode');
    sceneNav.hidden = false;
    show(active);

    function indexFromHash() {
        return Math.max(0, chapters.findIndex(chapter => '#' + chapter.id === location.hash));
    }

    function show(index) {
        chapters.forEach((chapter, i) => {
            chapter.classList.toggle('scene-current', i === index);
            chapter.classList.remove('scene-transition', 'scene-incoming', 'scene-foreground');
            chapter.style.removeProperty('transform-origin');
            chapter.inert = i !== index;
        });
        links.forEach((link, i) => {
            if (i === index) link.setAttribute('aria-current', 'page');
            else link.removeAttribute('aria-current');
        });
    }

    function settle() {
        if (!transition) return;
        const { index, effects, focus } = transition;
        transition = null;
        effects.forEach(effect => effect.cancel());
        active = index;
        show(active);
        if (focus) {
            const heading = chapters[active].querySelector('h1,h2');
            heading.tabIndex = -1;
            heading.focus({ preventScroll: true });
        }
    }

    function zoom(index, { updateHistory = true, focus = false } = {}) {
        if (index < 0 || index >= chapters.length || index === (transition?.index ?? active)) return;
        if (transition) settle();

        const outgoing = chapters[active];
        const incoming = chapters[index];
        const forward = index > active;
        const foreground = forward ? outgoing : incoming;
        const origin = outgoing.querySelector('.btn-primary')?.getBoundingClientRect()
            ?? incoming.querySelector('.btn-primary')?.getBoundingClientRect();
        const x = origin ? `clamp(23%, ${origin.left + origin.width / 2}px, 77%)` : '50%';
        const y = origin ? `clamp(32%, ${origin.top + origin.height / 2}px, 68%)` : '53%';
        outgoing.dispatchEvent(new Event('sceneleave'));
        if (updateHistory) history.pushState(null, '', index ? '#' + incoming.id : location.pathname + location.search);
        transition = { index, effects: [], focus };
        if (reduced.matches || document.hidden || !outgoing.animate) return settle();

        for (const scene of [outgoing, incoming]) {
            scene.inert = true;
            scene.classList.add('scene-transition');
            scene.style.transformOrigin = `${x} ${y}`;
        }
        incoming.classList.add('scene-incoming');
        foreground.classList.add('scene-foreground');

        const pan = { duration: 760, easing: 'cubic-bezier(.24,.62,.24,1)', fill: 'both' };
        const far = 'scale(.56)';
        const near = 'scale(1.65)';
        const current = 'scale(1)';
        // The foreground expands past the viewer going in and returns over the distant scene going out.
        const exit = outgoing.animate(forward ? [
            { transform: current, opacity: 1 },
            { transform: 'scale(1.28)', opacity: .63, offset: .47 },
            { transform: near, opacity: 0 },
        ] : [
            { transform: current, opacity: 1 },
            { transform: 'scale(.75)', opacity: .72, offset: .62 },
            { transform: far, opacity: 0 },
        ], pan);
        const entry = incoming.animate(forward ? [
            { transform: far, opacity: 0 },
            { transform: 'scale(.74)', opacity: .87, offset: .47 },
            { transform: current, opacity: 1 },
        ] : [
            { transform: near, opacity: 0 },
            { transform: 'scale(1.27)', opacity: .66, offset: .4 },
            { transform: current, opacity: 1 },
        ], pan);
        transition.effects.push(exit, entry);
        const animation = transition;
        entry.finished.then(() => { if (transition === animation) settle(); }).catch(() => {});
    }

    function navigationBlocked() {
        return document.querySelector('dialog[open], .project-player:not([hidden])');
    }

    function step(direction, focus) {
        if (!transition && !navigationBlocked()) zoom(active + direction, { focus });
    }

    document.addEventListener('click', event => {
        const anchor = event.target.closest('a[href^="#"]');
        if (!anchor || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        const index = chapters.findIndex(chapter => '#' + chapter.id === anchor.getAttribute('href'));
        if (index === -1) return;
        event.preventDefault();
        zoom(index, { focus: event.detail === 0 || !sceneNav.contains(anchor) });
    });
    window.addEventListener('popstate', () => zoom(indexFromHash(), { updateHistory: false, focus: true }));
    window.addEventListener('wheel', event => {
        if (event.ctrlKey || document.querySelector('dialog[open]')) return;
        event.preventDefault();
        if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
        const now = performance.now();
        if (now - wheelTime > 180) {
            wheelUsed = false;
            wheelDistance = 0;
        }
        wheelTime = now;
        if (wheelUsed) return;
        wheelDistance += event.deltaY * (event.deltaMode ? 18 : 1);
        if (Math.abs(wheelDistance) < 36) return;
        wheelUsed = true;
        step(Math.sign(wheelDistance), false);
    }, { passive: false });
    document.addEventListener('keydown', event => {
        if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.target.matches('input,textarea,select')) return;
        const directions = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 };
        if (!directions[event.key] || navigationBlocked()) return;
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
    document.addEventListener('touchcancel', () => { touch = null; });
    window.addEventListener('resize', settle);
    document.addEventListener('visibilitychange', () => { if (document.hidden) settle(); });
    reduced.addEventListener('change', settle);
}
