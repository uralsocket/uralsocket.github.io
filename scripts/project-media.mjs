import { execFile } from 'node:child_process';
import { rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const mib = 1024 ** 2;
export const budgets = [24, 48, 90];
export const defaultBudget = 48;
export const projectFiles = { video: 'video.mp4', poster: 'poster.webp', preview: 'preview.webp' };
const frames = 48;
const mediaOptions = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y'];
const input = source => ['-protocol_whitelist', 'file', '-i', source];

async function run(program, args, maxBuffer = 4 * mib) {
    try {
        return (await exec(program, args, { maxBuffer })).stdout;
    } catch (error) {
        throw new Error(error.stderr?.trim() || error.message, { cause: error });
    }
}

const ffmpeg = args => run('ffmpeg', [...mediaOptions, ...args]);

async function probe(source, packets = false) {
    const args = ['-v', 'error', '-protocol_whitelist', 'file', ...(packets ? ['-count_packets'] : []),
        '-show_entries', 'format=duration:stream=codec_type,codec_name,profile,width,height,pix_fmt,sample_aspect_ratio,color_range,color_space,color_transfer,color_primaries,duration,avg_frame_rate,nb_read_packets,start_time:stream_side_data=rotation',
        '-of', 'json', source];
    const data = JSON.parse(await run('ffprobe', args));
    const video = data.streams.find(stream => stream.codec_type === 'video');
    const audio = data.streams.find(stream => stream.codec_type === 'audio');
    const duration = Number(video?.duration || data.format?.duration);
    if (!video?.width || !video.height || !Number.isFinite(duration) || duration <= 0) {
        throw new Error('Не удалось прочитать видеодорожку и её длительность.');
    }
    const [numerator, denominator] = (video.avg_frame_rate || '0/1').split('/').map(Number);
    return { video, audio, duration, fps: numerator / denominator || 25 };
}

async function timestamps(source) {
    const data = await run('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file', '-select_streams', 'v:0',
        '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', source], 32 * mib);
    return data.trim().split('\n').map(row => Number.parseFloat(row)).filter(Number.isFinite).sort((a, b) => a - b);
}

async function verifyTiming(source, target) {
    const [original, result] = await Promise.all([timestamps(source), timestamps(target)]);
    if (!original.length) return;
    const shift = result[0] - original[0];
    if (result.length !== original.length || original.some((at, index) => Math.abs(result[index] - at - shift) > .015)) {
        throw new Error('Временные метки кадров после обработки изменились.');
    }
}

function tagsFor(video) {
    const names = { color_primaries: 'color_primaries', color_transfer: 'color_trc', color_space: 'colorspace', color_range: 'color_range' };
    return Object.entries(names).flatMap(([key, option]) => video[key] && !['unknown', 'unspecified', 'reserved'].includes(video[key])
        ? ['-' + option, video[key]] : []);
}

function fitVideo(edge, video) {
    const range = ['pc', 'tv'].includes(video.color_range) ? ':out_range=' + video.color_range : '';
    return `scale=w='min(${edge},iw)':h='min(${edge},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2:reset_sar=1${range}`;
}

async function encodedVideo(source, target, budget, onStage) {
    const original = await probe(source, true);
    const { video, audio, duration } = original;
    if (['smpte2084', 'arib-std-b67'].includes(video.color_transfer)) {
        throw new Error('Видео в HDR. Для точного цвета на сайте выгрузи SDR-версию в Rec.709.');
    }
    const size = (await stat(source)).size;
    const canCopy = size < budget * mib && video.codec_name === 'h264' && video.pix_fmt === 'yuv420p'
        && Math.max(video.width, video.height) <= 1920 && ['1:1', 'N/A', undefined].includes(video.sample_aspect_ratio)
        && !video.side_data_list?.some(item => item.rotation)
        && (!audio || (audio.codec_name === 'aac' && audio.profile === 'LC'));
    const mapping = [...input(source), '-map', '0:v:0', '-map', '0:a:0?', '-map_metadata', '-1', '-map_chapters', '-1'];
    const audioOptions = ['-c:a', 'aac', '-b:a', '160k'];
    let copied = false;
    if (canCopy) {
        onStage('Упаковываю MP4 без повторного сжатия…');
        try {
            await ffmpeg([...mapping, '-c', 'copy', '-movflags', '+faststart', target]);
            copied = (await stat(target)).size <= budget * mib;
        } catch {
            await rm(target, { force: true });
        }
    }
    if (!copied) {
        onStage('Кодирую видео для сайта…');
        const encode = edge => ['-vf', fitVideo(edge, video), '-fps_mode', 'passthrough', '-enc_time_base', 'demux',
            '-c:v', 'libx264', '-preset', 'slow', '-pix_fmt', 'yuv420p', ...tagsFor(video)];
        await ffmpeg([...mapping, ...encode(1920), '-crf', '20', ...audioOptions, '-movflags', '+faststart', target]);
        if ((await stat(target)).size > budget * mib) {
            onStage('Подбираю сжатие под выбранный размер · проход 1 из 2…');
            const videoKbps = Math.floor(budget * mib * 8 * .97 / duration / 1000 - (audio ? 160 : 0));
            if (videoKbps < 250) throw new Error('Для такой длительности выбери больший лимит или укороти ролик.');
            const edge = videoKbps < 900 ? 960 : videoKbps < 2200 ? 1280 : 1920;
            const rate = [...encode(edge), '-b:v', videoKbps + 'k', '-passlogfile', target + '.pass'];
            await ffmpeg([...mapping, ...rate, '-pass', '1', '-an', '-f', 'null', '/dev/null']);
            onStage('Подбираю сжатие под выбранный размер · проход 2 из 2…');
            await ffmpeg([...mapping, ...rate, '-pass', '2', ...audioOptions, '-movflags', '+faststart', target]);
        }
    }
    onStage('Проверяю длительность, кадры и цвет…');
    const result = await probe(target, true);
    const allowedDrift = Math.max(.08, 2 / original.fps);
    const comparePackets = ['h264', 'hevc', 'prores', 'vp8', 'vp9', 'av1'].includes(video.codec_name);
    if (Math.abs(result.duration - duration) > allowedDrift || Boolean(result.audio) !== Boolean(audio)
        || (comparePackets && video.nb_read_packets && result.video.nb_read_packets !== video.nb_read_packets)) {
        throw new Error('Тайминг или число кадров после обработки изменились. Проверь исходный экспорт.');
    }
    if (comparePackets) await verifyTiming(source, target);
    for (const name of ['color_primaries', 'color_transfer', 'color_space']) {
        if (video[name] && !['unknown', 'unspecified', 'reserved'].includes(video[name]) && video[name] !== result.video[name]) {
            throw new Error('При обработке изменились данные о цвете.');
        }
    }
    const bytes = (await stat(target)).size;
    if (bytes > budget * mib) throw new Error('MP4 превышает заданный размер. Выбери больший лимит или укороти ролик.');
    return { width: result.video.width, height: result.video.height, duration: result.duration, copied, bytes, inputBytes: size };
}

export async function webp(source, target, { quality = 86, lossless = false } = {}) {
    try {
        await run('cwebp', ['-quiet', ...(lossless ? ['-lossless', '-exact'] : ['-q', String(quality), '-sharp_yuv']),
            '-m', '6', source, '-o', target]);
    } catch (error) {
        if (error.cause?.code === 'ENOENT') throw new Error('Для обработки изображений установи WebP (cwebp).');
        throw error;
    }
}

export async function preparePoster(source, target, duration, { at, image } = {}) {
    const time = at == null ? duration * .22 : Number(at);
    if (!image && (!Number.isFinite(time) || time < 0 || time >= duration)) throw new Error('Выбери кадр внутри ролика.');
    const png = target + '.png';
    try {
        await ffmpeg([...(image ? [] : ['-ss', String(Math.min(time, Math.max(0, duration - .06)))]),
            ...input(image || source), '-map', '0:v:0', '-frames:v', '1',
            '-vf', "scale=w='min(iw,1200)':h='min(ih,1200)':force_original_aspect_ratio=decrease,format=rgba",
            '-update', '1', png]);
        await webp(png, target, { quality: 88 });
    } finally {
        await rm(png, { force: true });
    }
}

export async function prepareProjectMedia(source, directory, { budget = defaultBudget, coverAt, coverFile, onStage = () => {} } = {}) {
    if (!budgets.includes(budget)) throw new Error('Выбери допустимый размер видео.');
    const path = key => join(directory, projectFiles[key]);
    const video = await encodedVideo(source, path('video'), budget, onStage);
    onStage('Готовлю обложку и WebP-кадры для скраббинга…');
    await preparePoster(path('video'), path('poster'), video.duration, { at: coverAt, image: coverFile });
    const sheet = path('preview') + '.png';
    try {
        const sample = `scale=w='min(480,iw)':h='min(480,ih)':force_original_aspect_ratio=decrease,fps=${frames / video.duration}:start_time=0,tpad=stop_mode=clone:stop=2,tile=6x8`;
        await ffmpeg([...input(path('video')), '-vf', sample, '-frames:v', '1', '-update', '1', sheet]);
        await webp(sheet, path('preview'), { quality: 84 });
    } finally {
        await rm(sheet, { force: true });
    }
    const coverBytes = (await stat(path('poster'))).size;
    const previewBytes = (await stat(path('preview'))).size;
    return { ...video, frames, coverBytes, previewBytes, totalBytes: video.bytes + coverBytes + previewBytes };
}
