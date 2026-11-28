import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { prepareProjectMedia, projectFiles } from './project-media.mjs';
import { collectionOf, localized, normalizeNotes, placeProject } from '../_editor/notes.mjs';

const [source, name, role = '', metadataPath] = process.argv.slice(2);
const options = metadataPath ? JSON.parse(readFileSync(metadataPath, 'utf8')) : {};
const title = localized(options.title || { ru: name, en: name }, 'Название', true);
const credit = localized(options.role || { ru: role, en: role }, 'Роль');
const collection = options.collection === 'drone' ? 'drone' : 'post';
if (!source || !name?.trim() || !existsSync(source) || !statSync(source).isFile()) {
    process.stderr.write('Usage: pnpm run add-project "/path/to/video.mov" "Project name" ["Role"]\n');
    process.exit(1);
}

function run(command, args, capture = false) {
    const run = spawnSync(command, args, {
        encoding: 'utf8',
        stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    });
    if (run.error) throw run.error;
    if (run.status !== 0) throw new Error(`${command} failed with exit code ${run.status}`);
    return run.stdout;
}

const manifest = 'assets/projects.json';
const original = readFileSync(manifest, 'utf8');
let projects = JSON.parse(original);
const stem = (title.en.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '').slice(0, 52) || 'project');
const directory = 'assets/reels';
mkdirSync(directory, { recursive: true });
const existing = options.replaceId && projects.find(project => project.id === options.replaceId);
if (options.replaceId && (!existing || !/^[a-z0-9-]+$/.test(existing.id))) throw new Error('Работа не найдена.');
let id = existing?.id || stem;
if (!existing) {
    for (let suffix = 2; existsSync(join(directory, id)) || projects.some(project => project.id === id); suffix++) {
        id = `${stem}-${suffix}`;
    }
}

const destination = join(directory, id);
const temporary = mkdtempSync(join(directory, '.prepare-'));
const nextManifest = `${temporary}.json`;
const moved = [];
const suffix = existing ? '-' + randomBytes(5).toString('hex') : '';
const files = Object.fromEntries(Object.entries(projectFiles).map(([key, filename]) =>
    [key, filename.replace('.', suffix + '.')]));
let changed = false;
try {
    const prepared = options.prepared?.summary || await prepareProjectMedia(resolve(source), temporary, options);
    const keepPoster = existing && options.coverAt == null && !options.coverFile;
    if (keepPoster) delete files.poster;
    if (options.prepared || suffix) {
        for (const [key, filename] of Object.entries(files)) {
            const input = join(options.prepared?.directory || temporary, projectFiles[key]);
            const target = join(temporary, filename);
            if (options.prepared) copyFileSync(input, target);
            else renameSync(input, target);
        }
    }
    if (!options.prepared && keepPoster) rmSync(join(temporary, projectFiles.poster), { force: true });
    for (const name of ['video.mp4.pass-0.log', 'video.mp4.pass-0.log.mbtree']) {
        rmSync(join(temporary, name), { force: true });
    }
    const { width, height, duration, frames } = prepared;

    const description = localized(options.description, 'Описание', false, 2500);
    const record = {
        id, title, collection,
        source: join(destination, files.video), poster: keepPoster ? existing.poster : join(destination, files.poster),
        preview: join(destination, files.preview), frames, width, height, duration,
        ...(credit ? { role: credit } : {}),
        ...(description && { description }),
    };
    const notes = normalizeNotes(options.notes || [], duration);
    if (notes.length) record.notes = notes;
    const firstPlaceholder = projects.findIndex(project => project.placeholder && collectionOf(project) === collection);
    if (!existing && firstPlaceholder >= 0) projects.splice(firstPlaceholder, 1);
    projects = placeProject(projects, record, options.position ?? 1);

    writeFileSync(nextManifest, `${JSON.stringify(projects, null, 2)}\n`);
    if (existing) {
        for (const file of Object.values(files)) {
            const target = join(destination, file);
            renameSync(join(temporary, file), target);
            moved.push(target);
        }
    } else {
        renameSync(temporary, destination);
        moved.push(destination);
    }
    renameSync(nextManifest, manifest);
    changed = true;
    if (!metadataPath) run('pnpm', ['run', 'build']);
    process.stdout.write(metadataPath ? `${record.id}\n` : `Added "${record.title.en}" from ${basename(source)}.\n`);
} catch (error) {
    if (changed) writeFileSync(manifest, original);
    for (const path of moved) rmSync(path, { recursive: true, force: true });
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
} finally {
    rmSync(temporary, { recursive: true, force: true });
    rmSync(nextManifest, { force: true });
}
