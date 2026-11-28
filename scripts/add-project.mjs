import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { collectionOf, localized, normalizeNotes, placeProject, posterArguments } from '../_editor/notes.mjs';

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
const files = { video: `video${suffix}.mp4`, poster: `poster${suffix}.jpg`, preview: `preview${suffix}.jpg` };
let changed = false;
try {
    const video = join(temporary, files.video);
    const ffmpeg = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y'];
    run('ffmpeg', [...ffmpeg, '-i', resolve(source), '-map', '0:v:0', '-map', '0:a:0?',
        '-vf', "scale='min(1920,iw)':'min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2:reset_sar=1",
        '-c:v', 'libx264', '-crf', '23', '-preset', 'medium', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', video]);
    if (statSync(video).size > 95 * 1024 * 1024) {
        throw new Error('The encoded video exceeds the repository media limit (95 MiB).');
    }

    const output = run('ffprobe', ['-v', 'error', '-select_streams', 'v:0',
        '-show_entries', 'stream=width,height,duration:format=duration', '-of', 'json', video], true);
    const metadata = JSON.parse(output);
    const { width, height, duration: streamDuration } = metadata.streams[0];
    const duration = Number(streamDuration || metadata.format.duration);
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('Video duration could not be read.');

    const frames = 48;
    const keepPoster = existing && options.coverAt == null && !options.coverFile;
    if (!keepPoster) run('ffmpeg', posterArguments(video, join(temporary, files.poster), duration,
        { at: options.coverAt, image: options.coverFile }));
    if (keepPoster) delete files.poster;
    const thumbnailFilter = "scale='min(480,iw)':'min(480,ih)':force_original_aspect_ratio=decrease";
    run('ffmpeg', [...ffmpeg, '-i', video,
        '-vf', `${thumbnailFilter},fps=${frames / duration}:start_time=0,tpad=stop_mode=clone:stop=2,tile=6x8`,
        '-frames:v', '1', '-c:v', 'mjpeg', '-q:v', '3', '-update', '1', join(temporary, files.preview)]);
    for (const file of Object.values(files)) {
        if (!existsSync(join(temporary, file))) throw new Error(`Could not create ${file}.`);
    }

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
