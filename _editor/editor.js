import { restingFrames } from '/wall.js';
import { gallerySettings, galleryStyles, maxGalleryCount, minGalleryCount } from '/gallery-settings.mjs';
import { createSiteEditor } from '/site-editor.js';

const $ = id => document.getElementById(id);
const launchKey = location.hash.slice(1);
if (launchKey) {
    sessionStorage.setItem('portfolio-launch-key', launchKey);
    history.replaceState(null, '', location.pathname);
}
const token = sessionStorage.getItem('portfolio-launch-key');
const preview = $('preview');
const notes = $('notes');
preview.addEventListener('error', () => {
    if (preview.src.startsWith('blob:')) {
        status('Браузер не воспроизводит этот исходник. Нажми «Подготовить и посмотреть», чтобы открыть MP4 и добавить комментарии.');
    }
});
const select = $('projects');
let projects = [];
let layouts = {};
const layoutDrafts = new Map();
const gallerySelect = $('layout-collection');
const countSelect = $('layout-count');
const styleSelect = $('layout-style');
for (let count = minGalleryCount; count <= maxGalleryCount; count++) countSelect.add(new Option(String(count), String(count)));
for (const [id, label] of Object.entries(galleryStyles)) styleSelect.add(new Option(label, id));
let current = null;
let localUrl;
let busy = false;
let dirty = false;
let coverUrl;
let coverAt = null;
let positionRow;
let sourceUpload;
let coverUpload;
let preparedMedia;

const collectionOf = project => project.collection || 'post';
const noteField = (row, name) => row.querySelector('.' + name);

function status(message, error = false) {
    $('status').textContent = message;
    $('status').classList.toggle('error', error);
}

async function api(path, data, file = false) {
    const headers = { Authorization: `Bearer ${token || ''}` };
    if (data && !file) headers['Content-Type'] = 'application/json';
    const response = await fetch('/api/' + path, data
        ? { method: 'POST', headers, body: file ? data : JSON.stringify(data) }
        : { headers });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    return result;
}

function formatTime(seconds) {
    const ms = Math.round(Math.max(0, seconds) * 1000);
    const minutes = String(Math.floor(ms / 60000)).padStart(2, '0');
    const remaining = String(Math.floor(ms / 1000) % 60).padStart(2, '0');
    return `${minutes}:${remaining}.${String(ms % 1000).padStart(3, '0')}`;
}

function parseTime(value) {
    const parts = value.trim().replace(',', '.').split(':');
    if (parts.length > 3 || parts.some(part => !/^\d+(?:\.\d+)?$/.test(part))) {
        throw new Error('Введите таймкод в формате ММ:СС.ммм, например 01:12.500.');
    }
    return parts.reduce((time, part) => time * 60 + Number(part), 0);
}

function useFrameTime() {
    if (!Number.isFinite(preview.duration)) throw new Error('Сначала откройте видео.');
    return preview.currentTime;
}

function addNote(note, focus = false) {
    const at = note?.at ?? preview.currentTime ?? 0;
    const end = note?.end ?? Math.min(note ? current.duration : (preview.duration || Infinity), at + (note?.length || 6));
    const row = $('note-template').content.firstElementChild.cloneNode(true);
    const field = name => noteField(row, name);
    field('at').value = formatTime(at);
    field('end').value = formatTime(end);
    field('ru').value = note?.text.ru || '';
    field('en').value = note?.text.en || '';
    field('overlay').checked = !note || !!note.position;
    field('x').value = note?.position?.x ?? 50;
    field('y').value = note?.position?.y ?? 82;
    function limitPositionControls() {
        for (const name of ['x', 'y', 'place']) field(name).disabled = !field('overlay').checked;
        if (positionRow === row && !field('overlay').checked) stopPosition();
    }
    limitPositionControls();
    field('overlay').addEventListener('change', limitPositionControls);
    field('seek').addEventListener('click', () => {
        try { preview.currentTime = parseTime(field('at').value); }
        catch (error) { status(error.message, true); }
    });
    for (const [button, target] of [['set-start', 'at'], ['set-end', 'end']]) {
        field(button).addEventListener('click', () => {
            try { field(target).value = formatTime(useFrameTime()); dirty = true; updateMarkers(); }
            catch (error) { status(error.message, true); }
        });
    }
    field('place').addEventListener('click', () => {
        if (!preview.videoWidth) return status('Сначала откройте видео.', true);
        if (positionRow === row) return stopPosition();
        stopPosition();
        positionRow = row;
        preview.pause();
        try { preview.currentTime = parseTime(field('at').value); } catch {}
        $('pick-position').hidden = false;
        field('place').textContent = 'Закончить размещение';
        $('preview-stage').scrollIntoView({ block: 'nearest' });
        updateMarkers();
    });
    field('remove').addEventListener('click', () => {
        if (row === positionRow) stopPosition();
        row.remove();
        dirty = true;
        updateMarkers();
    });
    notes.append(row);
    if (focus) { dirty = true; field('ru').focus(); }
    updateMarkers();
}

function stopPosition() {
    if (positionRow) noteField(positionRow, 'place').textContent = 'Выбрать на кадре';
    positionRow = null;
    $('pick-position').hidden = true;
    updateMarkers();
}

function updateMarkers() {
    const markers = $('preview-notes');
    markers.replaceChildren();
    for (const row of notes.children) {
        if (!noteField(row, 'overlay').checked) continue;
        try {
            if (row !== positionRow && (preview.currentTime < parseTime(noteField(row, 'at').value)
                || preview.currentTime >= parseTime(noteField(row, 'end').value))) continue;
        } catch { continue; }
        const marker = document.createElement('span');
        marker.className = 'marker';
        marker.style.setProperty('--x', noteField(row, 'x').value + '%');
        marker.style.setProperty('--y', noteField(row, 'y').value + '%');
        marker.textContent = noteField(row, 'ru').value || noteField(row, 'en').value || 'Комментарий';
        markers.append(marker);
    }
}

function alignFrame() {
    const fit = Math.min(preview.clientWidth / preview.videoWidth, preview.clientHeight / preview.videoHeight);
    const width = preview.videoWidth * fit;
    const height = preview.videoHeight * fit;
    if (!Number.isFinite(width) || !width || !height) return;
    Object.assign($('preview-frame').style, {
        width: width + 'px', height: height + 'px',
        left: (preview.clientWidth - width) / 2 + 'px', top: (preview.clientHeight - height) / 2 + 'px',
    });
    updateMarkers();
}
preview.addEventListener('loadedmetadata', alignFrame);
preview.addEventListener('timeupdate', updateMarkers);
new ResizeObserver(alignFrame).observe(preview);
$('pick-position').addEventListener('click', event => {
    if (!positionRow) return;
    const rect = $('pick-position').getBoundingClientRect();
    const percent = (value, from, size) => Math.max(0, Math.min(100, 100 * (value - from) / size)).toFixed(1);
    noteField(positionRow, 'x').value = event.detail ? percent(event.clientX, rect.left, rect.width) : 50;
    noteField(positionRow, 'y').value = event.detail ? percent(event.clientY, rect.top, rect.height) : 50;
    dirty = true;
    updateMarkers();
});

function showCover(source) {
    if (coverUrl) URL.revokeObjectURL(coverUrl);
    coverUrl = source instanceof Blob ? URL.createObjectURL(source) : undefined;
    const image = $('cover-preview');
    const href = coverUrl || source;
    image.hidden = !href;
    if (href) image.src = href;
    else image.removeAttribute('src');
}

function resetCover() {
    coverUpload = null;
    invalidateMedia();
    coverAt = null;
    $('cover-source').value = '';
    $('cover-reset').hidden = true;
    showCover(current?.poster ? '/' + current.poster : null);
}

$('cover-source').addEventListener('change', event => {
    const file = event.target.files[0];
    if (!file) return resetCover();
    coverUpload = null;
    invalidateMedia();
    coverAt = null;
    $('cover-reset').hidden = false;
    showCover(file);
});
$('cover-frame').addEventListener('click', () => {
    try {
        const at = useFrameTime();
        if (!preview.videoWidth || preview.readyState < 2) throw new Error('Подождите, пока кадр загрузится.');
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(640, preview.videoWidth);
        canvas.height = Math.round(canvas.width * preview.videoHeight / preview.videoWidth);
        canvas.getContext('2d').drawImage(preview, 0, 0, canvas.width, canvas.height);
        $('cover-source').value = '';
        coverUpload = null;
        invalidateMedia();
        coverAt = Math.min(at, Math.max(0, preview.duration - .05));
        $('cover-reset').hidden = false;
        dirty = true;
        canvas.toBlob(image => { if (image && coverAt != null) showCover(image); }, 'image/jpeg', .9);
    } catch (error) { status(error.message, true); }
});
$('cover-reset').addEventListener('click', () => { resetCover(); dirty = true; });

function fillProjectList() {
    const matching = projects.filter(project => collectionOf(project) === gallerySelect.value);
    select.replaceChildren(...matching.map(project => new Option(project.title.ru || project.title.en, project.id)));
    select.value = current?.id || '';
    return matching;
}

function readLayoutControls() {
    return { count: countSelect.value === 'auto' ? null : Number(countSelect.value), style: styleSelect.value };
}

function loadLayoutControls() {
    const collection = gallerySelect.value;
    const value = layoutDrafts.get(collection) || gallerySettings(layouts, collection);
    countSelect.value = String(value.count ?? 'auto');
    styleSelect.value = value.style;
    renderLayout();
}

function renderLayout() {
    const activeCollection = gallerySelect.value;
    const { count, style } = readLayoutControls();
    const gallery = projects.filter(project => collectionOf(project) === activeCollection && project !== current);
    const draft = activeCollection === $('collection').value ? {
        id: current?.id || 'draft',
        width: preview.videoWidth || current?.width || 16,
        height: preview.videoHeight || current?.height || 9,
    } : null;
    if (draft) {
        if (!current) {
            const placeholder = gallery.findIndex(project => project.placeholder);
            if (placeholder !== -1) gallery.splice(placeholder, 1);
        }
        const slot = Math.max(0, Math.min(gallery.length, ($('position').valueAsNumber || 1) - 1));
        gallery.splice(slot, 0, draft);
    }
    const planned = gallery.slice(0, count ?? gallery.length);
    const actual = planned.length;
    while (count !== null && planned.length < count) {
        planned.push({ id: 'empty-' + planned.length, width: 16, height: 9 });
    }
    $('layout-summary').textContent = count === null
        ? `В раскладке: ${actual}`
        : `В раскладке: ${actual} из ${count}. Пустые места видны только в кабинете.`;
    $('layout-save').disabled = !layoutDrafts.has(activeCollection);
    const [width, height] = $('layout-device').value === 'phone' ? [350, 540] : [1165, 541];
    const frames = restingFrames(planned, width, height, style);
    const board = $('layout-preview');
    board.style.aspectRatio = width + ' / ' + height;
    board.replaceChildren(...planned.map((project, index) => {
        const frame = frames.get(project.id);
        const button = document.createElement('button');
        const empty = index >= actual;
        button.type = 'button';
        const label = empty ? 'Свободное место' : project === draft ? $('title-ru').value || 'Текущая работа' : project.title.ru || project.title.en;
        button.title = label;
        button.setAttribute('aria-label', (index + 1) + '. ' + label);
        if (project === draft) button.setAttribute('aria-current', 'true');
        if (empty) button.dataset.empty = '';
        button.disabled = empty || !draft;
        button.textContent = index + 1;
        Object.assign(button.style, { left: frame.x * 100 / width + '%', top: frame.y * 100 / height + '%',
            width: frame.width * 100 / width + '%', height: frame.height * 100 / height + '%' });
        if (!button.disabled) button.addEventListener('click', () => {
            $('position').value = index + 1;
            dirty = true;
            renderLayout();
        });
        return button;
    }));
}

function updateLayoutDraft() {
    const collection = gallerySelect.value;
    const current = readLayoutControls();
    const saved = gallerySettings(layouts, collection);
    if (current.count === saved.count && current.style === saved.style) layoutDrafts.delete(collection);
    else layoutDrafts.set(collection, current);
    renderLayout();
}

preview.addEventListener('loadedmetadata', renderLayout);
$('layout-device').addEventListener('change', renderLayout);
countSelect.addEventListener('change', () => {
    styleSelect.value = gallerySettings(layouts, gallerySelect.value, readLayoutControls().count).style;
    updateLayoutDraft();
});
styleSelect.addEventListener('change', updateLayoutDraft);
$('layout-save').addEventListener('click', () => operation('Сохраняю раскладку…', async () => {
    const collection = gallerySelect.value;
    layouts = await api('gallery-layouts', { collection, ...readLayoutControls() });
    layoutDrafts.delete(collection);
    loadLayoutControls();
    status('Раскладка сохранена на Маке. Опубликуй изменения, чтобы обновить сайт.');
}));

function invalidateMedia() {
    preparedMedia = null;
    $('media-result').hidden = true;
    $('media-skim').hidden = true;
    $('media-skim-frame').style.removeProperty('background-image');
}

const mebibytes = bytes => (bytes / 1024 ** 2).toLocaleString('ru', { maximumFractionDigits: 2 }) + ' МиБ';

async function stagedCover() {
    const file = $('cover-source').files[0];
    if (file && !coverUpload) ({ upload: coverUpload } = await api('cover', file, true));
    return coverUpload;
}

async function prepareMedia() {
    if (!sourceUpload) {
        status('Загружаю исходник в локальный кабинет…');
        ({ upload: sourceUpload } = await api('upload', $('source').files[0], true));
    }
    await stagedCover();
    status('Читаю параметры исходника…');
    const poll = setInterval(async () => {
        try {
            const { stage } = await api('prepare-status?upload=' + sourceUpload);
            if (stage && !preparedMedia) status(stage);
        } catch {}
    }, 750);
    let result;
    try {
        result = await api('prepare', {
            id: current?.id, upload: sourceUpload, coverUpload, coverAt, budget: Number($('media-budget').value),
        });
    } finally {
        clearInterval(poll);
    }
    preparedMedia = result;
    const path = `project-preview/${sourceUpload}/${result.media}`;
    const position = preview.currentTime;
    if (Number.isFinite(position) && position > 0 && position < result.duration) {
        preview.addEventListener('loadedmetadata', () => { preview.currentTime = position; }, { once: true });
    }
    setPreview(path + '/video.mp4');
    if (!result.keepsCover) showCover('/' + path + '/poster.webp');
    const stats = $('media-result');
    stats.textContent = `Всего ${mebibytes(result.totalBytes)} · MP4 ${mebibytes(result.bytes)} · обложка ${mebibytes(result.coverBytes)} · скраббинг ${mebibytes(result.previewBytes)} · ${result.width} × ${result.height}`
        + (result.copied ? ' · без повторного сжатия видео' : '');
    stats.hidden = false;
    const frame = $('media-skim-frame');
    frame.style.aspectRatio = result.width + ' / ' + result.height;
    frame.style.backgroundImage = 'url("/' + path + '/preview.webp")';
    $('media-skim-range').value = 0;
    paintSkimFrame();
    $('media-skim').hidden = false;
    status('Предпросмотр готов. Проверь видео и скраббинг, затем сохрани работу.');
}

function paintSkimFrame() {
    const frame = $('media-skim-range').valueAsNumber;
    $('media-skim-frame').style.backgroundPosition = (frame % 6 * 20) + '% ' + (Math.floor(frame / 6) * 100 / 7) + '%';
}

$('media-prepare').addEventListener('click', () => operation('Готовлю предпросмотр…', prepareMedia));
$('media-budget').addEventListener('change', invalidateMedia);
$('media-skim-range').addEventListener('input', paintSkimFrame);

function setPreview(source) {
    if (localUrl) URL.revokeObjectURL(localUrl);
    localUrl = source instanceof File ? URL.createObjectURL(source) : undefined;
    if (localUrl || source) {
        preview.src = localUrl || '/' + source;
        $('preview-stage').hidden = false;
    } else {
        preview.removeAttribute('src');
        preview.load();
        $('preview-stage').hidden = true;
    }
}

function show(project) {
    current = project;
    dirty = false;
    select.value = project?.id || '';
    $('title-ru').value = project?.title.ru || '';
    $('title-en').value = project?.title.en || '';
    $('role-ru').value = project?.role?.ru || '';
    $('role-en').value = project?.role?.en || '';
    $('description-ru').value = project?.description?.ru || '';
    $('description-en').value = project?.description?.en || '';
    $('collection').value = project ? collectionOf(project) : gallerySelect.value;
    $('position').value = project ? projects.filter(item => collectionOf(item) === collectionOf(project)).indexOf(project) + 1 : 1;
    $('remove-project').hidden = !project;
    resetCover();
    stopPosition();
    $('file-label').textContent = project ? 'Заменить видео' : 'Видеофайл';
    $('source').required = !project;
    $('source').value = '';
    sourceUpload = null;
    invalidateMedia();
    $('media-budget').value = '48';
    $('media-tools').hidden = true;
    setPreview(project?.source);
    notes.replaceChildren();
    for (const note of project?.notes || []) addNote(note);
    renderLayout();
}

async function refresh(id) {
    projects = await api('projects');
    const project = projects.find(project => project.id === id);
    if (project) gallerySelect.value = collectionOf(project);
    const matching = fillProjectList();
    show(project || matching[0]);
    loadLayoutControls();
}

async function operation(message, execute) {
    if (busy) return;
    busy = true;
    $('workspace').inert = true;
    $('site-workspace').inert = true;
    document.querySelector('.editor-tabs').inert = true;
    $('publish').disabled = true;
    status(message);
    try { await execute(); }
    catch (error) {
        if (error.message === 'Загрузите файл повторно.') {
            sourceUpload = coverUpload = null;
            invalidateMedia();
        }
        status(error.message, true);
    }
    finally {
        busy = false;
        $('workspace').inert = false;
        $('site-workspace').inert = false;
        document.querySelector('.editor-tabs').inert = false;
        $('publish').disabled = false;
    }
}

function canSwitch() {
    return !dirty || confirm('Отменить изменения, которые ещё не сохранены?');
}

$('project').addEventListener('input', event => {
    dirty = true;
    if (event.target.id === 'collection') {
        $('position').value = 1;
        gallerySelect.value = $('collection').value;
        fillProjectList();
        loadLayoutControls();
    }
    if (['collection', 'position', 'title-ru'].includes(event.target.id)) renderLayout();
    if (notes.contains(event.target)) updateMarkers();
});
$('add-note').addEventListener('click', () => {
    if (Number.isFinite(preview.duration) && preview.currentTime >= preview.duration) {
        return status('Перемотайте на кадр до конца видео.', true);
    }
    addNote(undefined, true);
});
$('remove-project').addEventListener('click', () => {
    if (!current || !confirm('Удалить «' + (current.title.ru || current.title.en) + '» из галереи? Файлы сохранятся в локальной корзине до ручной очистки.')) return;
    operation('Убираю работу из галереи…', async () => {
        await api('remove', { id: current.id });
        await refresh();
        status('Работа убрана из локальной галереи. Опубликуйте изменения, чтобы убрать её с сайта.');
    });
});
$('source').addEventListener('change', event => {
    stopPosition();
    if (coverAt != null) resetCover();
    sourceUpload = null;
    invalidateMedia();
    $('media-tools').hidden = !event.target.files.length;
    setPreview(event.target.files[0] || current?.source);
});
$('new').addEventListener('click', () => {
    if (canSwitch()) { show(null); $('title-ru').focus(); }
});
gallerySelect.addEventListener('change', () => {
    if (!canSwitch()) {
        gallerySelect.value = $('collection').value;
        return;
    }
    show(fillProjectList()[0]);
    loadLayoutControls();
});
select.addEventListener('change', () => {
    if (canSwitch()) show(projects.find(project => project.id === select.value));
    else select.value = current?.id || '';
});
window.addEventListener('beforeunload', event => {
    if (dirty || siteEditor.dirty || layoutDrafts.size || busy) { event.preventDefault(); event.returnValue = ''; }
});

$('project').addEventListener('submit', event => {
    event.preventDefault();
    if ($('source').files.length && !preparedMedia) {
        operation('Готовлю предпросмотр…', prepareMedia);
        return;
    }
    operation('Сохраняю работу…', async () => {
        const data = {
            id: current?.id,
            collection: $('collection').value,
            position: $('position').valueAsNumber,
            coverAt,
            title: { ru: $('title-ru').value, en: $('title-en').value },
            role: { ru: $('role-ru').value, en: $('role-en').value },
            description: { ru: $('description-ru').value, en: $('description-en').value },
            notes: [...notes.children].map(row => ({
                at: parseTime(row.querySelector('.at').value),
                end: parseTime(noteField(row, 'end').value),
                position: noteField(row, 'overlay').checked ? {
                    x: noteField(row, 'x').valueAsNumber, y: noteField(row, 'y').valueAsNumber,
                } : null,
                text: { ru: row.querySelector('.ru').value, en: row.querySelector('.en').value },
            })),
        };
        data.coverUpload = await stagedCover();
        if (preparedMedia) {
            data.upload = sourceUpload;
            data.budget = Number($('media-budget').value);
        }
        const saved = await api('save', data);
        await refresh(saved.id);
        status('Сохранено на Маке. Чтобы обновить сайт, нажмите «Опубликовать на сайте».');
    });
});
const siteEditor = createSiteEditor({ api, status, operation, openProject(id) {
    if (current?.id !== id && !canSwitch()) return;
    if (current?.id !== id) {
        const project = projects.find(project => project.id === id);
        if (!project) return;
        gallerySelect.value = collectionOf(project);
        fillProjectList();
        show(project);
        loadLayoutControls();
    }
    select.value = id;
    switchPanel(false);
} });

function switchPanel(site) {
    $('workspace').hidden = site;
    $('site-workspace').hidden = !site;
    $('tab-projects').setAttribute('aria-pressed', String(!site));
    $('tab-site').setAttribute('aria-pressed', String(site));
    if (site) siteEditor.open().catch(error => status(error.message, true));
}

$('tab-projects').addEventListener('click', () => switchPanel(false));
$('tab-site').addEventListener('click', () => switchPanel(true));
$('publish').addEventListener('click', () => {
    if (layoutDrafts.size) {
        switchPanel(false);
        return status('Сначала сохрани раскладку в каждом разделе, который менял.', true);
    }
    if (siteEditor.dirty) return status('Сначала сохрани черновик сайта.', true);
    if (dirty) return status('Сначала сохраните текущую работу.', true);
    operation('Отправляю сохранённые изменения на сайт…', async () => {
        const result = await api('publish', {});
        status(result.alreadyLive ? 'Все сохранённые изменения уже отправлены.'
            : `Изменения отправлены (${result.commit}). GitHub Pages обновит gleb.day после сборки.`);
    });
});
try {
    layouts = await api('gallery-layouts');
    await refresh();
    document.querySelector('.editor-tabs').hidden = false;
    $('workspace').hidden = false;
    $('publish').disabled = false;
    status('Выберите работу или добавьте новую.');
} catch (error) {
    status(error.message, true);
}
