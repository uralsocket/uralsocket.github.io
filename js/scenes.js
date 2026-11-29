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
            chapter.classList.remove('scene-transition');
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
        const [intro, work] = chapters;
        outgoing.dispatchEvent(new Event('sceneleave'));
        incoming.dispatchEvent(new Event('sceneenter'));
        if (updateHistory) history.pushState(null, '', index ? '#' + incoming.id : location.pathname + location.search);
        transition = { index, effects: [], focus };
        if (reduced.matches || document.hidden || !outgoing.animate) return settle();

        for (const scene of chapters) {
            scene.inert = true;
            scene.classList.add('scene-transition');
        }

        const move = (element, frames) => {
            const effect = element.animate(frames, {
                duration: 860,
                easing: 'cubic-bezier(.35,0,.2,1)',
                direction: forward ? 'normal' : 'reverse',
                fill: 'both',
            });
            transition.effects.push(effect);
            return effect;
        };
        move(intro.querySelector('.hero-bg'), [
            { transform: 'scale(1)', opacity: 1 },
            { transform: 'scale(1.09) translateY(-1%)', opacity: .77, offset: .52 },
            { transform: 'scale(1.22) translateY(-3%)', opacity: .18 },
        ]);
        move(intro.querySelector('.hud-cards'), [
            { transform: 'scale(1)', opacity: 1 },
            { transform: 'scale(1.06) translateY(-1.2rem)', opacity: 0, offset: .64 },
            { transform: 'scale(1.06) translateY(-1.2rem)', opacity: 0 },
        ]);
        move(intro.querySelector('.hero-content'), [
            { transform: 'translateY(0)', opacity: 1 },
            { transform: 'translateY(1.8rem)', opacity: 0, offset: .52 },
            { transform: 'translateY(1.8rem)', opacity: 0 },
        ]);

        // The project surface expands like a camera frame. Its heading and media settle at their own depth.
        const seed = 'inset(30% 22% 24% 22% round 24px)';
        const entry = move(work, [
            { transform: 'scale(.84)', clipPath: seed, opacity: 0 },
            { transform: 'scale(.88)', clipPath: seed, opacity: 1, offset: .22 },
            { transform: 'scale(1)', clipPath: 'inset(0% 0% 0% 0% round 0px)', opacity: 1 },
        ]);
        move(work.querySelector('.portfolio-heading'), [
            { opacity: 0, transform: 'translateY(.8rem)' },
            { opacity: 0, transform: 'translateY(.8rem)', offset: .43 },
            { opacity: 1, transform: 'translateY(0)' },
        ]);
        move(work.querySelector('.project-gallery'), [
            { opacity: .62, transform: 'translateY(.75rem) scale(.96)' },
            { opacity: .85, transform: 'translateY(.35rem) scale(.99)', offset: .62 },
            { opacity: 1, transform: 'scale(1)' },
        ]);
        const animation = transition;
        entry.finished.then(() => { if (transition === animation) settle(); }).catch(() => {});
    }

    function navigationBlocked() {
        return root.classList.contains('role-changing') || document.querySelector('dialog[open], .project-player:not([hidden])');
    }

    function canScroll(scene, direction) {
        return direction < 0 ? scene.scrollTop > 1 : scene.scrollHeight - scene.clientHeight - scene.scrollTop > 1;
    }

    function step(direction, focus) {
        if (!transition && !navigationBlocked()) zoom(active + direction, { focus });
    }

    document.addEventListener('click', event => {
        const anchor = event.target.closest('a[href^="#"]');
        if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        if (!anchor) {
            const background = event.target.closest('#portfolio.scene-current');
            if (background && !event.target.closest('a,button,h2,input,.project-player')
                && !transition && !navigationBlocked()) zoom(0);
            return;
        }
        const index = chapters.findIndex(chapter => '#' + chapter.id === anchor.getAttribute('href'));
        if (index === -1) return;
        event.preventDefault();
        zoom(index, { focus: event.detail === 0 });
    });
    window.addEventListener('popstate', () => zoom(indexFromHash(), { updateHistory: false, focus: true }));
    window.addEventListener('wheel', event => {
        if (event.ctrlKey || document.querySelector('dialog[open]')) return;
        if (Math.abs(event.deltaY) <= Math.abs(event.deltaX) || canScroll(chapters[active], Math.sign(event.deltaY))) return;
        if (event.cancelable) event.preventDefault();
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
        if (!directions[event.key] || navigationBlocked() || canScroll(chapters[active], directions[event.key])) return;
        event.preventDefault();
        if (!event.repeat) step(directions[event.key], true);
    });
    document.addEventListener('touchstart', event => {
        if (event.touches.length !== 1 || event.target.closest('dialog,input')) { touch = null; return; }
        const finger = event.touches[0];
        touch = { x: finger.clientX, y: finger.clientY, up: canScroll(chapters[active], -1), down: canScroll(chapters[active], 1) };
    }, { passive: true });
    document.addEventListener('touchend', event => {
        if (!touch || event.touches.length) return;
        const finger = event.changedTouches[0];
        const dx = finger.clientX - touch.x;
        const dy = touch.y - finger.clientY;
        const scrolling = dy < 0 ? touch.up : touch.down;
        touch = null;
        if (!scrolling && Math.abs(dy) > 52 && Math.abs(dy) > Math.abs(dx) * 1.3) step(Math.sign(dy), false);
    }, { passive: true });
    document.addEventListener('touchcancel', () => { touch = null; });
    window.addEventListener('resize', settle);
    document.addEventListener('visibilitychange', () => { if (document.hidden) settle(); });
    reduced.addEventListener('change', settle);
}
