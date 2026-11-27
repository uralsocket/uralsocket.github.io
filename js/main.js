const translations = {
    en: {
        'nav.logo':      'Gleb Karavaev.',
        'nav.contact':   'Contact',
        'hero.line1':    'Gleb Karavaev.',
        'hero.line2':    'Full-cycle video editor.',
        'hero.desc':     'I handle the full post-production process, from editing and motion graphics to sound design and color grading.',
        'hero.btn1':     'View projects',
        'hero.btn2':     'Discuss project',

        'portfolio.h2':  'Selected projects',
        'portfolio.hint': 'Drag the canvas · Move across a frame to skim the video',
        'portfolio.keys': 'Use arrow keys on the canvas to move. Tab to a frame and use left or right to skim. Enter plays the video and Escape pauses.',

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

        'footer.cta':    'Discuss project',
        'footer.copy':   '© 2026 Gleb Karavaev. All rights reserved.',
    },
    ru: {
        'nav.logo':      'Глеб Караваев.',
        'nav.contact':   'Контакты',
        'hero.line1':    'Глеб Караваев.',
        'hero.line2':    'Режиссёр монтажа полного цикла.',
        'hero.desc':     'Беру на себя весь постпродакшн: монтаж, моушн-графику, саунд-дизайн и цветокоррекцию.',
        'hero.btn1':     'Смотреть проекты',
        'hero.btn2':     'Обсудить проект',

        'portfolio.h2':  'Избранные проекты',
        'portfolio.hint': 'Перетаскивайте поле · Ведите по кадру для промотки',
        'portfolio.keys': 'Стрелки перемещают поле. Tab выбирает кадр, стрелки влево и вправо проматывают. Enter запускает видео, Escape ставит на паузу.',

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
