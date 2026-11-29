import { randomBytes, timingSafeEqual } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { createReadStream, createWriteStream, existsSync, readdirSync, realpathSync } from 'node:fs';
import { copyFile, realpath, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { budgets, defaultBudget, preparePoster, prepareProjectMedia, projectFiles, webp } from '../scripts/project-media.mjs';
import { galleryStyles, validGalleryCount } from '../js/gallery-settings.mjs';
import { contentPaths, readContent, saveContent, servePreview } from './content.mjs';
import { collectionOf, localized, normalizeNotes, placeProject } from './notes.mjs';

const folder = dirname(fileURLToPath(import.meta.url));
const repo = resolve(folder, '..');
const manifest = 'assets/projects.json';
const layoutFile = 'assets/gallery-layouts.json';
const catalogFiles = [manifest, layoutFile];
const command = promisify(execFile);
const key = randomBytes(32).toString('hex');
const mediaKey = randomBytes(32).toString('hex');
const previewKey = randomBytes(32).toString('hex');
const publishCommit = 'Update portfolio from editor';
const videoLimit = 4 * 1024 ** 3;
const coverLimit = 25 * 1024 ** 2;
const pending = new Map();
let busy = false;

async function run(program, args, env = process.env) {
    try {
        return (await command(program, args, { cwd: repo, env, maxBuffer: 3 * 1024 ** 2 })).stdout.trim();
    } catch (error) {
        throw new Error((error.stderr || error.message).trim(), { cause: error });
    }
}

const git = (...args) => run('git', args);
const catalog = async () => JSON.parse(await readFile(join(repo, manifest), 'utf8'));

async function galleryLayouts() {
    const value = await readFile(join(repo, layoutFile), 'utf8').catch(error => {
        if (error.code === 'ENOENT') return '{}';
        throw error;
    });
    return JSON.parse(value);
}

async function saveLayout({ collection, count, style }) {
    if (!['post', 'drone'].includes(collection) || !validGalleryCount(count) || !Object.hasOwn(galleryStyles, style)) {
        throw new Error('Выберите раздел, количество от 4 до 20 и вариант раскладки.');
    }
    const layouts = await galleryLayouts();
    const previous = layouts[collection]?.styles;
    layouts[collection] = { count, styles: { ...previous, [count ?? 'auto']: style } };
    await writeAtomicJSON(layoutFile, layouts);
    return layouts;
}

function json(res, status, value) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(value));
}

function matchesSecret(value, secret) {
    const actual = Buffer.from(value || '');
    const expected = Buffer.from(secret);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function authenticated(req) {
    return matchesSecret(req.headers.authorization, `Bearer ${key}`);
}

function hasCookie(req, name, secret) {
    const prefix = name + '=';
    const value = (req.headers.cookie || '').split(';').map(cookie => cookie.trim()).find(cookie => cookie.startsWith(prefix));
    return matchesSecret(value?.slice(prefix.length), secret);
}

async function readJSON(req, limit = 128 * 1024) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
        size += chunk.length;
        if (size > limit) throw new Error('Слишком большой объём данных.');
        chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks));
}

async function exclusive(action) {
    if (busy) throw new Error('Дождитесь завершения текущей операции.');
    busy = true;
    try { return await action(); }
    finally { busy = false; }
}

async function stageMedia(req, kind) {
    const limit = kind === 'video' ? videoLimit : coverLimit;
    const tooLarge = kind !== 'video' ? 'Выберите изображение до 25 МБ.' : 'Выберите исходник размером до 4 ГБ.';
    const size = Number(req.headers['content-length']);
    if (size > limit) throw new Error(tooLarge);
    const directory = await mkdtemp(join(tmpdir(), 'gleb-portfolio-'));
    const input = join(directory, 'source');
    let bytes = 0;
    try {
        await pipeline(req, new Transform({
            transform(chunk, _encoding, done) {
                bytes += chunk.length;
                done(bytes > limit ? new Error(tooLarge) : null, chunk);
            },
        }), createWriteStream(input, { flags: 'wx' }));
        if (!bytes) throw new Error('Файл пуст.');
        const upload = randomBytes(16).toString('hex');
        const timeout = setTimeout(() => {
            pending.delete(upload);
            void rm(directory, { recursive: true, force: true });
        }, 30 * 60 * 1000);
        timeout.unref();
        pending.set(upload, { input, directory, timeout, kind });
        return { upload };
    } catch (error) {
        await rm(directory, { recursive: true, force: true });
        throw error;
    }
}

function takeUpload(id, kind) {
    if (id == null) return null;
    const file = pending.get(id);
    if (file?.kind !== kind) throw new Error('Загрузите файл повторно.');
    return file;
}

async function writeAtomicJSON(path, value) {
    const target = join(repo, path);
    const filename = join(dirname(target), `.editor-${randomBytes(8).toString('hex')}.json`);
    try {
        await writeFile(filename, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx' });
        await rename(filename, target);
    } finally {
        await rm(filename, { force: true });
    }
}

const writeCatalog = projects => writeAtomicJSON(manifest, projects);

function ownedFolder(id) {
    if (typeof id !== 'string' || !/^[a-z0-9-]+$/.test(id)) throw new Error('Недопустимый ID работы.');
    return `assets/reels/${id}`;
}

function touchUpload(id, file) {
    clearTimeout(file.timeout);
    file.timeout = setTimeout(() => {
        pending.delete(id);
        void rm(file.directory, { recursive: true, force: true });
    }, 30 * 60 * 1000);
    file.timeout.unref();
}

async function prepareUpload({ id, upload, coverUpload, coverAt = null, budget = defaultBudget }) {
    const video = takeUpload(upload, 'video');
    if (!video) throw new Error('Выбери видео.');
    const cover = takeUpload(coverUpload, 'cover');
    if (!budgets.includes(budget)) throw new Error('Выбери размер видео.');
    const signature = JSON.stringify([id || null, budget, coverUpload || null, coverAt]);
    if (video.prepared?.signature === signature) {
        touchUpload(upload, video);
        if (cover) touchUpload(coverUpload, cover);
        return video.prepared.summary;
    }
    clearTimeout(video.timeout);
    if (cover) clearTimeout(cover.timeout);
    const directory = await mkdtemp(join(video.directory, 'encoded-'));
    try {
        video.stage = 'Читаю параметры исходника…';
        const old = video.prepared;
        let summary;
        if (old?.budget === budget) {
            video.stage = 'Обновляю обложку…';
            for (const filename of [projectFiles.video, projectFiles.preview]) {
                await copyFile(join(old.directory, filename), join(directory, filename));
            }
            const poster = join(directory, projectFiles.poster);
            await preparePoster(join(directory, projectFiles.video), poster, old.summary.duration, { at: coverAt, image: cover?.input });
            summary = { ...old.summary, coverBytes: (await stat(poster)).size };
        } else {
            summary = await prepareProjectMedia(video.input, directory, { budget, coverAt, coverFile: cover?.input,
                onStage: message => { video.stage = message; } });
        }
        const project = id && !cover && coverAt == null ? (await catalog()).find(item => item.id === id) : null;
        const coverBytes = project?.poster ? (await stat(join(repo, project.poster))).size : summary.coverBytes;
        const media = randomBytes(8).toString('hex');
        video.prepared = { directory, summary: { ...summary, media, coverBytes, keepsCover: !!project?.poster,
            totalBytes: summary.bytes + summary.previewBytes + coverBytes }, signature, budget };
        if (old) await rm(old.directory, { recursive: true, force: true }).catch(() => {});
        return video.prepared.summary;
    } catch (error) {
        await rm(directory, { recursive: true, force: true });
        throw error;
    } finally {
        video.stage = '';
        touchUpload(upload, video);
        if (cover) touchUpload(coverUpload, cover);
    }
}

async function saveProject(data) {
    const title = localized(data.title, 'Название', true);
    const role = localized(data.role, 'Роль');
    const description = localized(data.description, 'Описание', false, 2500);
    const collection = data.collection === 'drone' ? 'drone' : 'post';
    const cover = takeUpload(data.coverUpload, 'cover');
    const video = takeUpload(data.upload, 'video');
    let savedSuccessfully = false;
    try {
        if (video) {
            await prepareUpload(data);
            const metadata = join(video.directory, 'metadata.json');
            await writeFile(metadata, JSON.stringify({ title, role, description, collection, position: data.position, replaceId: data.id,
                coverAt: data.coverAt, coverFile: cover?.input, notes: data.notes, prepared: video.prepared }));
            const id = await run(process.execPath, ['scripts/add-project.mjs', video.input, title.en, '', metadata]);
            const saved = (await catalog()).find(project => project.id === id);
            if (!saved) throw new Error('Добавленная работа не найдена в каталоге.');
            savedSuccessfully = true;
            return saved;
        }

        const projects = await catalog();
        const project = projects.find(item => item.id === data.id);
        if (!project) throw new Error('Работа не найдена.');
        const currentPosition = projects.filter(item => collectionOf(item) === collection).indexOf(project) + 1;
        const updated = { ...project, title, role, description, collection, notes: normalizeNotes(data.notes, project.duration) };
        const ordered = placeProject(projects, updated, data.position ?? Math.max(1, currentPosition));
        let newPoster;
        try {
            if (cover || data.coverAt != null) {
                const subpath = `${ownedFolder(project.id)}/poster-${randomBytes(5).toString('hex')}.webp`;
                newPoster = join(repo, subpath);
                await preparePoster(join(repo, project.source), newPoster, project.duration, { at: data.coverAt, image: cover?.input });
                if (!existsSync(newPoster)) throw new Error('Не удалось подготовить обложку.');
                updated.poster = subpath;
            }
            await writeCatalog(ordered);
        } catch (error) {
            if (newPoster) await rm(newPoster, { force: true });
            throw error;
        }
        savedSuccessfully = true;
        return updated;
    } finally {
        await Promise.all([[data.upload, video], [data.coverUpload, cover]].map(async ([id, file]) => {
            if (!file || !savedSuccessfully) return;
            clearTimeout(file.timeout);
            pending.delete(id);
            await rm(file.directory, { recursive: true, force: true });
        }));
    }
}

async function removeProject({ id }) {
    const projects = await catalog();
    const project = projects.find(item => item.id === id);
    if (!project) throw new Error('Работа не найдена.');
    const relative = ownedFolder(id);
    const remaining = projects.filter(item => item !== project);
    const shared = remaining.some(item => [item.source, item.poster, item.preview].some(path => path?.startsWith(relative + '/')));
    const directory = join(repo, relative);
    let archived;
    if (!shared && existsSync(directory)) {
        const trash = join(folder, '.trash');
        await mkdir(trash, { recursive: true });
        archived = join(trash, `${id}-${randomBytes(5).toString('hex')}`);
        await rename(directory, archived);
    }
    try {
        await writeCatalog(remaining);
    } catch (error) {
        if (archived) await rename(archived, directory);
        throw error;
    }
    return { id };
}

async function saveWebsite(changes) {
    const used = new Set();
    const result = await saveContent(repo, changes, async (upload, target, lossless) => {
        const file = takeUpload(upload, 'image');
        if (!file) throw new Error('Выберите изображение для загрузки.');
        const format = await run('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file', '-show_entries', 'format=format_name:format_tags=major_brand:stream=codec_name,width,height',
            '-select_streams', 'v:0', '-of', 'json', file.input]);
        const probe = JSON.parse(format);
        const stream = probe.streams?.[0];
        const stillFormat = /^(?:image2|png_pipe|jpeg_pipe|webp_pipe|gif|bmp_pipe|tiff_pipe|avif|ico|jxl_pipe)$/;
        const avif = stream?.codec_name === 'av1' && ['avif', 'avis'].includes(probe.format?.tags?.major_brand);
        if (!stream?.width || !stream.height || stream.width * stream.height > 64_000_000
            || (!avif && !stillFormat.test(probe.format?.format_name))) {
            throw new Error('Выберите изображение JPG, PNG, WebP, AVIF, GIF, BMP или TIFF размером до 64 мегапикселей.');
        }
        const frame = join(file.directory, 'frame.png');
        await run('ffmpeg', ['-v', 'error', '-y', '-protocol_whitelist', 'file', '-i', file.input, '-map', '0:v:0', '-frames:v', '1',
            '-vf', "scale=w='min(iw,2560)':h='min(ih,2560)':force_original_aspect_ratio=decrease,format=rgba",
            '-update', '1', frame]);
        await webp(frame, target, { lossless });
        await stat(target);
        used.add(upload);
    });
    await Promise.all([...used].map(async upload => {
        const file = pending.get(upload);
        if (!file) return;
        clearTimeout(file.timeout);
        pending.delete(upload);
        await rm(file.directory, { recursive: true, force: true }).catch(() => {});
    }));
    return result;
}

async function gitWithAccess(args) {
    const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
    const sibling = resolve(repo, '..');
    const portable = join(sibling, 'github-cli');
    const release = existsSync(portable) && readdirSync(portable).find(name => name.startsWith('gh_'));
    const bundled = release && join(portable, release, 'bin', 'gh');
    const credentials = join(sibling, 'github-cli-state');
    if (bundled && existsSync(bundled) && existsSync(credentials)) {
        return run('git', ['-c', 'credential.helper=', '-c', `credential.helper=!"${bundled}" auth git-credential`, ...args],
            { ...env, GH_CONFIG_DIR: credentials });
    }
    return run('git', args, env);
}

async function publish() {
    if (await git('config', '--get', 'remote.origin.url') !== 'https://github.com/uralsocket/uralsocket.github.io.git') {
        throw new Error('Адрес origin отличается от репозитория gleb.day.');
    }
    await gitWithAccess(['fetch', 'origin', 'main']);
    await git('merge-base', '--is-ancestor', 'FETCH_HEAD', 'HEAD').catch(() => {
        throw new Error('На GitHub появились новые изменения. Сначала синхронизируйте рабочую копию.');
    });
    const localCommits = (await git('log', '--format=%s', 'FETCH_HEAD..HEAD')).split('\n').filter(Boolean);
    if (localCommits.some(subject => subject !== publishCommit)) {
        throw new Error('В этой копии есть другие неопубликованные коммиты.');
    }
    const projects = await catalog();
    const websiteFiles = contentPaths(await readContent(repo));
    const media = projects.flatMap(project => [project.source, project.poster, project.preview]).filter(path =>
        typeof path === 'string' && /^assets\/reels\/[a-z0-9-]+\/[a-z0-9-]+\.(?:mp4|jpg|webp)$/.test(path));
    const allowed = new Set([...catalogFiles, ...websiteFiles, ...media]);
    const old = JSON.parse(await git('show', `HEAD:${manifest}`));
    const removed = old.filter(previous => !projects.some(project => project.id === previous.id));
    const deletedFolders = removed.map(project => ownedFolder(project.id) + '/');
    const deleted = (await git('diff', '--name-only', '--diff-filter=D', 'HEAD')).split('\n')
        .filter(path => deletedFolders.some(folder => path.startsWith(folder)));
    const changed = (await git('diff', '--name-only', 'HEAD') + '\n' +
        await git('ls-files', '--others', '--exclude-standard')).split('\n');
    const paths = [...new Set([...changed.filter(path => allowed.has(path)), ...deleted])];
    if (paths.length) {
        for (const path of paths) {
            const target = join(repo, path);
            if (!deleted.includes(path) && realpathSync(target) !== target) {
                throw new Error('Публиковать можно только обычные файлы сайта.');
            }
        }
        await git('--literal-pathspecs', 'add', '--', ...paths);
        await git('--literal-pathspecs', 'commit', '--only', '-m', publishCommit, '--', ...paths);
    }
    if (!paths.length && !localCommits.length) return { alreadyLive: true };
    await gitWithAccess(['push', 'origin', 'HEAD:main']);
    return { commit: await git('rev-parse', '--short', 'HEAD') };
}

async function serveProjectFile(req, res, file) {
    const { size } = await stat(file);
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    const start = range ? Number(range[1]) : 0;
    const end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end || start < 0) {
        res.writeHead(416, { 'Content-Range': `bytes */${size}` });
        return res.end();
    }
    const contentType = file.endsWith('.mp4') ? 'video/mp4'
        : file.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
    res.writeHead(range ? 206 : 200, { 'Content-Type': contentType, 'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1, ...(range && { 'Content-Range': `bytes ${start}-${end}/${size}` }) });
    createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
}

const assets = new Map([
    ['/', ['index.html', 'text/html; charset=utf-8']],
    ['/editor.css', ['editor.css', 'text/css; charset=utf-8']],
    ['/editor.js', ['editor.js', 'text/javascript; charset=utf-8']],
    ['/site-editor.js', ['site-editor.js', 'text/javascript; charset=utf-8']],
    ['/gallery-settings.mjs', ['../js/gallery-settings.mjs', 'text/javascript; charset=utf-8']],
    ['/wall.js', ['../js/project-wall.js', 'text/javascript; charset=utf-8']],
]);

const server = createServer(async (req, res) => {
    const origin = `http://127.0.0.1:${server.address().port}`;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; media-src 'self' blob:; img-src 'self' blob:; frame-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    try {
        if (req.headers.host !== new URL(origin).host || (req.headers.origin && req.headers.origin !== origin)
            || (req.method !== 'GET' && req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
            return json(res, 403, { error: 'Откройте редактор по локальной ссылке.' });
        }
        const url = new URL(req.url, origin);
        if (url.origin !== origin) return json(res, 403, { error: 'Неверный адрес запроса.' });
        const asset = assets.get(url.pathname);
        if (req.method === 'GET' && asset) {
            res.writeHead(200, { 'Content-Type': asset[1] });
            return res.end(await readFile(join(folder, asset[0])));
        }

        const staged = /^\/project-preview\/([a-f0-9]{32})\/([a-f0-9]{16})\/(video\.mp4|poster\.webp|preview\.webp)$/.exec(url.pathname);
        const projectAsset = /^\/assets\/reels\/[a-z0-9-]+\/(?:video(?:-[a-f0-9]{10})?\.mp4|(?:poster|preview)(?:-(?:sharp|[a-f0-9]{10}))?\.(?:jpg|webp))$/.test(url.pathname);
        if (req.method === 'GET' && (staged || projectAsset)) {
            const cookie = staged ? 'gleb-staged' : 'gleb-editor';
            if (!hasCookie(req, cookie, mediaKey)) return json(res, 401, { error: 'Сессия редактора закрыта.' });
            if (!staged) {
                const file = join(repo, url.pathname.slice(1));
                if (await realpath(file).catch(() => null) !== file) return json(res, 404, { error: 'Файл не найден.' });
                return await serveProjectFile(req, res, file);
            }
            const prepared = pending.get(staged[1])?.prepared;
            if (prepared?.summary.media !== staged[2]) return json(res, 404, { error: 'Предпросмотр устарел.' });
            return await serveProjectFile(req, res, join(prepared.directory, staged[3]));
        }
        if (req.method === 'GET' && url.pathname.startsWith('/site-preview/')) {
            if (!hasCookie(req, 'gleb-preview', previewKey)) return json(res, 401, { error: 'Откройте предпросмотр из кабинета.' });
            return await servePreview(repo, req, res, url.pathname.slice('/site-preview'.length));
        }
        if (!authenticated(req)) return json(res, 401, { error: 'Запустите редактор с Мака, чтобы получить ссылку доступа.' });
        if (req.method === 'GET' && url.pathname === '/api/projects') {
            res.setHeader('Set-Cookie', [
                `gleb-editor=${mediaKey}; HttpOnly; SameSite=Strict; Path=/assets/reels/`,
                `gleb-staged=${mediaKey}; HttpOnly; SameSite=Strict; Path=/project-preview/`,
            ]);
            return json(res, 200, await catalog());
        }
        if (req.method === 'GET' && url.pathname === '/api/gallery-layouts') return json(res, 200, await galleryLayouts());
        if (req.method === 'POST' && url.pathname === '/api/gallery-layouts') {
            return json(res, 200, await exclusive(async () => saveLayout(await readJSON(req))));
        }
        if (req.method === 'GET' && url.pathname === '/api/site-content') {
            res.setHeader('Set-Cookie', `gleb-preview=${previewKey}; HttpOnly; SameSite=Strict; Path=/site-preview/`);
            return json(res, 200, await readContent(repo));
        }
        if (req.method === 'POST' && url.pathname === '/api/site-content') {
            return json(res, 200, await exclusive(async () => saveWebsite(await readJSON(req, 1024 * 1024))));
        }
        if (req.method === 'POST' && url.pathname === '/api/site-image') {
            return json(res, 201, await exclusive(() => stageMedia(req, 'image')));
        }
        if (req.method === 'POST' && url.pathname === '/api/upload') return json(res, 201, await exclusive(() => stageMedia(req, 'video')));
        if (req.method === 'POST' && url.pathname === '/api/cover') return json(res, 201, await exclusive(() => stageMedia(req, 'cover')));
        if (req.method === 'POST' && url.pathname === '/api/remove') return json(res, 200, await exclusive(async () => removeProject(await readJSON(req))));
        if (req.method === 'GET' && url.pathname === '/api/prepare-status') {
            const video = pending.get(url.searchParams.get('upload'));
            return json(res, 200, { stage: video?.stage || '' });
        }
        if (req.method === 'POST' && url.pathname === '/api/prepare') {
            return json(res, 200, await exclusive(async () => prepareUpload(await readJSON(req))));
        }
        if (req.method === 'POST' && url.pathname === '/api/save') return json(res, 200, await exclusive(async () => saveProject(await readJSON(req))));
        if (req.method === 'POST' && url.pathname === '/api/publish') return json(res, 200, await exclusive(publish));
        json(res, 404, { error: 'Страница не найдена.' });
    } catch (error) {
        if (!res.headersSent) json(res, 400, { error: error.message });
        else res.destroy();
    }
});

server.requestTimeout = 0;
server.listen(0, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${server.address().port}/#${key}`;
    if (process.argv.includes('--no-open')) process.stdout.write(`${url}\n`);
    else if (process.platform === 'darwin') {
        const browser = spawn('open', [url], { stdio: 'ignore' });
        browser.on('error', () => process.stderr.write('Не удалось открыть браузер.\n'));
        process.stdout.write('Редактор запущен. Закройте это окно после работы.\n');
    } else process.stdout.write(`${url}\n`);
});
