(() => {
    const prefix = '/site-preview';
    const preview = location.pathname.startsWith(prefix + '/');
    const file = new URL(document.currentScript.src);
    const assetRoot = new URL('../', file);
    const page = location.pathname.slice(preview ? prefix.length : 0).replace(/index\.html$/, '');
    const portfolio = page === '/';
    const root = document.documentElement;
    const edits = new Map();
    let editorMode = false;
    let selected;
    let hovered;
    let openBubble;
    let pending = false;
    const rendered = new Map();

    function locale(element) {
        const section = element.closest('[lang], [data-language-content]');
        const language = section?.lang || section?.dataset.languageContent || root.lang;
        return language.toLowerCase().startsWith('ru') ? 'ru' : 'en';
    }

    function identify(element) {
        const parts = [];
        while (element && element !== document.body) {
            if (/^[a-z][\w-]*$/i.test(element.id) && document.getElementById(element.id) === element) {
                return ['#' + element.id, ...parts].join(' > ');
            }
            const tag = element.localName;
            if (!/^[a-z][a-z0-9-]*$/.test(tag)) return null;
            let index = 1;
            for (let sibling = element.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
                if (sibling.localName === tag) index++;
            }
            parts.unshift(`${tag}:nth-of-type(${index})`);
            element = element.parentElement;
        }
        return element ? ['body', ...parts].join(' > ') : null;
    }

    function fingerprint(value) {
        let hash = 2166136261;
        for (let index = 0; index < value.length; index++) hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
        return (hash >>> 0).toString(36);
    }

    function read(node, property) {
        return property === 'src' ? node.getAttribute('src') || '' : node.nodeValue;
    }

    function write(node, property, value) {
        if (read(node, property) === value) return;
        if (property === 'src') node.setAttribute('src', value);
        else node.nodeValue = value;
    }

    function sourceOf(node, property, value) {
        const last = rendered.get(node);
        return last?.property === property && last.value === value ? last.base : value;
    }

    function targetFor(key) {
        const [language, type, locator, position] = key.split('|');
        if (type === 'copy' || type === 'background') return null;
        let element;
        try { element = type === 'title' ? document.querySelector('title') : document.querySelector(locator); }
        catch { return null; }
        if (!element || locale(element) !== language) return null;
        if (type === 'title' && portfolio && locator !== root.dataset.portfolioMode) return null;
        if (type === 'image' && element instanceof HTMLImageElement) return { node: element, property: 'src' };
        const node = element.childNodes[Number(position)];
        return (type === 'text' || type === 'title') && node?.nodeType === Node.TEXT_NODE ? { node, property: 'text' } : null;
    }

    function imageURL(value) {
        if (/^assets\/site-images\/[a-f0-9]{24}\.webp$/.test(value)) return new URL(value, assetRoot).href;
        return preview && value.startsWith('blob:') ? value : null;
    }

    function titleField() {
        const title = document.querySelector('title')?.firstChild;
        if (!title || title.nodeType !== Node.TEXT_NODE) return null;
        const base = sourceOf(title, 'text', title.nodeValue);
        const language = locale(root);
        const profile = portfolio ? root.dataset.portfolioMode : 'page';
        return { key: `${language}|title|${profile}|0|${fingerprint(base)}`, kind: 'text', base,
            value: title.nodeValue, label: 'Заголовок вкладки' };
    }

    function copyValue(lang, profile, name) {
        const key = `${lang}|copy|${profile}|${name}`;
        const entry = edits.get(key);
        return entry?.kind === 'text' && !entry.reset ? entry.value : undefined;
    }

    function paintBackgrounds() {
        const lang = locale(root);
        for (const element of document.querySelectorAll('[data-content-image]')) {
            const slot = element.dataset.contentImage;
            const entry = edits.get(`${lang}|background|${slot}`);
            const property = '--content-' + slot;
            const src = entry?.kind === 'image' && !entry.reset ? imageURL(entry.value) : null;
            const value = src ? `url("${src}")` : '';
            const host = slot === 'drone-tall' ? document.querySelector('.hero-drone-photo') : element;
            if (host.style.getPropertyValue(property) !== value) host.style.setProperty(property, value);
        }
    }

    function repaint() {
        pending = false;
        paintBackgrounds();
        for (const [node, previous] of rendered) {
            if (node.isConnected && edits.has(previous.key) && targetFor(previous.key)?.node === node) continue;
            const { property, base, value } = previous;
            if (node.isConnected && read(node, property) === value) write(node, property, base);
            rendered.delete(node);
        }
        for (const [key, entry] of edits) {
            const target = targetFor(key);
            if (!target) continue;
            const { node, property } = target;
            if (sourceOf(node, property, read(node, property)) !== entry.base) continue;
            if (entry.kind !== (property === 'src' ? 'image' : 'text')) continue;
            const value = entry.reset ? entry.base : entry.kind === 'image' ? imageURL(entry.value) : entry.value;
            if (value === null) continue;
            rendered.set(node, { key, property, base: entry.base, value });
            write(node, property, value);
        }
    }

    function sync(entries) {
        edits.clear();
        for (const [key, entry] of Object.entries(entries)) edits.set(key, entry);
        if (portfolio) document.dispatchEvent(new Event('portfolio-content-change'));
        repaint();
        if (preview) updateOutlines();
    }

    window.glebCopyOverride = copyValue;

    const changes = new MutationObserver(() => {
        if ((!edits.size && !preview) || pending) return;
        pending = true;
        queueMicrotask(repaint);
    });
    changes.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true,
        attributeFilter: ['lang', 'src', 'hidden'] });
    changes.observe(root, { attributes: true, attributeFilter: ['lang', 'data-portfolio-mode'] });
    const title = document.querySelector('title');
    if (title) changes.observe(title, { childList: true, characterData: true, subtree: true });

    function backgroundFields() {
        const language = locale(root);
        const list = [];
        const labels = {
            'post-photo': 'Фото постпродакшна',
            'drone-wide': 'Фото аэросъёмки · широкое',
            'drone-tall': 'Фото аэросъёмки · вертикальное',
            'life-cover': 'Обложка «Календаря жизни»',
            'ytmp4-cover': 'Обложка ytmp4',
        };
        for (const element of document.querySelectorAll('[data-content-image]')) {
            const slot = element.dataset.contentImage;
            const key = `${language}|background|${slot}`;
            const base = element.dataset.contentOriginal || '';
            const entry = edits.get(key);
            list.push({ key, kind: 'image', base, value: entry?.reset ? base : entry?.value || base,
                label: labels[slot] || 'Изображение', url: entry && !entry.reset ? imageURL(entry.value) : base && new URL(base, assetRoot).href });
        }
        return list;
    }

    function localizedField(element, label = 'Текст') {
        if (!element) return null;
        const name = element.dataset.i18n;
        const language = locale(element);
        const source = window.glebPortfolioCopy?.(language, name);
        if (!source?.value) return null;
        return { key: `${language}|copy|${source.profile}|${name}`,
            kind: 'text', base: source.value, value: element.textContent, label };
    }

    function editBubble(bubble) {
        if (openBubble === bubble) return;
        if (openBubble) delete openBubble.dataset.editorBubbleOpen;
        openBubble = bubble;
        if (bubble) bubble.dataset.editorBubbleOpen = '';
    }

    function hit(event, showChoices) {
        const element = event.target instanceof Element ? event.target : event.target.parentElement;
        if (!element || element.closest('[data-editor-outline]')) return null;
        if (element.closest('.lang-switch, [data-language], [data-policy-language], .more-close, .scene-nav, .role-switch')) return null;
        const project = element.closest('.project-card[data-id]');
        if (project) return { element: project, project: project.dataset.id };
        const specialImage = element.closest('[data-content-image]');
        if (specialImage) return { element: specialImage, field: backgroundFields().find(item => item.key.endsWith('|' + specialImage.dataset.contentImage)) };
        const bubble = portfolio && element.closest('.hud-block');
        if (bubble) {
            const heading = bubble.querySelector('h3[data-i18n]');
            const description = bubble.querySelector('.hud-desc p[data-i18n]');
            const fields = [localizedField(heading, 'Заголовок'), localizedField(description, 'Описание')];
            if (fields.some(field => !field)) return null;
            const clicked = element.closest('[data-i18n]');
            const index = clicked === heading ? 0 : 1;
            return { element: showChoices ? (index === 0 ? heading : description) : bubble,
                field: fields[index], choices: fields, bubble };
        }
        const localized = portfolio && element.closest('[data-i18n]');
        if (localized) {
            const field = localizedField(localized);
            return field ? { element: localized, field } : null;
        }
        if (element instanceof HTMLImageElement) {
            const lang = locale(element);
            const locator = identify(element);
            if (!locator) return null;
            const src = element.getAttribute('src') || '';
            const base = sourceOf(element, 'src', src);
            return { element, field: { key: `${lang}|image|${locator}|0|${fingerprint(base)}`,
                kind: 'image', base, value: src, url: element.src, label: element.alt || 'Изображение' } };
        }
        let owner = element;
        let parts = [];
        while (owner && owner !== document.body && !owner.closest('script, style, svg, canvas, video, input, textarea, select, [contenteditable]')) {
            parts = [...owner.childNodes].flatMap((node, position) => {
                if (node.nodeType !== Node.TEXT_NODE || !sourceOf(node, 'text', node.nodeValue).trim()) return [];
                return [{ node, position }];
            });
            if (parts.length) break;
            owner = owner.parentElement;
        }
        if (!parts.length) return null;
        const locator = identify(owner);
        if (!locator) return null;
        const lang = locale(owner);
        const fields = parts.map(({ node, position }) => {
            const base = sourceOf(node, 'text', node.nodeValue);
            return { key: `${lang}|text|${locator}|${position}|${fingerprint(base)}`,
                kind: 'text', base, value: node.nodeValue, label: 'Текст' };
        });
        return { element: owner, field: fields[0], choices: showChoices && fields.length > 1 ? fields : undefined };
    }

    function setMode(edit) {
        editorMode = edit;
        root.toggleAttribute('data-preview-editing', edit);
        if (!edit) { selected = null; hovered = null; editBubble(null); }
        updateOutlines();
    }

    function updateOutlines() {
        for (const [name, element] of [['hover', hovered], ['selected', selected]]) {
            const marker = document.querySelector(`[data-editor-outline="${name}"]`);
            if (!marker) continue;
            const bounds = element?.isConnected && element.getBoundingClientRect();
            marker.hidden = !(editorMode && bounds && bounds.width && bounds.height);
            if (marker.hidden) continue;
            // The outline lives in the active dialog's top layer when applicable.
            const container = element.closest('dialog[open]') || document.body;
            if (marker.parentElement !== container) container.append(marker);
            Object.assign(marker.style, { left: bounds.left + 'px', top: bounds.top + 'px',
                width: bounds.width + 'px', height: bounds.height + 'px' });
        }
    }

    if (preview) {
        const style = document.createElement('style');
        style.textContent = '[data-editor-outline]{position:fixed;z-index:2147483647;pointer-events:none;border:1px solid #d8efb5;border-radius:3px;box-shadow:0 0 0 2px #10130fc9;margin:0;padding:0;box-sizing:border-box}[data-editor-outline="selected"]{border-width:2px}[data-editor-outline][hidden]{display:none!important}';
        if (portfolio) style.textContent += `
            [data-preview-editing] .hud-block {
                animation: none; transform: none; scale: 1;
            }
            [data-preview-editing] .hud-block:not([data-editor-bubble-open]) .hud-desc {
                grid-template-rows: 0fr; margin-top: 0;
            }
            [data-preview-editing] .hud-block:not([data-editor-bubble-open]) .hud-desc p { opacity: 0; }
            [data-preview-editing] .hud-block h3,
            [data-preview-editing] .hud-block .hud-desc p { pointer-events: auto; cursor: text; }
            [data-preview-editing] .hud-block[data-editor-bubble-open] { z-index: 3; }
            [data-preview-editing] .hud-block[data-editor-bubble-open] .hud-desc {
                display: grid; grid-template-rows: 1fr; margin-top: 8px; transition: none;
            }
            [data-preview-editing] .hud-block[data-editor-bubble-open] .hud-desc p {
                opacity: 1; transition: none;
            }
        `;
        document.head.append(style);
        for (const name of ['hover', 'selected']) {
            const marker = document.createElement('div');
            marker.dataset.editorOutline = name;
            marker.setAttribute('aria-hidden', 'true');
            marker.hidden = true;
            document.body.append(marker);
        }
        window.glebPreview = {
            page, sync, setMode, backgroundFields, titleField,
            selectLanguage(language) {
                if (locale(root) === language) return;
                document.querySelector(`[data-lang="${language}"], button[data-language="${language}"], [data-policy-language="${language}"]`)?.click();
            },
            canTranslate: !!document.querySelector('[data-lang="en"], button[data-language="en"], [data-policy-language="en"]'),
            currentLanguage: () => locale(root),
        };
        document.addEventListener('pointermove', event => {
            if (!editorMode) return;
            hovered = hit(event)?.element || null;
            updateOutlines();
        });
        document.addEventListener('click', event => {
            const link = event.target.closest('a[href]');
            const href = link?.getAttribute('href');
            const target = editorMode && hit(event, true);
            if (target) {
                event.preventDefault();
                event.stopImmediatePropagation();
                const { element, bubble, ...info } = target;
                editBubble(bubble || null);
                selected = element;
                updateOutlines();
                parent.postMessage({ glebPreview: 'selected', ...info }, location.origin);
            } else if (link && href && !href.startsWith('#') && !link.classList.contains('role-switch')) {
                event.preventDefault();
                const url = new URL(link.href);
                if (url.origin === location.origin) {
                    parent.postMessage({ glebPreview: 'navigate', path: url.pathname.replace(/^\/site-preview/, '') }, location.origin);
                }
            }
        }, true);
        document.addEventListener('keydown', event => {
            if (!editorMode || !['Enter', ' '].includes(event.key) || !event.target.matches('.hud-block')) return;
            event.preventDefault();
            event.target.click();
        });
        root.addEventListener('click', event => {
            if (event.target.closest('[data-lang], [data-language], [data-policy-language]')) {
                parent.postMessage({ glebPreview: 'language', language: locale(root) }, location.origin);
            }
        });
        window.addEventListener('resize', updateOutlines);
        window.addEventListener('scroll', updateOutlines, true);
        root.addEventListener('pointerleave', () => { hovered = null; updateOutlines(); });
    } else {
        function preventMediaSave(event) {
            if (event.target instanceof Element && event.target.closest('img, video, .project-card')) {
                event.preventDefault();
            }
        }
        document.addEventListener('contextmenu', preventMediaSave);
        document.addEventListener('dragstart', preventMediaSave);

        fetch(new URL('assets/site-content.json', assetRoot), { cache: 'no-cache' }).then(response => response.ok ? response.json() : null)
            .then(result => {
                const data = result?.[page] || {};
                if (Object.keys(data).length) sync(data);
            }).catch(() => {});
    }
})();
