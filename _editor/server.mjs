import { randomBytes, timingSafeEqual } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { createReadStream, createWriteStream, existsSync, readdirSync } from 'node:fs';
import { mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { localized, normalizeNotes } from './notes.mjs';

const folder = dirname(fileURLToPath(import.meta.url));
const repo = resolve(folder, '..');
const manifest = 'assets/projects.json';
const catalogFiles = [manifest];
const command = promisify(execFile);
const key = randomBytes(32).toString('hex');
const publishCommit = 'Update portfolio from editor';
const limit = 4 * 1024 ** 3;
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

function json(res, status, value) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(value));
}

function authenticated(req) {
    const header = Buffer.from(req.headers.authorization || '');
    const expected = Buffer.from(`Bearer ${key}`);
    return header.length === expected.length && timingSafeEqual(header, expected);
}

async function readJSON(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
        size += chunk.length;
        if (size > 128 * 1024) throw new Error('Слишком большой объём данных.');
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

async function stageVideo(req) {
    const size = Number(req.headers['content-length']);
    if (size > limit) throw new Error('Выберите исходник размером до 4 ГБ.');
    const directory = await mkdtemp(join(tmpdir(), 'gleb-portfolio-'));
    const input = join(directory, 'source-video');
    let bytes = 0;
    try {
        await pipeline(req, new Transform({
            transform(chunk, _encoding, done) {
                bytes += chunk.length;
                done(bytes > limit ? new Error('Выберите исходник размером до 4 ГБ.') : null, chunk);
            },
        }), createWriteStream(input, { flags: 'wx' }));
        if (!bytes) throw new Error('Файл пуст.');
        const upload = randomBytes(16).toString('hex');
        const timeout = setTimeout(() => {
            pending.delete(upload);
            void rm(directory, { recursive: true, force: true });
        }, 30 * 60 * 1000);
        timeout.unref();
        pending.set(upload, { input, directory, timeout });
        return { upload };
    } catch (error) {
        await rm(directory, { recursive: true, force: true });
        throw error;
    }
}

async function saveProject(data) {
    const title = localized(data.title, 'Название', true);
    const role = localized(data.role, 'Роль');
    const collection = data.collection === 'drone' ? 'drone' : 'post';
    if (data.upload) {
        const file = pending.get(data.upload);
        if (!file) throw new Error('Загрузите файл повторно.');
        clearTimeout(file.timeout);
        const metadata = join(file.directory, 'metadata.json');
        await writeFile(metadata, JSON.stringify({ title, role, collection, notes: data.notes }));
        try {
            await run(process.execPath, ['scripts/add-project.mjs', file.input, title.en, '', metadata]);
        } finally {
            pending.delete(data.upload);
            await rm(file.directory, { recursive: true, force: true });
        }
        return (await catalog())[0];
    }

    const projects = await catalog();
    const project = projects.find(item => item.id === data.id);
    if (!project) throw new Error('Работа не найдена.');
    const updated = { ...project, title, role, collection, notes: normalizeNotes(data.notes, project.duration) };
    projects[projects.indexOf(project)] = updated;
    const filename = join(repo, 'assets', '.projects-editor-next.json');
    await writeFile(filename, `${JSON.stringify(projects, null, 2)}\n`);
    await rename(filename, join(repo, manifest));
    return updated;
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
    const allowed = new Set([...catalogFiles, ...projects.flatMap(({ source, poster, preview }) => [source, poster, preview])]);
    const paths = [...new Set((await git('diff', '--name-only', 'HEAD') + '\n' +
        await git('ls-files', '--others', '--exclude-standard')).split('\n'))].filter(path => allowed.has(path));
    if (paths.length) {
        await git('add', '--', ...paths);
        await git('commit', '--only', '-m', publishCommit, '--', ...paths);
    }
    if (!paths.length && !localCommits.length) return { alreadyLive: true };
    await gitWithAccess(['push', 'origin', 'HEAD:main']);
    return { commit: await git('rev-parse', '--short', 'HEAD') };
}

const assets = new Map([
    ['/', ['index.html', 'text/html; charset=utf-8']],
    ['/editor.css', ['editor.css', 'text/css; charset=utf-8']],
    ['/editor.js', ['editor.js', 'text/javascript; charset=utf-8']],
]);

const server = createServer(async (req, res) => {
    const origin = `http://127.0.0.1:${server.address().port}`;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; media-src 'self' blob:; img-src 'self' blob:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    try {
        if (req.headers.host !== new URL(origin).host || (req.headers.origin && req.headers.origin !== origin)) {
            return json(res, 403, { error: 'Откройте редактор по локальной ссылке.' });
        }
        const url = new URL(req.url, origin);
        const asset = assets.get(url.pathname);
        if (req.method === 'GET' && asset) {
            res.writeHead(200, { 'Content-Type': asset[1] });
            return res.end(await readFile(join(folder, asset[0])));
        }

        if (req.method === 'GET' && /^\/assets\/reels\/[a-z0-9-]+\/video\.mp4$/.test(url.pathname)) {
            const cookie = (req.headers.cookie || '').split('; ').find(value => value.startsWith('gleb-editor='))?.slice(12);
            if (cookie !== key) return json(res, 401, { error: 'Сессия редактора закрыта.' });
            const file = join(repo, url.pathname.slice(1));
            const { size } = await stat(file);
            const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
            const start = range ? Number(range[1]) : 0;
            const end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
            if (start > end || start < 0) {
                res.writeHead(416, { 'Content-Range': `bytes */${size}` });
                return res.end();
            }
            res.writeHead(range ? 206 : 200, { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes',
                'Content-Length': end - start + 1, ...(range && { 'Content-Range': `bytes ${start}-${end}/${size}` }) });
            createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
            return;
        }
        if (!authenticated(req)) return json(res, 401, { error: 'Запустите редактор с Мака, чтобы получить ссылку доступа.' });
        if (req.method === 'GET' && url.pathname === '/api/projects') {
            res.setHeader('Set-Cookie', `gleb-editor=${key}; HttpOnly; SameSite=Strict; Path=/assets/reels/`);
            return json(res, 200, await catalog());
        }
        if (req.method === 'POST' && url.pathname === '/api/upload') return json(res, 201, await exclusive(() => stageVideo(req)));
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
