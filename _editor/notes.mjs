export function normalizeNotes(value, duration) {
    if (!Array.isArray(value) || value.length > 100) throw new Error('Можно добавить до 100 комментариев.');
    return value.map(note => {
        const at = Number(note.at);
        const length = Number(note.length || 6);
        const text = {
            ru: typeof note.text?.ru === 'string' ? note.text.ru.trim() : '',
            en: typeof note.text?.en === 'string' ? note.text.en.trim() : '',
        };
        if (!Number.isFinite(at) || at < 0 || at >= duration) throw new Error('Таймкод должен попадать внутрь видео.');
        if (!Number.isFinite(length) || length < 1 || length > 30) throw new Error('Длительность комментария — от 1 до 30 секунд.');
        if ((!text.ru && !text.en) || Math.max(text.ru.length, text.en.length) > 240) {
            throw new Error('Введите текст комментария длиной до 240 символов.');
        }
        return { at: Math.round(at * 1000) / 1000, length, text };
    }).sort((a, b) => a.at - b.at);
}

export function localized(value, field, required = false) {
    const ru = typeof value?.ru === 'string' ? value.ru.trim() : '';
    const en = typeof value?.en === 'string' ? value.en.trim() : '';
    if ((required && !ru && !en) || Math.max(ru.length, en.length) > 140) {
        throw new Error(`${field} должно содержать до 140 символов.`);
    }
    return ru || en ? { ru: ru || en, en: en || ru } : undefined;
}
