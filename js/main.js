document.addEventListener("DOMContentLoaded", () => {

    // ============================================================
    // LANG SWITCH — i18n система
    // ============================================================
    const translations = {
        en: {
            'nav.logo':      'Gleb Karavaev.',
            'hero.line1':    'Gleb Karavaev.',
            'hero.line2':    'Full-cycle video editor.',
            'hero.desc':     'I take on the entire project assembly: editing, motion graphics, sound design, and color grading. You provide the footage and vision—I deliver the final product. I work with production teams and clients, saving you from sleepless nights.',
            'hero.btn1':     'View projects',
            'hero.btn2':     'Discuss project',

            'portfolio.h2':  'Selected projects',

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
            'hero.line1':    'Глеб Караваев.',
            'hero.line2':    'Режиссёр монтажа полного цикла.',
            'hero.desc':     'Беру на себя всю сборку проекта: монтаж, графику, саунд-дизайн и цвет. С вас исходники и видение — с меня готовый продукт. Работаю с коллегами и клиентами, избавляя вас от бессонных ночей.',
            'hero.btn1':     'Смотреть проекты',
            'hero.btn2':     'Обсудить проект',

            'portfolio.h2':  'Избранные проекты',

            'hud.top.h3':    '10 лет опыта',
            'hud.top.p':     'Работаю в производстве видео 10 лет. Вырос из оператора и ушел в монтаж — отлично знаю весь пайплайн изнутри.',
            'hud.lt.h3':     'AI Integration',
            'hud.lt.p':      'Внедряю ИИ в работу с 2022 года. Использую актуальные модели и точно понимаю, какой инструмент уместен в конкретной ситуации.',
            'hud.lb.h3':     'Бэкграунд',
            'hud.lb.p':      'Не заканчивал ВГИК. Вырос на самообучении, опыте площадки и работе с сильными командами. Сразу применяю новые знания на практике.',
            'hud.rt.h3':     'Работа с правками',
            'hud.rt.p':      'Конструктивно воспринимаю комментарии, аргументирую свои решения и сохраняю спокойствие на сложных проектах.',
            'hud.rb.h3':     'Без выгорания',
            'hud.rb.p':      'Живу жизнь, умею перезагружаться между проектами и не схожу с ума от работы. Мое участие в проекте гарантирует 100% отдачу.',
            
            'footer.cta':    'Обсудить проект',
            'footer.copy':   '© 2026 Глеб Каравaев. Все права защищены.',
        }
    };

    const savedLang = localStorage.getItem('lang');
    const browserLang = navigator.language?.startsWith('ru') ? 'ru' : 'en';
    let currentLang = savedLang || browserLang;

    function applyLang(lang) {
        const t = translations[lang];
        if (!t) return;
        const titleEl = document.querySelector('title');
        if (titleEl) titleEl.textContent = titleEl.getAttribute(`data-i18n-title-${lang}`) || titleEl.textContent;
        document.querySelectorAll('[data-i18n]').forEach(el => {
            const key = el.dataset.i18n;
            if (t[key] !== undefined) el.textContent = t[key];
        });
        document.querySelectorAll('.hero-line-content').forEach(el => {
            const key = el.dataset.i18n;
            if (t[key] !== undefined) el.textContent = t[key];
            if (el.style.clipPath && el.style.clipPath !== 'inset(0 100% 0 0)') {
                el.style.clipPath = 'inset(0 0% 0 0)';
            }
        });
        document.querySelectorAll('.lang-opt').forEach(opt => {
            opt.classList.toggle('active', opt.dataset.lang === lang);
            opt.setAttribute('aria-pressed', String(opt.dataset.lang === lang));
        });
        document.documentElement.lang = lang;
        currentLang = lang;
        localStorage.setItem('lang', lang);
        document.dispatchEvent(new Event('portfolio-languagechange'));
    }

    applyLang(currentLang);

    document.getElementById('lang-switch')?.querySelectorAll('.lang-opt').forEach(opt => {
        opt.addEventListener('click', () => {
            if (opt.dataset.lang !== currentLang) applyLang(opt.dataset.lang);
        });
    });

    // ============================================================
    // CUSTOM CURSOR
    // ============================================================
    const cursorDot  = document.querySelector('.cursor-dot');
    const cursorRing = document.querySelector('.cursor-ring');
    const isTouch = window.matchMedia('(hover: none)').matches;

    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

    let ringX = -200, ringY = -200;
    let rawMouseX = -200, rawMouseY = -200;

    const CURSOR_HOVER_SEL = 'a, button, .hud-block, [data-cursor-hover]';

    if (!isTouch) {
        document.addEventListener('mousemove', e => {
            rawMouseX = e.clientX;
            rawMouseY = e.clientY;
            document.body.classList.remove('cursor-out');
        }, { passive: true });
        document.addEventListener('mouseleave', () => document.body.classList.add('cursor-out'));
        document.addEventListener('mouseenter', () => document.body.classList.remove('cursor-out'));
        document.addEventListener('mousedown', () => document.body.classList.add('cursor-click'));
        document.addEventListener('mouseup',   () => document.body.classList.remove('cursor-click'));
    }

    let pageScrolling = false, pageScrollTimer;
    let mouseX = -2000, mouseY = -2000;

    document.addEventListener('mousemove', e => {
        mouseX = e.clientX;
        mouseY = e.clientY;
        rawMouseX = mouseX; rawMouseY = mouseY;
    }, { passive: true });

    window.addEventListener('scroll', () => {
        pageScrolling = true;
        clearTimeout(pageScrollTimer);
        pageScrollTimer = setTimeout(() => { pageScrolling = false; }, 80);
    }, { passive: true });

    // Все элементы текста со свечением
    const glowEls = Array.from(document.querySelectorAll('.glow-text, .hero-line-content, .body-text'));

    // --- Observer проявления ---
    const revealObs = new IntersectionObserver((entries, obs) => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add('revealed');
            obs.unobserve(entry.target);
        });
    }, { threshold: 0.12 });

    document.querySelectorAll('.fade-in-desc, .reveal').forEach(el => {
        if (!el.closest('.hero')) revealObs.observe(el);
    });

    // --- Hero Анимация ---
    function revealHeroDesc() {
        document.querySelectorAll('.hero .fade-in-desc').forEach(el => el.classList.add('revealed'));
    }

    const typeContainer = document.querySelector('.type-animate');
    if (typeContainer && !reducedMotion.matches) {
        requestAnimationFrame(() => requestAnimationFrame(runTyping));
    } else {
        document.querySelectorAll('.hero-line-content').forEach(el => el.style.clipPath = 'none');
        revealHeroDesc();
    }

    async function runTyping() {
        const tc = document.querySelector('.type-animate');
        if (!tc) { revealHeroDesc(); return; }
        const cursor = tc.querySelector('.type-cursor');
        const lines = Array.from(tc.querySelectorAll('.hero-line-wrapper'));
        if (!lines.length) { revealHeroDesc(); return; }

        await delay(300);

        cursor.style.display = 'block';
        cursor.style.top = `${lines[0].offsetTop}px`;
        cursor.style.left = `${lines[0].offsetLeft}px`;
        cursor.style.height = `${lines[0].offsetHeight}px`;

        await animEl(cursor, [
            { opacity: 0, transform: 'scaleY(0.08)', borderRadius: '50%' },
            { opacity: 1, transform: 'scaleY(0.08)', borderRadius: '50%' },
            { opacity: 1, transform: 'scaleY(0.88)', borderRadius: '2px' }
        ], 280, 'ease-out');

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const content = line.querySelector('.hero-line-content');
            const lineW = content.offsetWidth;
            const dur = Math.max(520, lineW * 1.2);

            await Promise.all([
                animEl(content, [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)' }], dur, 'ease-in-out'),
                animEl(cursor, [{ transform: 'translateX(0px) scaleY(0.88)' }, { transform: `translateX(${lineW}px) scaleY(0.88)` }], dur, 'ease-in-out')
            ]);

            if (i < lines.length - 1) {
                await animEl(cursor, [
                    { transform: `translateX(${lineW}px) scaleY(0.88)`, borderRadius: '2px' },
                    { transform: `translateX(${lineW}px) scaleY(0.08)`, borderRadius: '50%' }
                ], 150, 'ease-in');

                const nxt = lines[i + 1];
                const offX = (line.offsetLeft + lineW) - nxt.offsetLeft;
                const offY = line.offsetTop - nxt.offsetTop;

                cursor.style.top = `${nxt.offsetTop}px`;
                cursor.style.left = `${nxt.offsetLeft}px`;
                cursor.style.height = `${nxt.offsetHeight}px`;

                await animEl(cursor, [
                    { transform: `translate(${offX}px, ${offY}px) scaleY(0.08)`, borderRadius: '50%' },
                    { transform: 'translate(0px, 0px) scaleY(0.08)', borderRadius: '50%' }
                ], 300, 'cubic-bezier(0.22,1,0.36,1)');

                await animEl(cursor, [
                    { transform: 'translateX(0px) scaleY(0.08)', borderRadius: '50%' },
                    { transform: 'translateX(0px) scaleY(0.88)', borderRadius: '2px' }
                ], 150, 'ease-out');
            }
        }

        const lastW = lines[lines.length - 1].querySelector('.hero-line-content').offsetWidth;
        await animEl(cursor, [
            { transform: `translateX(${lastW}px) scaleY(0.88)`, opacity: 1, borderRadius: '2px' },
            { transform: `translateX(${lastW}px) scaleY(0.08)`, opacity: 1, borderRadius: '50%', offset: 0.5 },
            { transform: `translateX(${lastW}px) scaleY(0.08)`, opacity: 0, borderRadius: '50%' }
        ], 280, 'ease-in');

        cursor.style.display = 'none';
        revealHeroDesc();
    }

    function animEl(el, kf, dur, easing) {
        return el.animate(kf, { duration: dur, fill: 'forwards', easing }).finished;
    }
    function delay(ms) { return new Promise(r => setTimeout(r, ms)); }

    // --- Magnetic Buttons cache ---
    const magneticBtns = Array.from(document.querySelectorAll('.magnetic-btn'));
    const btnMagState = magneticBtns.map(() => ({ cx: 0, cy: 0, clicked: false }));

    // --- HUD ---
    const portraitContainer = document.getElementById('portrait-container');
    const hudBlocks = Array.from(document.querySelectorAll('.hud-block'));
    
    const hudStates = hudBlocks.map(() => ({
        levPhaseX: Math.random() * Math.PI * 2, levPhaseY: Math.random() * Math.PI * 2 + Math.PI,
        levFreqX: 0.50 + Math.random() * 0.30, levFreqY: 0.42 + Math.random() * 0.28,
        levAmpX: 5 + Math.random() * 5, levAmpY: 4 + Math.random() * 5,
        curLevX: 0, curLevY: 0, curMagX: 0, curMagY: 0, curScale: 1, isHovered: false,
    }));

    let portMagX = 0, portMagY = 0;

    hudBlocks.forEach((block, i) => {
        block.addEventListener('mouseenter', () => hudStates[i].isHovered = true);
        block.addEventListener('mouseleave', () => hudStates[i].isHovered = false);
    });

    magneticBtns.forEach((btn, i) => {
        btn.addEventListener('mousedown', () => { btnMagState[i].clicked = true; });
        btn.addEventListener('mouseup',   () => setTimeout(() => { btnMagState[i].clicked = false; }, 70));
        btn.addEventListener('mouseleave',() => setTimeout(() => { btnMagState[i].clicked = false; }, 70));
    });

    function renderLoop(now) {
        const t = now * 0.001;  
        const isPortraitMode = window.innerHeight > window.innerWidth * 0.9;

        // ---- Custom Cursor ----
        if (!isTouch && cursorDot && cursorRing) {
            cursorDot.style.transform = `translate(calc(${rawMouseX}px - 50%), calc(${rawMouseY}px - 50%))`;
            ringX += (rawMouseX - ringX) * 0.13;
            ringY += (rawMouseY - ringY) * 0.13;
            cursorRing.style.transform = `translate(calc(${ringX.toFixed(2)}px - 50%), calc(${ringY.toFixed(2)}px - 50%))`;
            const hovered = document.elementFromPoint(rawMouseX, rawMouseY);
            const isHovering = hovered ? hovered.closest(CURSOR_HOVER_SEL) !== null : false;
            document.body.classList.toggle('cursor-hover', isHovering);
        }

        // Halation Update
        if (!pageScrolling) {
            glowEls.forEach(el => {
                const r = el.getBoundingClientRect();
                el.style.setProperty('--mouse-x', `${mouseX - r.left}px`);
                el.style.setProperty('--mouse-y', `${mouseY - r.top}px`);
            });
        }

        // Magnetic Buttons — physics lerp
        magneticBtns.forEach((btn, i) => {
            const st = btnMagState[i];
            const r = btn.getBoundingClientRect();
            const inside = mouseX >= r.left && mouseX <= r.right && mouseY >= r.top && mouseY <= r.bottom;
            let tgtX = 0, tgtY = 0;
            if (inside && !pageScrolling) {
                tgtX = (mouseX - (r.left + r.width  / 2)) * 0.15;
                tgtY = (mouseY - (r.top  + r.height / 2)) * 0.15;
            }
            st.cx += (tgtX - st.cx) * (inside ? 0.14 : 0.07);
            st.cy += (tgtY - st.cy) * (inside ? 0.14 : 0.07);
            const scale = st.clicked ? 0.93 : 1;
            btn.style.transform = `translate3d(${st.cx.toFixed(2)}px, ${st.cy.toFixed(2)}px, 0)${scale !== 1 ? ' scale(0.93)' : ''}`;
        });

        // HUD Physics
        if (!isPortraitMode && !reducedMotion.matches) {
            if (portraitContainer && !pageScrolling) {
                const pr = portraitContainer.getBoundingClientRect();
                const inside = mouseX >= pr.left && mouseX <= pr.right && mouseY >= pr.top && mouseY <= pr.bottom;
                const tgtX = inside ? (mouseX - (pr.left + pr.width / 2)) * 0.06 : 0;
                const tgtY = inside ? (mouseY - (pr.top + pr.height / 2)) * 0.06 : 0;
                portMagX += (tgtX - portMagX) * 0.07;
                portMagY += (tgtY - portMagY) * 0.07;
                portraitContainer.style.transform = `translate3d(${portMagX}px, ${portMagY}px, 0)`;
            }

            hudBlocks.forEach((block, i) => {
                const st = hudStates[i];
                const tgtLevX = st.isHovered ? 0 : Math.sin(t * st.levFreqX * Math.PI * 2 + st.levPhaseX) * st.levAmpX;
                const tgtLevY = st.isHovered ? 0 : Math.sin(t * st.levFreqY * Math.PI * 2 + st.levPhaseY) * st.levAmpY;
                const lf = st.isHovered ? 0.06 : 0.016;
                
                st.curLevX += (tgtLevX - st.curLevX) * lf;
                st.curLevY += (tgtLevY - st.curLevY) * lf;

                let tgtMX = 0, tgtMY = 0;
                if (st.isHovered && !pageScrolling) {
                    const r = block.getBoundingClientRect();
                    tgtMX = (mouseX - (r.left + r.width / 2)) * 0.09;
                    tgtMY = (mouseY - (r.top + r.height / 2)) * 0.09;
                }
                st.curMagX += (tgtMX - st.curMagX) * 0.09;
                st.curMagY += (tgtMY - st.curMagY) * 0.09;

                const tgtScale = st.isHovered ? 1.4 : 1.0;
                st.curScale += (tgtScale - st.curScale) * 0.06;

                const tx = st.curLevX + st.curMagX;
                const ty = st.curLevY + st.curMagY;
                block.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${st.curScale.toFixed(4)})`;
            });
        } else {
            if (portraitContainer) portraitContainer.style.transform = 'none';
        }

        requestAnimationFrame(renderLoop);
    }

    requestAnimationFrame(renderLoop);
});
