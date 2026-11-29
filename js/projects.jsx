import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { gallerySettings } from './gallery-settings.mjs';
import { clamp, createWall, previewFrame } from './project-wall.js';

const gallery = document.getElementById('project-gallery');
const playingHeading = document.getElementById('portfolio-playing-title');
const galleryHeading = document.querySelector('#portfolio-title [data-i18n]');
const lessMotion = matchMedia('(prefers-reduced-motion: reduce)');
const languageOfPage = () => document.documentElement.lang === 'ru' ? 'ru' : 'en';
const locale = {
    en: { play: 'Play', pause: 'Pause', sound: 'Sound', timeline: 'Video position', empty: 'New work will appear here.',
        note: 'Editing note', description: 'Description', failed: 'The video could not be opened. Please try again.' },
    ru: { play: 'Смотреть', pause: 'Пауза', sound: 'Звук', timeline: 'Позиция в видео', empty: 'Здесь появятся новые работы.',
        note: 'Комментарий к монтажу', description: 'Описание', failed: 'Видео не открылось. Попробуйте ещё раз.' },
};

function timecode(seconds) {
    const value = Math.max(0, Math.floor(seconds || 0));
    return [Math.floor(value / 60), value % 60].map(part => String(part).padStart(2, '0')).join(':');
}

function aspectLabel({ width, height }) {
    for (const [ratio, name] of [[16 / 9, '16:9'], [9 / 16, '9:16'], [1, '1:1'], [4 / 3, '4:3']]) {
        if (Math.abs(width / height - ratio) < .013) return name;
    }
    return `${width}×${height}`;
}

function tileTitle(project, language) {
    return project.title[language] || project.title.en || project.title.ru;
}

function ProjectCard({ project, language, onSelect, onKeyDown, onFocus }) {
    const title = tileTitle(project, language);
    const role = project.role?.[language] || project.role?.en;
    const inDroneCollection = project.collection === 'drone';
    return (
        <article className={`project-card${project.width < project.height ? ' is-vertical' : ''}`} data-id={project.id}>
            <button className="project-tile" type="button"
                aria-label={`${locale[language].play} — ${title}`}
                onClick={event => onSelect(project, event)} onKeyDown={onKeyDown} onFocus={onFocus}>
                <span className="project-lens" style={{ '--clip-ratio': project.width / project.height }}>
                    <span className="project-surface">
                        <img className="project-poster" src={project.poster} alt="" decoding="async" draggable="false" />
                        <span className="project-preview" aria-hidden="true" />
                    </span>
                    {!inDroneCollection && <span className="project-format" aria-hidden="true">{aspectLabel(project)}</span>}
                    <span className="project-caption">
                        <span className="project-name">{title}</span>
                        {role && <span className="project-role">{role}</span>}
                    </span>
                    <span className="project-play" aria-hidden="true" />
                    <span className="project-scrub" aria-hidden="true">
                        <span className="project-time">{timecode(0)}</span>
                        <span className="project-track"><span className="project-marker" /></span>
                        <span>{timecode(project.duration)}</span>
                    </span>
                </span>
            </button>
        </article>
    );
}

function ProjectNote({ note, language }) {
    const { position } = note;
    return <p className={`project-note${position ? ' is-overlay' : ''}`}
        style={position && { '--note-x': `${position.x}%`, '--note-y': `${position.y}%` }}>
        {!position && <time>{timecode(note.at)}{note.at % 1 ? '.' + String(Math.round(note.at * 1000) % 1000).padStart(3, '0') : ''}</time>}
        <span>{note.text[language] || note.text.ru || note.text.en}</span>
    </p>;
}

function frameTransform(frame, projection) {
    return `translate3d(${frame.left - projection.left}px,${frame.top - projection.top}px,0) scale(${frame.width / projection.width},${frame.height / projection.height})`;
}

function ProjectGallery({ projects, layout }) {
    const [language, setLanguage] = useState(languageOfPage);
    const [playing, setPlaying] = useState(null);
    const [phase, setPhase] = useState(null);
    const [error, setError] = useState(false);
    const [muted, setMuted] = useState(false);
    const [visibleNotes, setVisibleNotes] = useState([]);
    const view = useRef(null);
    const plane = useRef(null);
    const wall = useRef(null);
    const projection = useRef(null);
    const curtain = useRef(null);
    const transport = useRef(null);
    const noteArea = useRef(null);
    const pause = useRef(null);
    const video = useRef(null);
    const slider = useRef(null);
    const elapsed = useRef(null);
    const active = useRef(null);
    const pointerFrame = useRef(0);
    const pointer = useRef(null);
    const stageBounds = useRef(null);
    const pointerDown = useRef(null);
    const playback = useRef(null);
    const savedTimes = useRef(new Map());
    const sprite = useRef(null);
    const restoringFocus = useRef(false);

    useLayoutEffect(() => {
        const invalidateBounds = () => { stageBounds.current = null; };
        window.addEventListener('scroll', invalidateBounds, { capture: true, passive: true });
        window.addEventListener('resize', invalidateBounds);
        wall.current = createWall(view.current, plane.current, projects, () => {
            invalidateBounds();
            if (active.current) placeLens(active.current);
        }, layout);
        const clip = video.current;
        return () => {
            const session = playback.current;
            playback.current = null;
            session?.animations?.forEach(animation => animation.cancel());
            sprite.current = null;
            clip.pause();
            window.removeEventListener('scroll', invalidateBounds, true);
            window.removeEventListener('resize', invalidateBounds);
            wall.current.destroy();
            cancelAnimationFrame(pointerFrame.current);
        };
    }, []);

    useEffect(() => {
        const update = () => setLanguage(languageOfPage());
        const chapter = gallery.closest('[data-scene]');
        const leave = () => {
            stageBounds.current = null;
            if (playback.current) closeProject();
            else clearPreview();
        };
        document.addEventListener('portfolio-languagechange', update);
        chapter.addEventListener('sceneleave', leave);
        return () => {
            document.removeEventListener('portfolio-languagechange', update);
            chapter.removeEventListener('sceneleave', leave);
        };
    }, []);

    useLayoutEffect(() => {
        if (!playing) return;
        playingHeading.textContent = tileTitle(playing, language);
        playingHeading.title = playingHeading.textContent;
        playingHeading.hidden = false;
        galleryHeading.hidden = true;
        return () => {
            playingHeading.hidden = true;
            galleryHeading.hidden = false;
        };
    }, [playing, language]);

    function clearPreview() {
        if (!active.current) return;
        active.current.node.classList.remove('has-preview-frame', 'is-preview');
        active.current = null;
    }

    function placeLens(selection) {
        const { node, project, anchor } = selection;
        const tile = wall.current.rect(project.id);
        if (!tile) return;
        const { clientWidth: width, clientHeight: height } = view.current;
        const frame = previewFrame(tile, { width, height }, project.width / project.height, anchor);
        node.style.setProperty('--lens-x', `${frame.x - tile.x}px`);
        node.style.setProperty('--lens-y', `${frame.y - tile.y}px`);
        node.style.setProperty('--lens-width', `${frame.width}px`);
        node.style.setProperty('--lens-height', `${frame.height}px`);
        node.style.setProperty('--skim-inset', `${skimInset(frame)}px`);
    }

    function positionPreview(node, point) {
        if (active.current?.node === node) return active.current;
        const project = projects.find(item => item.id === node.dataset.id);
        const bounds = wall.current.rect(project.id);
        if (!bounds) return;
        clearPreview();
        const anchor = point ? {
            x: clamp((point.x - bounds.x) / bounds.width, 0, 1),
            y: clamp((point.y - bounds.y) / bounds.height, 0, 1),
        } : { x: .5, y: .5 };
        const selection = {
            node, project, anchor,
            cue: savedTimes.current.get(project.id) || 0,
            scrubbed: false, frame: -1,
        };
        active.current = selection;
        placeLens(selection);
        node.classList.add('is-preview');
        if (sprite.current?.node !== node && project.preview) {
            const old = sprite.current?.node;
            if (old) {
                old.classList.remove('sprite-ready');
                old.querySelector('.project-preview').style.backgroundImage = '';
            }
            const loading = { node };
            sprite.current = loading;
            const thumb = new Image();
            thumb.src = project.preview;
            thumb.decode().then(() => {
                if (sprite.current !== loading) return;
                node.querySelector('.project-preview').style.backgroundImage = `url("${project.preview}")`;
                node.classList.add('sprite-ready');
            }).catch(() => { if (sprite.current === loading) sprite.current = null; });
        }
        renderCue(selection, selection.cue);
        return selection;
    }

    function renderCue(selection, seconds) {
        const { project, node } = selection;
        const fraction = clamp(seconds / project.duration, 0, 1);
        selection.cue = seconds;
        node.style.setProperty('--cue', fraction);
        node.classList.toggle('has-preview-frame', selection.scrubbed);
        const label = node.querySelector('.project-time');
        const display = timecode(seconds);
        if (label.textContent !== display) label.textContent = display;
        const frame = Math.round(fraction * (project.frames - 1));
        if (selection.frame !== frame) {
            if (!project.preview) return;
            const rows = Math.ceil(project.frames / 6);
            const image = node.querySelector('.project-preview');
            image.style.backgroundSize = `600% ${rows * 100}%`;
            image.style.backgroundPosition = `${frame % 6 * 20}% ${rows <= 1 ? 0 : Math.floor(frame / 6) * 100 / (rows - 1)}%`;
            selection.frame = frame;
        }
    }

    function within(rect, point, padding = 0) {
        return rect && point.x >= rect.x - padding && point.y >= rect.y - padding
            && point.x <= rect.x + rect.width + padding && point.y <= rect.y + rect.height + padding;
    }

    function skimInset(bounds) {
        return clamp(Math.min(bounds.width, bounds.height) * .10, 8, 20);
    }

    function stagePoint(clientX, clientY) {
        const stage = stageBounds.current ||= view.current.getBoundingClientRect();
        return { x: clientX - stage.left, y: clientY - stage.top };
    }

    function previewAtPointer() {
        pointerFrame.current = 0;
        if (!pointer.current || playback.current) return;
        const { clientX, clientY, tile } = pointer.current;
        if (!tile || !plane.current.contains(tile)) {
            clearPreview();
            return;
        }
        const point = stagePoint(clientX, clientY);
        const selection = positionPreview(tile.closest('.project-card'), point);
        if (!selection) return;
        const bounds = wall.current.rect(selection.project.id);
        const inset = skimInset(bounds);
        if (!within(bounds, point, -inset)) return;
        selection.scrubbed = true;
        const fraction = (point.x - bounds.x - inset) / (bounds.width - inset * 2);
        renderCue(selection, Math.min(selection.project.duration - .05, fraction * selection.project.duration));
    }

    function enterPointer(event) {
        if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
        const target = event.target.closest('.project-card');
        if (!target || target.contains(event.relatedTarget)) return;
        movePointer(event);
    }

    function movePointer(event) {
        if (event.buttons || (event.pointerType !== 'mouse' && event.pointerType !== 'pen')) return;
        const { clientX, clientY } = event;
        const tile = event.target.closest('.project-tile');
        if (pointer.current?.clientX === clientX && pointer.current.clientY === clientY && pointer.current.tile === tile) return;
        pointer.current = { clientX, clientY, tile };
        if (!pointerFrame.current) pointerFrame.current = requestAnimationFrame(previewAtPointer);
    }

    function animatePlayback(session, closing = false) {
        if (lessMotion.matches) return null;
        const media = projection.current;
        const previous = closing ? getComputedStyle(media).transform : 'none';
        const backdrop = closing ? getComputedStyle(curtain.current).opacity : 0;
        const controls = closing ? getComputedStyle(transport.current).opacity : 0;
        const notes = closing ? getComputedStyle(noteArea.current).opacity : 0;
        session.animations?.forEach(animation => animation.cancel());
        const full = media.getBoundingClientRect();
        const frame = session.node.querySelector('.project-surface').getBoundingClientRect();
        if (!frame.width || !frame.height || !full.width || !full.height) return null;

        const folded = { transform: frameTransform(frame, full), borderRadius: '8px' };
        const expanded = { transform: 'none', borderRadius: '0' };
        const options = { duration: closing ? 340 : 460, easing: 'cubic-bezier(.2,.76,.25,1)', fill: 'both' };
        session.animations = [
            media.animate(closing ? [{ transform: previous, borderRadius: '0' }, folded] : [folded, expanded], options),
            curtain.current.animate([{ opacity: backdrop }, { opacity: closing ? 0 : 1 }], options),
            noteArea.current.animate([{ opacity: notes }, { opacity: closing ? 0 : 1 }], options),
            transport.current.animate(closing
                ? [{ opacity: controls }, { opacity: 0, offset: .4 }, { opacity: 0 }]
                : [{ opacity: 0 }, { opacity: 0, offset: .46 }, { opacity: 1 }], options),
        ];
        return session.animations[0].finished.catch(() => {});
    }

    function select(project, event) {
        const start = pointerDown.current;
        if (playback.current || (event.detail && start
            && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8)) return;
        const button = event.currentTarget;
        const node = button.closest('.project-card');
        const session = { button, node, project };
        playback.current = session;
        flushSync(() => {
            setError(false);
            setVisibleNotes([]);
            setPhase('opening');
            setPlaying(project);
        });
        const opening = animatePlayback(session);
        const finishOpening = () => {
            if (playback.current !== session || session.closing) return;
            setPhase('playing');
        };
        if (opening) opening.then(finishOpening);
        else finishOpening();

        const clip = video.current;
        clip.src = project.source;
        clip.currentTime = 0;
        updatePlayerTime();
        pause.current.focus({ preventScroll: true });
        clip.play().catch(() => {
            if (playback.current === session && !session.closing) closeProject(null, true);
        });
    }

    async function closeProject(event, failed = false) {
        const session = playback.current;
        if (!session || session.closing) return;
        session.closing = true;
        const lastPointer = event?.detail ? { clientX: event.clientX, clientY: event.clientY } : null;
        const clip = video.current;
        const finalTime = clip.ended || failed ? 0 : clip.currentTime;
        savedTimes.current.set(session.project.id, finalTime);
        if (active.current?.node === session.node) {
            active.current.scrubbed = true;
            renderCue(active.current, finalTime);
        }
        clip.pause();
        flushSync(() => setPhase('closing'));
        if (!failed) await animatePlayback(session, true);
        if (playback.current !== session) return;
        session.animations?.forEach(animation => animation.cancel());
        clip.removeAttribute('src');
        clip.load();
        playback.current = null;
        flushSync(() => {
            setPlaying(null);
            setPhase(null);
            setError(failed);
        });
        if (!lastPointer || document.elementFromPoint(lastPointer.clientX, lastPointer.clientY)
            ?.closest('.project-tile') !== session.button) {
            pointer.current = null;
            clearPreview();
        }
        restoringFocus.current = true;
        if (!gallery.closest('[data-scene]').inert) session.button.focus({ preventScroll: true });
        restoringFocus.current = false;
    }

    function onCardKeyDown(event) {
        if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        event.preventDefault();
        const selection = positionPreview(event.currentTarget.closest('.project-card'), null);
        if (!selection) return;
        selection.scrubbed = true;
        const delta = event.key === 'ArrowRight' ? 1 : -1;
        renderCue(selection, clamp(selection.cue + delta, 0, selection.project.duration - .05));
    }

    function updatePlayerTime() {
        if (!slider.current || !video.current) return;
        const time = video.current.currentTime;
        slider.current.value = time;
        elapsed.current.textContent = timecode(time);
        const session = playback.current;
        if (!session || session.closing) return;
        const notes = (session.project.notes || []).filter(note => time >= note.at && time < (note.end ?? note.at + (note.length || 6)));
        const key = notes.map(note => session.project.notes.indexOf(note)).join(',');
        if (key !== session.noteKey) {
            session.noteKey = key;
            setVisibleNotes(notes);
        }
    }

    const strings = locale[language];
    const description = playing?.description?.[language] || playing?.description?.ru || playing?.description?.en;
    const lowerNotes = visibleNotes.filter(note => !note.position);
    const overlayNotes = visibleNotes.filter(note => note.position);
    return (
        <>
            <div className={`project-window${phase === 'playing' ? ' is-covered' : ''}`}
                ref={view} inert={playing !== null} onPointerMove={movePointer} onPointerOver={enterPointer}
                onPointerDown={event => { pointerDown.current = { x: event.clientX, y: event.clientY }; }}
                onPointerLeave={() => {
                    pointer.current = null;
                    if (!playback.current && !document.activeElement?.matches('.project-tile:focus-visible')) clearPreview();
                }}
                onBlur={event => {
                    if (!event.currentTarget.contains(event.relatedTarget) && !playback.current) clearPreview();
                }}>
                <div className="project-plane" ref={plane}>
                    {projects.map(project => (
                        <ProjectCard key={project.id} project={project} language={language}
                            onSelect={select} onKeyDown={onCardKeyDown} onFocus={event => {
                                if (!restoringFocus.current && event.currentTarget.matches(':focus-visible')) {
                                    positionPreview(event.currentTarget.closest('.project-card'), null);
                                }
                            }} />
                    ))}
                </div>
            </div>
            <div className={`project-player${playing?.notes?.some(note => !note.position) ? ' has-notes' : ''}`} hidden={!playing} data-phase={phase ?? undefined}
                style={{ '--project-ratio': playing ? playing.width / playing.height : 1 }}
                onKeyDown={event => {
                    if (event.key === 'Escape') {
                        event.preventDefault();
                        const details = event.currentTarget.querySelector('.project-details[open]');
                        if (details) {
                            details.open = false;
                            details.querySelector('summary').focus({ preventScroll: true });
                        } else closeProject();
                    }
                }}>
                <div className="project-curtain" ref={curtain} aria-hidden="true" />
                <div className="project-projection" ref={projection}>
                    <video ref={video} playsInline preload="none" controlsList="nodownload" muted={muted}
                        poster={playing?.poster} aria-label={playing ? tileTitle(playing, language) : undefined}
                        onTimeUpdate={updatePlayerTime} onLoadedMetadata={updatePlayerTime} onSeeked={updatePlayerTime}
                        onEnded={() => closeProject()} onError={() => closeProject(null, true)} onClick={closeProject} />
                    <div className="project-overlays" aria-live="polite">
                        {overlayNotes.map(note => <ProjectNote key={playing.notes.indexOf(note)} note={note} language={language} />)}
                    </div>
                </div>
                <div className="project-notes" ref={noteArea} role="status" aria-label={strings.note}>
                    {lowerNotes.map(note => <ProjectNote key={playing.notes.indexOf(note)} note={note} language={language} />)}
                </div>
                {description && <details className="project-details">
                    <summary>{strings.description}</summary>
                    <p>{description}</p>
                </details>}
                <div className="project-transport" ref={transport}>
                    <button type="button" className="project-pause" ref={pause} onClick={closeProject} aria-label={strings.pause} />
                    <span className="project-clock" ref={elapsed}>00:00</span>
                    <input type="range" min="0" step=".01" max={playing?.duration || 0} defaultValue="0"
                        ref={slider} aria-label={strings.timeline}
                        onChange={event => { video.current.currentTime = Number(event.target.value); updatePlayerTime(); }} />
                    <span className="project-clock">{timecode(playing?.duration)}</span>
                    <button type="button" className="project-sound" aria-pressed={!muted} onClick={() => setMuted(!muted)}
                        aria-label={strings.sound}>{strings.sound}</button>
                </div>
            </div>
            {error && <p className="project-error" role="status">{strings.failed}</p>}
        </>
    );
}

function ProfileGallery({ catalog, layouts }) {
    const getMode = () => document.documentElement.dataset.portfolioMode === 'drone' ? 'drone' : 'post';
    const [mode, setMode] = useState(getMode);
    const [language, setLanguage] = useState(languageOfPage);
    useEffect(() => {
        const syncMode = () => setMode(getMode());
        const syncLanguage = () => setLanguage(languageOfPage());
        document.addEventListener('portfolio-modechange', syncMode);
        document.addEventListener('portfolio-languagechange', syncLanguage);
        return () => {
            document.removeEventListener('portfolio-modechange', syncMode);
            document.removeEventListener('portfolio-languagechange', syncLanguage);
        };
    }, []);
    const { count, style } = gallerySettings(layouts, mode);
    const matching = catalog.filter(project => (project.collection || 'post') === mode);
    const projects = count === null ? matching : matching.slice(0, count);
    return projects.length ? <ProjectGallery key={mode} projects={projects} layout={style} />
        : <p className="project-empty">{locale[language].empty}</p>;
}

const app = createRoot(gallery);
async function fetchJSON(url, fallback) {
    try {
        const response = await fetch(url, { cache: 'no-cache' });
        return response.ok ? await response.json() : fallback;
    } catch {
        return fallback;
    }
}

const catalog = Promise.all([fetchJSON('assets/projects.json', []), fetchJSON('assets/gallery-layouts.json', {})]);
function mountGallery() {
    catalog.then(([projects, layouts]) => app.render(<ProfileGallery catalog={projects} layouts={layouts} />));
}

const chapter = gallery.closest('[data-scene]');
if (location.hash === '#portfolio') mountGallery();
else chapter.addEventListener('sceneenter', mountGallery, { once: true });
