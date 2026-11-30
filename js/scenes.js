const chapters = [...document.querySelectorAll('[data-scene]')];
if (chapters.length > 1) setupScenes();

function setupScenes() {
    const root = document.documentElement;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let active = indexFromHash();
    let transition;

    root.classList.add('scene-mode');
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
                duration: 620,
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

    document.addEventListener('click', event => {
        if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        const anchor = event.target.closest('a[href^="#"]');
        if (!anchor) return;
        const index = chapters.findIndex(chapter => '#' + chapter.id === anchor.getAttribute('href'));
        if (index === -1) return;
        event.preventDefault();
        zoom(index, { focus: event.detail === 0 });
    });
    window.addEventListener('popstate', () => zoom(indexFromHash(), { updateHistory: false, focus: true }));
    window.addEventListener('resize', settle);
    document.addEventListener('visibilitychange', () => { if (document.hidden) settle(); });
    reduced.addEventListener('change', settle);
}
