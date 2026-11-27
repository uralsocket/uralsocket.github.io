const translations = {
    en: {
        'scene.navigation': 'Sections',
        'scene.intro': 'Introduction',
        'scene.work': 'Projects',
        'scene.contact': 'Contact',
        'hero.line1':    'Gleb Karavaev.',
        'hero.line2':    'Full-cycle video editor.',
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
        'footer.cta':    'Discuss project',
        'footer.copy':   '© 2026 Gleb Karavaev. All rights reserved.',
    },
    ru: {
        'scene.navigation': 'Разделы',
        'scene.intro': 'Вступление',
        'scene.work': 'Работы',
        'scene.contact': 'Контакты',
        'hero.line1':    'Глеб Караваев.',
        'hero.line2':    'Режиссёр монтажа полного цикла.',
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
        'footer.cta':    'Обсудить проект',
        'footer.copy':   '© 2026 Глеб Караваев. Все права защищены.',
    }
};

const languageButtons = document.querySelectorAll('.lang-opt');
function applyLanguage(lang) {
    const copy = translations[lang];
    document.documentElement.lang = lang;
    document.title = document.querySelector('title').getAttribute(`data-i18n-title-${lang}`);
    for (const element of document.querySelectorAll('[data-i18n]')) {
        element.textContent = copy[element.dataset.i18n];
    }
    for (const element of document.querySelectorAll('[data-i18n-label]')) {
        element.setAttribute('aria-label', copy[element.dataset.i18nLabel]);
    }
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
applyLanguage(language);
for (const button of languageButtons) {
    button.addEventListener('click', () => applyLanguage(button.dataset.lang));
}

const hero = document.querySelector('.hero');
const heroObserver = new IntersectionObserver(([entry]) => {
    hero.classList.toggle('hero-visible', entry.isIntersecting);
});
heroObserver.observe(hero);

// Magnetic movement is local to the element under the pointer.
const motion = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
for (const element of document.querySelectorAll('.btn-primary, .btn-secondary, .hud-block')) {
    const strength = element.classList.contains('hud-block') ? .09 : .15;
    let frame = 0;
    let point = null;

    function updateMagnet() {
        frame = 0;
        if (!point) return;
        const bounds = element.getBoundingClientRect();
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
        cancelAnimationFrame(frame);
        frame = 0;
        element.style.removeProperty('--magnet-x');
        element.style.removeProperty('--magnet-y');
    }

    element.addEventListener('pointerleave', resetMagnet);
    element.addEventListener('pointercancel', resetMagnet);
    motion.addEventListener('change', resetMagnet);
}

const moreTrigger = document.getElementById('more-trigger');
const moreDialog = document.getElementById('more-projects');
const morePanel = moreDialog.querySelector('.more-panel');
const moreClose = moreDialog.querySelector('.more-close');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let moreAnimation;
let closingMore = false;
let sourceButton;

function buttonPose(buttonBounds) {
    const panel = morePanel.getBoundingClientRect();
    return {
        transform: `translate3d(${buttonBounds.left - panel.left}px, ${buttonBounds.top - panel.top}px, 0) scale(${buttonBounds.width / panel.width}, ${buttonBounds.height / panel.height})`,
        borderRadius: '44px',
    };
}

moreTrigger.addEventListener('click', () => {
    if (moreDialog.open) return;
    sourceButton = moreTrigger.getBoundingClientRect();
    moreDialog.showModal();
    document.documentElement.classList.add('more-open');
    moreTrigger.setAttribute('aria-expanded', 'true');
    if (!reducedMotion.matches) {
        moreAnimation = morePanel.animate([buttonPose(sourceButton), { transform: 'none', borderRadius: '24px' }],
            { duration: 440, easing: 'cubic-bezier(.16,1,.3,1)' });
    }
    moreClose.focus({ preventScroll: true });
});

async function closeMore() {
    if (!moreDialog.open || closingMore) return;
    closingMore = true;
    if (!reducedMotion.matches) {
        const current = getComputedStyle(morePanel).transform;
        moreAnimation?.cancel();
        moreAnimation = morePanel.animate([{ transform: current }, buttonPose(sourceButton)],
            { duration: 245, easing: 'cubic-bezier(.4,0,.36,1)', fill: 'forwards' });
        await moreAnimation.finished.catch(() => {});
    }
    moreDialog.close();
    moreAnimation?.cancel();
    document.documentElement.classList.remove('more-open');
    moreTrigger.setAttribute('aria-expanded', 'false');
    moreTrigger.focus({ preventScroll: true });
    closingMore = false;
}

moreClose.addEventListener('click', closeMore);
moreDialog.addEventListener('cancel', event => {
    event.preventDefault();
    closeMore();
});
moreDialog.addEventListener('click', event => {
    if (event.target === moreDialog) closeMore();
});
