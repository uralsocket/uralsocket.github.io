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

function addNote(note = { at: preview.currentTime || 0, length: 6, text: {} }, focus = false) {
    const row = $('note-template').content.firstElementChild.cloneNode(true);
    const field = name => row.querySelector('.' + name);
    field('at').value = formatTime(note.at);
    field('length').value = note.length || 6;
    field('ru').value = note.text.ru || '';
    field('en').value = note.text.en || '';
    field('seek').addEventListener('click', () => {
        try { preview.currentTime = parseTime(field('at').value); }
        catch (error) { status(error.message, true); }
    });
    field('remove').addEventListener('click', () => { row.remove(); dirty = true; });
    notes.append(row);
    if (focus) { dirty = true; field('ru').focus(); }
}

function setPreview(source) {
    if (localUrl) URL.revokeObjectURL(localUrl);
    localUrl = source instanceof File ? URL.createObjectURL(source) : undefined;
    if (localUrl || source) {
        preview.src = localUrl || '/' + source;
        preview.hidden = false;
    } else {
        preview.removeAttribute('src');
        preview.load();
        preview.hidden = true;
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
    $('collection').value = project?.collection || 'post';
    $('file-field').hidden = Boolean(project);
    $('source').required = !project;
    $('source').value = '';
    setPreview(project?.source);
    notes.replaceChildren();
    for (const note of project?.notes || []) addNote(note);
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
    $('publish').disabled = true;
    status(message);
    try { await execute(); }
    catch (error) { status(error.message, true); }
    finally {
        busy = false;
        $('workspace').inert = false;
        $('publish').disabled = false;
    }
}

function canSwitch() {
    return !dirty || confirm('Отменить изменения, которые ещё не сохранены?');
}

$('project').addEventListener('input', () => { dirty = true; });
$('add-note').addEventListener('click', () => addNote(undefined, true));
$('source').addEventListener('change', event => setPreview(event.target.files[0]));
$('new').addEventListener('click', () => {
    if (canSwitch()) { show(null); $('title-ru').focus(); }
});
select.addEventListener('change', () => {
    if (canSwitch()) show(projects.find(project => project.id === select.value));
    else select.value = current?.id || '';
});
window.addEventListener('beforeunload', event => {
    if (dirty || busy) { event.preventDefault(); event.returnValue = ''; }
});

$('project').addEventListener('submit', event => {
    event.preventDefault();
    operation('Сохраняю работу…', async () => {
        const data = {
            id: current?.id,
            collection: $('collection').value,
            title: { ru: $('title-ru').value, en: $('title-en').value },
            role: { ru: $('role-ru').value, en: $('role-en').value },
            notes: [...notes.children].map(row => ({
                at: parseTime(row.querySelector('.at').value),
                length: Number(row.querySelector('.length').value),
                text: { ru: row.querySelector('.ru').value, en: row.querySelector('.en').value },
            })),
        };
        if (!current) {
            status('Подготавливаю видео, обложку и кадры для перемотки…');
            ({ upload: data.upload } = await api('upload', $('source').files[0], true));
        }
        const saved = await api('save', data);
        await refresh(saved.id);
        status('Сохранено на Маке. Чтобы обновить сайт, нажмите «Опубликовать на сайте».');
    });
});
$('publish').addEventListener('click', () => {
    if (dirty) return status('Сначала сохраните текущую работу.', true);
    operation('Отправляю сохранённые работы в GitHub…', async () => {
        const result = await api('publish', {});
        status(result.alreadyLive ? 'Все сохранённые изменения уже отправлены.'
            : `Изменения отправлены (${result.commit}). GitHub Pages обновит gleb.day после сборки.`);
    });
});
try {
    await refresh();
    $('workspace').hidden = false;
    $('publish').disabled = false;
    status('Выберите работу или добавьте новую.');
} catch (error) {
    status(error.message, true);
}
