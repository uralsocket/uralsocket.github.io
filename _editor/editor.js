import { restingFrames } from '/wall.js';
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
        status('Браузер не воспроизводит этот исходник. Сохраните работу, затем откройте подготовленный MP4 и добавьте комментарии.');
    }
});
const select = $('projects');
let projects = [];
let current = null;
let localUrl;
let busy = false;
let dirty = false;
let coverUrl;
let coverAt = null;
let positionRow;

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
    coverAt = null;
    $('cover-source').value = '';
    $('cover-reset').hidden = true;
    showCover(current?.poster ? '/' + current.poster : null);
}

$('cover-source').addEventListener('change', event => {
    const file = event.target.files[0];
    if (!file) return resetCover();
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
        coverAt = Math.min(at, Math.max(0, preview.duration - .05));
        $('cover-reset').hidden = false;
        dirty = true;
        canvas.toBlob(image => { if (image && coverAt != null) showCover(image); }, 'image/jpeg', .9);
    } catch (error) { status(error.message, true); }
});
$('cover-reset').addEventListener('click', () => { resetCover(); dirty = true; });

function renderLayout() {
    const activeCollection = $('collection').value;
    const gallery = projects.filter(project => collectionOf(project) === activeCollection && project !== current);
    if (!current) {
        const placeholder = gallery.findIndex(project => project.placeholder);
        if (placeholder !== -1) gallery.splice(placeholder, 1);
    }
    const draft = { id: current?.id || 'draft', width: preview.videoWidth || current?.width || 16,
        height: preview.videoHeight || current?.height || 9 };
    const slot = Math.max(0, Math.min(gallery.length, ($('position').valueAsNumber || 1) - 1));
    gallery.splice(slot, 0, draft);
    const [width, height] = $('layout-device').value === 'phone' ? [350, 540] : [1165, 541];
    const frames = restingFrames(gallery, width, height);
    const board = $('layout-preview');
    board.style.aspectRatio = width + ' / ' + height;
    board.replaceChildren(...gallery.map((project, index) => {
        const frame = frames.get(project.id);
        const button = document.createElement('button');
        button.type = 'button';
        const label = project === draft ? $('title-ru').value || 'Текущая работа' : project.title.ru || project.title.en;
        button.title = label;
        button.setAttribute('aria-label', (index + 1) + '. ' + label);
        if (project === draft) button.setAttribute('aria-current', 'true');
        button.textContent = index + 1;
        Object.assign(button.style, { left: frame.x * 100 / width + '%', top: frame.y * 100 / height + '%',
            width: frame.width * 100 / width + '%', height: frame.height * 100 / height + '%' });
        button.addEventListener('click', () => {
            $('position').value = index + 1;
            dirty = true;
            renderLayout();
        });
        return button;
    }));
}
preview.addEventListener('loadedmetadata', renderLayout);
$('layout-device').addEventListener('change', renderLayout);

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
    $('collection').value = project?.collection || 'post';
    $('position').value = project ? projects.filter(item => collectionOf(item) === collectionOf(project)).indexOf(project) + 1 : 1;
    $('remove-project').hidden = !project;
    resetCover();
    stopPosition();
    $('file-label').textContent = project ? 'Заменить видео' : 'Видеофайл';
    $('source').required = !project;
    $('source').value = '';
    setPreview(project?.source);
    notes.replaceChildren();
    for (const note of project?.notes || []) addNote(note);
    renderLayout();
}

async function refresh(id) {
    projects = await api('projects');
    select.replaceChildren(...projects.map(project => new Option(project.title.ru || project.title.en, project.id)));
    show(projects.find(project => project.id === id));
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
    catch (error) { status(error.message, true); }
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
    if (event.target.id === 'collection') $('position').value = 1;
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
    setPreview(event.target.files[0] || current?.source);
});
$('new').addEventListener('click', () => {
    if (canSwitch()) { show(null); $('title-ru').focus(); }
});
select.addEventListener('change', () => {
    if (canSwitch()) show(projects.find(project => project.id === select.value));
    else select.value = current?.id || '';
});
window.addEventListener('beforeunload', event => {
    if (dirty || siteEditor.dirty || busy) { event.preventDefault(); event.returnValue = ''; }
});

$('project').addEventListener('submit', event => {
    event.preventDefault();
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
        const coverFile = $('cover-source').files[0];
        if (coverFile) ({ upload: data.coverUpload } = await api('cover', coverFile, true));
        const videoFile = $('source').files[0];
        if (videoFile) {
            status('Подготавливаю видео, обложку и кадры для перемотки…');
            ({ upload: data.upload } = await api('upload', videoFile, true));
        }
        const saved = await api('save', data);
        await refresh(saved.id);
        status('Сохранено на Маке. Чтобы обновить сайт, нажмите «Опубликовать на сайте».');
    });
});
const siteEditor = createSiteEditor({ api, status, operation, openProject(id) {
    if (current?.id !== id && !canSwitch()) return;
    if (current?.id !== id) show(projects.find(project => project.id === id));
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
    if (siteEditor.dirty) return status('Сначала сохрани черновик сайта.', true);
    if (dirty) return status('Сначала сохраните текущую работу.', true);
    operation('Отправляю сохранённые изменения на сайт…', async () => {
        const result = await api('publish', {});
        status(result.alreadyLive ? 'Все сохранённые изменения уже отправлены.'
            : `Изменения отправлены (${result.commit}). GitHub Pages обновит gleb.day после сборки.`);
    });
});
try {
    await refresh();
    document.querySelector('.editor-tabs').hidden = false;
    $('workspace').hidden = false;
    $('publish').disabled = false;
    status('Выберите работу или добавьте новую.');
} catch (error) {
    status(error.message, true);
}
