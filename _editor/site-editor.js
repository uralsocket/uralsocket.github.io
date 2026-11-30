export function createSiteEditor({ api, status, operation, openProject }) {
    const $ = id => document.getElementById(id);
    const frame = $('site-preview');
    const pageSelect = $('site-page');
    const section = $('site-section');
    const language = $('site-language');
    const backgrounds = $('site-backgrounds');
    const text = $('site-text');
    const image = $('site-image');
    const draft = new Map();
    let content;
    let field;
    let choices = [];
    let navigating = false;
    let requestedLanguage = language.value;
    const preview = () => frame.contentWindow?.glebPreview;
    const currentPage = () => new URL(pageSelect.value, location.origin).pathname;
    const fieldID = entry => entry.page + ' ' + entry.key;

    function findEntries() {
        const page = currentPage();
        const entries = { ...content?.[page] };
        for (const change of draft.values()) {
            if (change.page === page) entries[change.key] = { ...change, value: change.url || change.value };
        }
        return entries;
    }

    function updateBackgrounds() {
        const available = preview()?.backgroundFields() || [];
        $('site-backgrounds-field').hidden = !available.length;
        backgrounds.replaceChildren(new Option('Выбрать изображение', ''), ...available.map(item => new Option(item.label, item.key)));
    }

    function refresh() {
        preview()?.sync(findEntries());
        updateBackgrounds();
        $('site-save').disabled = !draft.size;
        $('site-reset').hidden = !field || !Object.hasOwn(findEntries(), field.key);
    }

    function selectField(item, options = []) {
        field = item ? { ...item, page: currentPage() } : null;
        const entries = findEntries();
        choices = options;
        $('site-choices-field').hidden = choices.length < 2;
        $('site-choices').replaceChildren(...choices.map(option => new Option(option.label === 'Текст' ? option.value.trim().slice(0, 75) : option.label, option.key)));
        if (field) $('site-choices').value = field.key;
        $('site-text-field').hidden = field?.kind !== 'text';
        $('site-image-field').hidden = field?.kind !== 'image';
        $('site-reset').hidden = !field || !Object.hasOwn(findEntries(), field.key);
        image.value = '';
        const entry = field && entries[field.key];
        text.value = field?.kind === 'text' ? (entry?.reset ? field.base : entry?.value ?? field.value) : '';
        setImage(field?.url);
        $('site-hint').hidden = Boolean(field);
        if (field?.kind === 'text') text.focus({ preventScroll: true });
    }

    function setImage(url) {
        const thumbnail = $('site-image-preview');
        thumbnail.hidden = !url;
        if (url) thumbnail.src = url;
        else thumbnail.removeAttribute('src');
    }

    function changeField(change) {
        const id = fieldID(field);
        const previous = draft.get(id);
        if (previous?.url) URL.revokeObjectURL(previous.url);
        const { page, key, kind, base } = field;
        if (change.reset && !Object.hasOwn(content[page] || {}, key)) draft.delete(id);
        else draft.set(id, { page, key, kind, base, ...change });
        refresh();
    }

    function showPage() {
        selectField(null);
        const page = new URL('/site-preview' + pageSelect.value, location.origin);
        const portfolio = currentPage() === '/';
        $('site-section-field').hidden = !portfolio;
        if (portfolio) page.hash = section.value === 'portfolio' ? 'portfolio' : 'intro';
        if (frame.src === page.href && preview()) {
            // Changing between dialogs can keep the same route and still needs a clean scene.
            frame.contentWindow.location.reload();
        } else {
            frame.src = page.href;
        }
    }

    function openDialog(bridge) {
        const id = section.value;
        if (currentPage() !== '/' || !['contact', 'more-projects'].includes(id)) return;
        const button = frame.contentDocument.querySelector(`button[aria-controls="${id}"]`);
        bridge.setMode(false);
        button?.click();
    }

    function setNavigation(value) {
        navigating = value;
        $('site-interact').setAttribute('aria-pressed', String(value));
        preview()?.setMode(!navigating);
    }

    frame.addEventListener('load', () => {
        const bridge = preview();
        if (!bridge || bridge.page !== currentPage()) return;
        language.disabled = !bridge.canTranslate;
        bridge.selectLanguage(requestedLanguage);
        openDialog(bridge);
        language.value = bridge.currentLanguage();
        bridge.setMode(!navigating);
        refresh();
    });

    window.addEventListener('message', event => {
        if (event.origin !== location.origin || event.source !== frame.contentWindow || $('site-workspace').hidden) return;
        const { glebPreview, field: picked, choices: parts, path, project, language: nextLanguage } = event.data || {};
        if (glebPreview === 'selected') {
            if (project) openProject(project);
            else selectField(picked, parts);
        } else if (glebPreview === 'language' && ['en', 'ru'].includes(nextLanguage)) {
            language.value = requestedLanguage = nextLanguage;
            selectField(null);
            refresh();
        } else if (glebPreview === 'navigate') {
            const normalized = path.replace(/index\.html$/, '');
            const option = [...pageSelect.options].find(item => item.value === normalized);
            if (option) { pageSelect.value = option.value; showPage(); }
        }
    });

    pageSelect.addEventListener('change', showPage);
    section.addEventListener('change', showPage);
    language.addEventListener('change', () => {
        requestedLanguage = language.value;
        selectField(null);
        preview()?.selectLanguage(language.value);
        refresh();
    });
    $('site-viewport').addEventListener('change', event => frame.classList.toggle('phone', event.target.value === 'phone'));
    $('site-interact').addEventListener('click', () => { selectField(null); setNavigation(!navigating); });
    backgrounds.addEventListener('change', () => selectField(preview()?.backgroundFields().find(item => item.key === backgrounds.value)));
    $('site-title').addEventListener('click', () => selectField(preview()?.titleField()));
    $('site-choices').addEventListener('change', event => selectField(choices.find(item => item.key === event.target.value), choices));
    text.addEventListener('input', () => {
        if (field?.kind === 'text') changeField({ value: text.value, reset: text.value === field.base });
    });
    image.addEventListener('change', () => {
        const file = image.files[0];
        if (!file || field?.kind !== 'image') return;
        const url = URL.createObjectURL(file);
        changeField({ file, url, lossless: $('site-image-lossless').checked });
        setImage(url);
    });
    $('site-image-lossless').addEventListener('change', event => {
        const pending = field && draft.get(fieldID(field));
        if (pending?.file) pending.lossless = event.target.checked;
    });
    $('site-reset').addEventListener('click', () => {
        if (!field) return;
        changeField({ reset: true });
        if (field.kind === 'text') text.value = field.base;
        else setImage(field.base ? new URL(field.base, field.key.includes('|background|')
            ? location.origin + '/site-preview/' : frame.contentWindow.location.href).href : null);
    });
    $('site-save').addEventListener('click', () => operation('Сохраняю правки сайта…', async () => {
        const changes = [];
        for (const { file, url, ...change } of draft.values()) {
            if (file) ({ upload: change.upload } = await api('site-image', file, true));
            changes.push(change);
        }
        content = await api('site-content', changes);
        for (const { url } of draft.values()) if (url) URL.revokeObjectURL(url);
        draft.clear();
        refresh();
        if (field?.kind === 'image') {
            const saved = content[field.page]?.[field.key];
            if (saved) setImage('/site-preview/' + saved.value);
        }
        status('Черновик сохранён на Маке. Опубликуй изменения, чтобы обновить gleb.day.');
    }));

    return {
        get dirty() { return draft.size > 0; },
        async open() {
            if (content) return;
            content = await api('site-content');
            showPage();
        },
    };
}
