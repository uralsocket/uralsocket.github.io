const rounded = number => Math.round(number * 1000) / 1000;

export function normalizeNotes(value, duration) {
    if (!Array.isArray(value) || value.length > 100) throw new Error('Можно добавить до 100 комментариев.');
    return value.map(note => {
        const at = rounded(Number(note.at));
        const end = rounded(Number(note.end ?? Math.min(duration, at + Number(note.length || 6))));
        const text = {
            ru: typeof note.text?.ru === 'string' ? note.text.ru.trim() : '',
            en: typeof note.text?.en === 'string' ? note.text.en.trim() : '',
        };
        if (!Number.isFinite(at) || !Number.isFinite(end) || at < 0 || end <= at || end > rounded(duration)) {
            throw new Error('Начало и конец комментария должны быть внутри видео. Конец должен идти после начала.');
        }
        if ((!text.ru && !text.en) || Math.max(text.ru.length, text.en.length) > 240) {
            throw new Error('Введите текст комментария длиной до 240 символов.');
        }
        let position;
        if (note.position != null) {
            const { x, y } = note.position;
            if (![x, y].every(value => Number.isFinite(value) && value >= 0 && value <= 100)) {
                throw new Error('Позиция комментария должна быть внутри кадра.');
            }
            position = { x: rounded(x), y: rounded(y) };
        }
        return { at, end: Math.min(end, duration), text, ...(position && { position }) };
    }).sort((a, b) => a.at - b.at);
}

export function localized(value, field, required = false, max = 140) {
    const ru = typeof value?.ru === 'string' ? value.ru.trim() : '';
    const en = typeof value?.en === 'string' ? value.en.trim() : '';
    if ((required && !ru && !en) || Math.max(ru.length, en.length) > max) {
        throw new Error(`${field} должно содержать до ${max} символов.`);
    }
    return ru || en ? { ru: ru || en, en: en || ru } : undefined;
}

export const collectionOf = project => project.collection || 'post';

export function placeProject(projects, record, position = 1) {
    if (!Number.isInteger(position) || position < 1) throw new Error('Укажите место в галерее целым числом от 1.');
    const ordered = projects.filter(project => project.id !== record.id);
    const matching = ordered.filter(project => collectionOf(project) === collectionOf(record));
    const sibling = matching[position - 1];
    const index = sibling ? ordered.indexOf(sibling)
        : matching.length ? ordered.indexOf(matching.at(-1)) + 1 : ordered.length;
    ordered.splice(index, 0, record);
    return ordered;
}

export function posterArguments(source, destination, duration, { at, image } = {}) {
    const timestamp = at == null ? duration * .22 : Number(at);
    if (!image && (!Number.isFinite(timestamp) || timestamp < 0 || timestamp >= duration)) {
        throw new Error('Кадр для обложки должен попадать внутрь видео.');
    }
    return ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y',
        ...(image ? [] : ['-ss', String(Math.min(timestamp, Math.max(0, duration - .06)))]),
        '-i', image || source, '-map', '0:v:0', '-vf',
        "scale='min(1200,iw)':'min(1200,ih)':force_original_aspect_ratio=decrease",
        '-frames:v', '1', '-c:v', 'mjpeg', '-q:v', '3', '-update', '1', destination];
}
