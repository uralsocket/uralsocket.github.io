import { randomBytes } from 'node:crypto';
import { mkdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { extname, join, relative } from 'node:path';

export const pages = new Set([
    '/', '/cmprs/', '/cmprs/support/', '/cmprs/privacy/', '/finhelper/', '/finhelper/support/',
    '/finhelper/privacy/', '/finhelper/privacy/archive-2026-09.html', '/life/',
]);
export const contentFile = 'assets/site-content.json';
const imageFolder = 'assets/site-images';
const imagePath = /^assets\/site-images\/[a-f0-9]{24}\.webp$/;
const empty = JSON.stringify({});

export async function readContent(repo) {
    return JSON.parse(await readFile(join(repo, contentFile), 'utf8').catch(error => {
        if (error.code === 'ENOENT') return empty;
        throw error;
    }));
}

export function contentPaths(content) {
    return [contentFile, ...new Set(Object.values(content).flatMap(entries => Object.values(entries)
        .filter(entry => entry.kind === 'image' && imagePath.test(entry.value)).map(entry => entry.value)))];
}

export async function saveContent(repo, changes, prepareImage) {
    if (!Array.isArray(changes) || !changes.length || changes.length > 350) throw new Error('Список правок недействителен.');
    const content = await readContent(repo);
    const prepared = [];
    const id = () => randomBytes(12).toString('hex');
    const temporary = join(repo, 'assets', `.content-${id()}.json`);
    try {
        for (const change of changes) {
            const { page, key, kind, base, value, upload, reset } = change;
            if (!pages.has(page) || typeof key !== 'string' || !/^(ru|en)\|[ -~]{1,1500}$/.test(key)
                || !['text', 'image'].includes(kind) || typeof base !== 'string' || base.length > 16000) {
                throw new Error('Поле на странице не найдено.');
            }
            const entries = content[page] ??= {};
            if (reset) {
                delete entries[key];
                continue;
            }
            if (kind === 'text') {
                if (typeof value !== 'string' || value.length > 16000) throw new Error('Текст слишком длинный.');
                entries[key] = { kind, base, value };
                continue;
            }
            const path = `${imageFolder}/${id()}.webp`;
            const target = join(repo, path);
            await mkdir(join(repo, imageFolder), { recursive: true });
            prepared.push(target);
            await prepareImage(upload, target, change.lossless === true);
            entries[key] = { kind, base, value: path };
        }
        await writeFile(temporary, JSON.stringify(content, null, 2) + '\n', { flag: 'wx' });
        await rename(temporary, join(repo, contentFile));
        return content;
    } catch (error) {
        await Promise.all(prepared.map(path => rm(path, { force: true })));
        throw error;
    } finally {
        await rm(temporary, { force: true });
    }
}

const types = {
    '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
    '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
    '.svg': 'image/svg+xml', '.gif': 'image/gif', '.ico': 'image/x-icon', '.avif': 'image/avif',
    '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff': 'font/woff', '.woff2': 'font/woff2',
};

export async function servePreview(repo, req, res, path) {
    const isPage = pages.has(path);
    const name = path.endsWith('/') ? path + 'index.html' : path;
    const type = types[extname(name)];
    if (!isPage && (!type || type === 'text/html' || !/^\/(?:assets|css|js|cmprs|finhelper|life)\//.test(name)
        || !/^\/[a-z0-9_/.-]+$/i.test(name) || name.split('/').some(part => part.startsWith('.')))) {
        res.writeHead(404);
        return res.end();
    }
    const file = await realpath(join(repo, name)).catch(error => {
        if (error.code === 'ENOENT') return null;
        throw error;
    });
    if (!file || relative(repo, file) !== name.slice(1)) {
        res.writeHead(404);
        return res.end();
    }
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; frame-src 'none'; frame-ancestors 'self'; form-action 'none'; object-src 'none'; base-uri 'none'");
    const info = await stat(file);
    if (!info.isFile()) {
        res.writeHead(404);
        return res.end();
    }
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    const start = range ? Number(range[1]) : 0;
    const end = range?.[2] ? Math.min(Number(range[2]), info.size - 1) : info.size - 1;
    if (range && (start > end || !Number.isSafeInteger(start))) {
        res.writeHead(416, { 'Content-Range': `bytes */${info.size}` });
        return res.end();
    }
    res.writeHead(range ? 206 : 200, {
        'Content-Type': type, 'Content-Length': Math.max(0, end - start + 1), 'Accept-Ranges': 'bytes',
        ...(range && { 'Content-Range': `bytes ${start}-${end}/${info.size}` }),
    });
    createReadStream(file, info.size ? { start, end } : {}).on('error', () => res.destroy()).pipe(res);
}
