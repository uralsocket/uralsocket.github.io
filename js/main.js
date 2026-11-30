const translations = {
    en: {
        'scene.navigation': 'Sections',
        'scene.intro': 'Introduction',
        'scene.work': 'Projects',
        'hero.switch': 'Switch to drone operator',
        'hero.line1':    'Gleb Karavaev',
        'hero.line2':    'Full-cycle video editor',
        'hero.desc':     'I handle the full post-production process, from editing and motion graphics to sound design and color grading.',
        'hero.btn1':     'View projects',
        'hero.btn2':     'Discuss project',

        'portfolio.h2':  'Selected projects',
        'portfolio.keys': 'Tab to focus a frame, use left or right to skim. Enter plays the video and Escape pauses.',

        'hud.top.h3':    '10 years of experience',
        'hud.top.p':     '10 years in video production. I evolved from a camera operator to an editor—I know the entire pipeline from the inside out.',
        'hud.lt.h3':     'AI Integration',
        'hud.lt.p':      'Implementing AI since 2022. I use up-to-date models and know exactly which tool fits a specific situation.',
        'hud.lb.h3':     'Background',
        'hud.lb.p':      'No traditional film school. I grew through self-education, on-set experience, and working with strong teams. I apply new knowledge immediately.',
        'hud.rt.h3':     'Handling feedback',
        'hud.rt.p':      'I take feedback constructively, argue my creative choices, and keep calm on complex projects.',
        'hud.rb.h3':     'Zero burnout',
        'hud.rb.p':      'I live a real life, recharge between projects, and don\'t go crazy over work. My presence guarantees 100% dedication.',

        'more.title': 'What else I do',
        'more.close': 'Close',
        'more.cmprs': 'A desktop app for compressing video locally on macOS and Windows.',
        'more.finhelper': 'An iPhone app for freelancers to track clients, payments and expenses.',
        'more.lifeTitle': 'Life Calendar',
        'more.life': 'An interactive calendar that makes the scale of a lifetime visible in days.',
        'more.glph': 'Live ASCII wallpapers and a screensaver for macOS, with nine scenes drawn by code.',
        'more.pgr42': 'A pocket pager for sending messages of up to 42 characters to a friend’s iPhone Home Screen.',
        'more.ytmp4': 'A Mac Terminal tool for downloading a list of YouTube videos as MP4 files.',
    },
    ru: {
        'scene.navigation': 'Разделы',
        'scene.intro': 'Вступление',
        'scene.work': 'Работы',
        'hero.switch': 'Переключиться на оператора квадрокоптера',
        'hero.line1':    'Глеб Караваев',
        'hero.line2':    'Режиссёр монтажа полного цикла',
        'hero.desc':     'Беру на себя весь постпродакшн: монтаж, моушн-графику, саунд-дизайн и цветокоррекцию.',
        'hero.btn1':     'Смотреть проекты',
        'hero.btn2':     'Обсудить проект',

        'portfolio.h2':  'Избранные проекты',
        'portfolio.keys': 'Tab выбирает кадр, стрелки влево и вправо проматывают. Enter запускает видео, Escape ставит на паузу.',

        'hud.top.h3':    '10 лет опыта',
        'hud.top.p':     'Работаю в производстве видео 10 лет. Вырос из оператора и ушел в монтаж — отлично знаю весь пайплайн изнутри.',
        'hud.lt.h3':     'Работа с ИИ',
        'hud.lt.p':      'Внедряю ИИ в работу с 2022 года. Использую актуальные модели и точно понимаю, какой инструмент уместен в конкретной ситуации.',
        'hud.lb.h3':     'Бэкграунд',
        'hud.lb.p':      'Не заканчивал ВГИК. Вырос на самообучении, опыте площадки и работе с сильными командами. Сразу применяю новые знания на практике.',
        'hud.rt.h3':     'Работа с правками',
        'hud.rt.p':      'Конструктивно воспринимаю комментарии, аргументирую свои решения и сохраняю спокойствие на сложных проектах.',
        'hud.rb.h3':     'Без выгорания',
        'hud.rb.p':      'Живу жизнь, умею перезагружаться между проектами и не схожу с ума от работы. Мое участие в проекте гарантирует 100% отдачу.',

        'more.title': 'Чем я ещё занимаюсь',
        'more.close': 'Закрыть',
        'more.cmprs': 'Приложение для локального сжатия видео на macOS и Windows.',
        'more.finhelper': 'Приложение для фрилансеров, чтобы вести клиентов, платежи и расходы на iPhone.',
        'more.lifeTitle': 'Календарь жизни',
        'more.life': 'Интерактивный календарь, в котором видно, как складывается жизнь из дней.',
        'more.glph': 'Живые ASCII-обои и заставка для macOS. Девять сцен, которые рисуются кодом.',
        'more.pgr42': 'Карманный пейджер для коротких посланий до 42 символов прямо на экран «Домой» iPhone.',
        'more.ytmp4': 'Утилита для Терминала macOS, которая скачивает видео из списка YouTube-ссылок в MP4.',
    }
};

const droneCopy = {
    en: {
        'hero.line2': 'Drone operator',
        'hero.switch': 'Switch to post-production',
        'hero.desc': 'I shoot aerial footage for film, advertising and documentaries. I plan the flight around the subject, light and how the shot will cut.',
        'hero.btn1': 'View aerial work',
        'portfolio.h2': 'Aerial work',
        'hud.top.h3': 'Built for the edit',
        'hud.top.p': 'I think through where the shot begins, how it moves and how it will cut into the next frame.',
        'hud.lt.h3': 'Flight planning',
        'hud.lt.p': 'I work from the brief, check the location and choose a flight path that serves the shot.',
        'hud.lb.h3': 'Architecture',
        'hud.lb.p': 'I use height, perspective and slow reveals to show how buildings fit into their surroundings.',
        'hud.rt.h3': 'Motion and scale',
        'hud.rt.p': 'I use tracking, orbits and overheads to follow the subject and make the scale of a location readable.',
        'hud.rb.h3': 'Light and timing',
        'hud.rb.p': 'I choose when to fly based on the angle of the light, visibility and what the scene needs.',
    },
    ru: {
        'hero.line2': 'Оператор квадрокоптера',
        'hero.switch': 'Переключиться на постпродакшн',
        'hero.desc': 'Снимаю с воздуха для кино, рекламы и документальных проектов. Планирую полёт под задачу кадра, свет и будущий монтаж.',
        'hero.btn1': 'Смотреть аэросъёмку',
        'portfolio.h2': 'Аэросъёмка',
        'hud.top.h3': 'Кадр для монтажа',
        'hud.top.p': 'Заранее думаю, с чего начнётся план, как он будет двигаться и чем склеится со следующим.',
        'hud.lt.h3': 'Подготовка полёта',
        'hud.lt.p': 'Отталкиваюсь от брифа, проверяю локацию и подбираю траекторию под задачу кадра.',
        'hud.lb.h3': 'Архитектура',
        'hud.lb.p': 'Высотой, перспективой и плавным раскрытием показываю здание в контексте локации.',
        'hud.rt.h3': 'Движение и масштаб',
        'hud.rt.p': 'Использую пролёты, облёты и верхние планы, чтобы показать объект в движении и раскрыть масштаб места.',
        'hud.rb.h3': 'Свет и время съёмки',
        'hud.rb.p': 'Подбираю время вылета по направлению света, видимости и задаче сцены.',
    },
};

const modeFromUrl = () => new URLSearchParams(location.search).get('mode') === 'drone' ? 'drone' : 'post';
const roleSwitch = document.querySelector('.role-switch');
const heroPhoto = new Image();
let roleTransition;
let mode = modeFromUrl();
document.documentElement.dataset.portfolioMode = mode;

const languageButtons = document.querySelectorAll('.lang-opt');
function sourceCopy(lang, name, profile = mode) {
    const specific = profile === 'drone' && Object.hasOwn(droneCopy[lang], name);
    return { profile: specific ? 'drone' : 'shared', value: specific ? droneCopy[lang][name] : translations[lang][name] };
}

window.glebPortfolioCopy = sourceCopy;

function copyFor(lang, profile = mode) {
    return Object.fromEntries(Object.keys(translations[lang]).map(name => {
        const source = sourceCopy(lang, name, profile);
        return [name, window.glebCopyOverride?.(lang, source.profile, name) ?? source.value];
    }));
}

function applyLanguage(lang) {
    const copy = copyFor(lang);
    const attributes = mode === 'drone'
        ? { ru: 'Глеб Караваев | Оператор квадрокоптера', en: 'Gleb Karavaev | Drone Operator' }
        : null;
    document.documentElement.lang = lang;
    for (const measure of document.querySelectorAll('[data-measure-mode]')) {
        const content = copyFor(lang, measure.dataset.measureMode)['hero.desc'];
        if (measure.textContent !== content) measure.textContent = content;
    }
    document.title = attributes?.[lang] || document.querySelector('title').getAttribute(`data-i18n-title-${lang}`);
    for (const element of document.querySelectorAll('[data-i18n]')) {
        const content = copy[element.dataset.i18n];
        if (element.textContent !== content) element.textContent = content;
    }
    for (const element of document.querySelectorAll('[data-i18n-label]')) {
        element.setAttribute('aria-label', copy[element.dataset.i18nLabel]);
    }
    roleSwitch.title = copy['hero.switch'];
    for (const button of languageButtons) {
        button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
    }
    try { localStorage.setItem('lang', lang); } catch {}
    document.dispatchEvent(new Event('portfolio-languagechange'));
}

let language = navigator.language.startsWith('ru') ? 'ru' : 'en';
try {
    const saved = localStorage.getItem('lang');
    if (saved === 'ru' || saved === 'en') language = saved;
} catch {}
document.addEventListener('portfolio-content-change', () => applyLanguage(language));
applyLanguage(language);
for (const button of languageButtons) {
    button.addEventListener('click', () => { language = button.dataset.lang; applyLanguage(language); });
}

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const dronePhoto = matchMedia('(max-aspect-ratio: 1/1)').matches
    ? 'assets/cover-drone-tall.webp?v=2' : 'assets/cover-drone-wide.webp?v=2';
function preloadDrone() {
    if (!heroPhoto.src) heroPhoto.src = dronePhoto;
    return heroPhoto.decode().catch(() => {});
}

function switchHref() {
    const next = new URL(location.href);
    if (mode === 'drone') next.searchParams.delete('mode');
    else next.searchParams.set('mode', 'drone');
    next.hash = '';
    return next;
}
roleSwitch.href = switchHref();
roleSwitch.addEventListener('pointerenter', preloadDrone, { once: true });
roleSwitch.addEventListener('focus', preloadDrone, { once: true });

function applyMode(next) {
    if (mode === next) return;
    mode = next;
    document.documentElement.dataset.portfolioMode = mode;
    applyLanguage(language);
    roleSwitch.href = switchHref();
    document.dispatchEvent(new Event('portfolio-modechange'));
}

function finishRoleTransition(session) {
    if (roleTransition !== session) return;
    roleTransition = null;
    session.animations.forEach(effect => effect.cancel());
    document.documentElement.classList.remove('role-changing');
    applyLanguage(language);
}

function transitionRole(session, next, url) {
    const direction = next === 'drone' ? 1 : -1;
    const hero = document.querySelector('.hero');
    const { left, top, width, height } = hero.getBoundingClientRect();
    const controls = [...document.querySelectorAll('.hud-block, .hero-buttons > *, .role-switch, .lang-switch, .scene-nav')];
    const copy = [...document.querySelectorAll('.hero-role [data-i18n], .hero .body-text [data-i18n]')];
    const images = [...hero.querySelectorAll('.hero-bg > div')];
    const incoming = images.find(element => element.classList.contains(`hero-${next}-photo`));
    const outgoing = images.find(element => element !== incoming);
    const together = effects => Promise.allSettled(effects.map(effect => effect.finished));
    const atRest = { opacity: 1, filter: 'blur(0px)', transform: 'none' };

    function animate(element, frames, options) {
        const effect = element.animate(frames, { fill: 'both', ...options });
        session.animations.push(effect);
        return effect;
    }

    function scatter(element, i, entering) {
        const bounds = element.getBoundingClientRect();
        const cx = bounds.left + bounds.width / 2 - (left + width / 2);
        const cy = bounds.top + bounds.height / 2 - (top + height * .47);
        const angle = Math.atan2(cy, cx);
        const distance = Math.min(156, Math.max(70, width * .13));
        const rest = { ...atRest, transform: getComputedStyle(element).transform };
        const x = Math.cos(angle) * distance;
        const y = Math.sin(angle) * distance * .84;
        const gone = { opacity: 0, filter: 'blur(13px)', transform: `translate3d(${x}px,${y}px,0) scale(.94)` };
        return animate(element, entering ? [gone, rest] : [rest, gone], {
            duration: entering ? 605 : 462,
            delay: i % 6 * 19,
            easing: entering ? 'cubic-bezier(.16,.76,.24,1)' : 'cubic-bezier(.47,.07,.66,.32)',
        });
    }

    function exchangeText(element, i, entering) {
        const diffuse = { opacity: 0, filter: 'blur(10px)' };
        const sharp = { opacity: 1, filter: 'blur(0px)' };
        return animate(element, entering ? [diffuse, sharp] : [sharp, diffuse], {
            duration: entering ? 438 : 382,
            delay: (entering ? 95 : 65) + i * 72,
            easing: entering ? 'cubic-bezier(.19,.67,.23,1)' : 'cubic-bezier(.43,.1,.61,1)',
        });
    }

    const camera = { duration: 1290, easing: 'cubic-bezier(.34,.1,.25,1)' };
    function photo(shift, zoom, blur, opacity, offset) {
        return { transform: `translate3d(${shift * direction}%,0,0) scale(${zoom})`, filter: `blur(${blur}px)`, opacity, offset };
    }
    const backgrounds = [
        animate(outgoing, [photo(0,1,0,1,0), photo(-4.2,1.12,8,.9,.48), photo(-9,1.24,14,0,1)], camera),
        animate(incoming, [photo(9,1.24,14,0,0), photo(4.1,1.12,9,.72,.48), photo(0,1,0,1,1)], camera),
    ];
    const leave = [
        ...controls.map((element, i) => scatter(element, i, false)),
        ...copy.map((element, i) => exchangeText(element, i, false)),
    ];

    return together(leave).then(() => {
        if (roleTransition !== session) return;
        history.pushState(null, '', url);
        applyMode(next);
        leave.forEach(effect => effect.cancel());
        const enter = [
            ...controls.map((element, i) => scatter(element, i, true)),
            ...copy.map((element, i) => exchangeText(element, i, true)),
        ];
        return together([...backgrounds, ...enter]);
    });
}

roleSwitch.addEventListener('click', async event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (roleTransition) return;
    const session = { animations: [] };
    roleTransition = session;
    document.documentElement.classList.add('role-changing');
    const next = mode === 'drone' ? 'post' : 'drone';
    const url = switchHref();
    if (next === 'drone') await Promise.race([preloadDrone(), new Promise(resolve => setTimeout(resolve, 200))]);
    if (roleTransition !== session) return;

    if (!reducedMotion.matches && roleSwitch.animate) {
        await transitionRole(session, next, url);
    } else {
        history.pushState(null, '', url);
        applyMode(next);
    }
    finishRoleTransition(session);
});
window.addEventListener('popstate', () => {
    if (roleTransition) finishRoleTransition(roleTransition);
    applyMode(modeFromUrl());
});

const hero = document.querySelector('.hero');
const heroObserver = new IntersectionObserver(([entry]) => {
    hero.classList.toggle('hero-visible', entry.isIntersecting);
});
heroObserver.observe(hero);

for (const [index, bubble] of [...document.querySelectorAll('.hud-block')].entries()) {
    const details = bubble.querySelector('.hud-desc');
    const heading = bubble.querySelector('h3');
    heading.id = 'hud-title-' + index;
    details.id = 'hud-details-' + index;
    bubble.setAttribute('role', 'button');
    bubble.setAttribute('aria-labelledby', heading.id);
    bubble.setAttribute('aria-controls', details.id);
    let pinned = false;
    let hovered = false;
    function syncBubble() {
        const expanded = pinned || hovered;
        bubble.toggleAttribute('data-hud-open', expanded);
        bubble.setAttribute('aria-expanded', String(expanded));
        details.setAttribute('aria-hidden', String(!expanded));
    }
    bubble.addEventListener('pointerenter', event => {
        if (event.pointerType === 'mouse') { hovered = true; syncBubble(); }
    });
    bubble.addEventListener('pointerleave', () => { hovered = false; syncBubble(); });
    bubble.addEventListener('click', () => { pinned = !pinned; syncBubble(); });
    bubble.addEventListener('keydown', event => {
        if (event.key === 'Escape' && pinned) {
            pinned = false;
            hovered = false;
            syncBubble();
        }
        if ((event.key === 'Enter' || event.key === ' ') && !event.defaultPrevented) {
            event.preventDefault();
            pinned = !pinned;
            syncBubble();
        }
    });
    syncBubble();
}

// Magnetic movement is local to the element under the pointer.
const motion = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
for (const element of document.querySelectorAll('.btn-primary, .btn-secondary, .role-switch, .hud-block')) {
    const strength = element.classList.contains('hud-block') ? .09 : .15;
    let frame = 0;
    let point = null;
    let anchor = null;

    function updateMagnet() {
        frame = 0;
        if (!point) return;
        const bounds = anchor ||= element.getBoundingClientRect();
        element.style.setProperty('--magnet-x', `${(point.x - bounds.left - bounds.width / 2) * strength}px`);
        element.style.setProperty('--magnet-y', `${(point.y - bounds.top - bounds.height / 2) * strength}px`);
    }

    element.addEventListener('pointermove', event => {
        if (!motion.matches || event.pointerType !== 'mouse') return;
        point = { x: event.clientX, y: event.clientY };
        if (!frame) frame = requestAnimationFrame(updateMagnet);
    });

    function resetMagnet() {
        point = null;
        anchor = null;
        cancelAnimationFrame(frame);
        frame = 0;
        element.style.removeProperty('--magnet-x');
        element.style.removeProperty('--magnet-y');
    }

    element.addEventListener('pointerleave', resetMagnet);
    element.addEventListener('pointercancel', resetMagnet);
    motion.addEventListener('change', resetMagnet);
    window.addEventListener('resize', resetMagnet);
    document.addEventListener('scroll', resetMagnet, { capture: true, passive: true });
}

for (const dialog of document.querySelectorAll('.more-dialog')) {
    const surface = dialog.querySelector('.dialog-surface');
    const closeButton = dialog.querySelector('.more-close');
    const contents = [...dialog.querySelectorAll('.more-header, .more-card, .contact-links a')];
    const triggers = document.querySelectorAll(`button[aria-controls="${dialog.id}"]`);
    let opener, effects = [], closing = false;
    const landing = document.createElement('span');
    landing.className = 'dialog-landing-label';
    landing.setAttribute('aria-hidden', 'true');
    dialog.append(landing);

    function buttonPose() {
        const bounds = opener.getBoundingClientRect();
        const rect = surface.getBoundingClientRect();
        const sx = bounds.width / rect.width;
        const sy = bounds.height / rect.height;
        const radius = bounds.height / 2;
        return {
            transform: `translate3d(${bounds.left - rect.left}px, ${bounds.top - rect.top}px,0) scale(${sx}, ${sy})`,
            borderRadius: `${radius / sx}px / ${radius / sy}px`,
        };
    }

    function stopEffects() {
        const previous = effects;
        effects = [];
        previous.forEach(effect => effect.cancel());
    }

    function animate(element, frames, options) {
        const effect = element.animate(frames, { fill: 'both', ...options });
        effects.push(effect);
        return effect;
    }

    for (const trigger of triggers) {
        trigger.addEventListener('click', event => {
            if (dialog.open || document.querySelector('.scene-transition')) return;
            opener = trigger;
            dialog.dataset.phase = 'opening';
            dialog.showModal();
            document.documentElement.classList.add('more-open');
            trigger.setAttribute('aria-expanded', 'true');
            if (!reducedMotion.matches && surface.animate) {
                animate(surface, [buttonPose(), { transform: 'none', borderRadius: '24px' }],
                    { duration: 490, easing: 'cubic-bezier(.17,.76,.24,1)' });
                contents.forEach((item, i) => animate(item,
                    [{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }],
                    { delay: 157 + i * 38, duration: 310, easing: 'cubic-bezier(.18,.66,.24,1)' }));
                const opening = effects;
                Promise.allSettled(opening.map(effect => effect.finished)).then(() => {
                    if (effects !== opening || closing || !dialog.open) return;
                    dialog.dataset.phase = 'open';
                    stopEffects();
                });
            } else {
                dialog.dataset.phase = 'open';
            }
            (event.detail ? dialog.querySelector('.more-panel') : closeButton).focus({ preventScroll: true });
        });
    }

    async function close() {
        if (!dialog.open || closing) return;
        closing = true;
        dialog.dataset.phase = 'closing';
        if (!reducedMotion.matches && surface.animate) {
            const computed = getComputedStyle(surface);
            const current = { transform: computed.transform, borderRadius: computed.borderRadius, opacity: 1 };
            const contentPoses = contents.map(item => {
                const style = getComputedStyle(item);
                return { opacity: style.opacity, translate: style.translate };
            });
            stopEffects();
            contents.forEach((item, i) => animate(item, [contentPoses[i], { opacity: 0, translate: '0 7px' }],
                { duration: 116, easing: 'ease-out' }));
            const bounds = opener.getBoundingClientRect();
            const buttonStyle = getComputedStyle(opener);
            landing.textContent = opener.textContent;
            Object.assign(landing.style, {
                left: `${bounds.left}px`, top: `${bounds.top}px`,
                width: `${bounds.width}px`, height: `${bounds.height}px`,
                font: buttonStyle.font, color: buttonStyle.color,
            });
            animate(landing, [{ opacity: 0 }, { opacity: 0, offset: .41 }, { opacity: 1, offset: .77 }, { opacity: 1 }],
                { duration: 310, easing: 'linear' });
            const destination = buttonPose();
            await animate(surface, [current, { ...current, offset: .14 },
                { ...destination, opacity: 0 }],
                { duration: 310, easing: 'cubic-bezier(.35,0,.26,1)' }).finished.catch(() => {});
        }
        dialog.close();
        stopEffects();
        delete dialog.dataset.phase;
        document.documentElement.classList.remove('more-open');
        opener.setAttribute('aria-expanded', 'false');
        opener.focus({ preventScroll: true });
        closing = false;
    }

    closeButton.addEventListener('click', close);
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    dialog.addEventListener('click', event => { if (event.target === dialog) close(); });
}
