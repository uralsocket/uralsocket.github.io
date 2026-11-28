import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { localized, normalizeNotes } from '../_editor/notes.mjs';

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
const projects = JSON.parse(original);
const stem = (title.en.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '').slice(0, 52) || 'project');
const directory = 'assets/reels';
let id = stem;
for (let suffix = 2; existsSync(join(directory, id)) || projects.some(project => project.id === id); suffix++) {
    id = `${stem}-${suffix}`;
}

const destination = join(directory, id);
const temporary = mkdtempSync(join(directory, '.prepare-'));
const nextManifest = `${temporary}.json`;
let moved = false;
let changed = false;
try {
    const video = join(temporary, 'video.mp4');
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

    const frames = 36;
    run('ffmpeg', [...ffmpeg, '-ss', String(duration * .22), '-i', video,
        '-vf', "scale='min(720,iw)':'min(720,ih)':force_original_aspect_ratio=decrease",
        '-frames:v', '1', '-c:v', 'mjpeg', '-q:v', '3', '-update', '1', join(temporary, 'poster.jpg')]);
    const thumbnailFilter = "scale='min(192,iw)':'min(192,ih)':force_original_aspect_ratio=decrease";
    run('ffmpeg', [...ffmpeg, '-i', video,
        '-vf', `${thumbnailFilter},fps=${frames / duration}:start_time=0,tpad=stop_mode=clone:stop=2,tile=6x6`,
        '-frames:v', '1', '-c:v', 'mjpeg', '-q:v', '5', '-update', '1', join(temporary, 'preview.jpg')]);
    for (const file of ['poster.jpg', 'preview.jpg']) {
        if (!existsSync(join(temporary, file))) throw new Error(`Could not create ${file}.`);
    }

    const record = {
        id, title, collection,
        source: `${destination}/video.mp4`, poster: `${destination}/poster.jpg`,
        preview: `${destination}/preview.jpg`, frames, width, height, duration,
        ...(credit ? { role: credit } : {}),
    };
    const notes = normalizeNotes(options.notes || [], duration);
    if (notes.length) record.notes = notes;
    const firstPlaceholder = projects.findIndex(project => project.placeholder && (project.collection || 'post') === collection);
    if (firstPlaceholder >= 0) projects.splice(firstPlaceholder, 1);
    projects.unshift(record);

    writeFileSync(nextManifest, `${JSON.stringify(projects, null, 2)}\n`);
    renameSync(temporary, destination);
    moved = true;
    renameSync(nextManifest, manifest);
    changed = true;
    if (!metadataPath) run('pnpm', ['run', 'build']);
    process.stdout.write(`Added "${record.title.en}" from ${basename(source)}.\n`);
} catch (error) {
    if (changed) writeFileSync(manifest, original);
    if (moved) rmSync(destination, { recursive: true, force: true });
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
} finally {
    rmSync(temporary, { recursive: true, force: true });
    rmSync(nextManifest, { force: true });
}
