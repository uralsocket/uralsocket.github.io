import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import projects from '../assets/projects.json';
import { clamp, createWall } from './project-wall.js';

const gallery = document.getElementById('project-gallery');
const lessMotion = matchMedia('(prefers-reduced-motion: reduce)');
const languageOfPage = () => document.documentElement.lang === 'ru' ? 'ru' : 'en';
const locale = {
    en: { play: 'Play', pause: 'Pause', sound: 'Sound', timeline: 'Video position',
        failed: 'The video could not be opened. Please try again.' },
    ru: { play: 'Смотреть', pause: 'Пауза', sound: 'Звук', timeline: 'Позиция в видео',
        failed: 'Видео не открылось. Попробуйте ещё раз.' },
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
    return (
        <article className={`project-card${project.width < project.height ? ' is-vertical' : ''}`} data-id={project.id}>
            <button className="project-tile" type="button"
                aria-label={`${locale[language].play} — ${title}`}
                onClick={event => onSelect(project, event)} onKeyDown={onKeyDown} onFocus={onFocus}>
                <span className="project-surface">
                    <img className="project-poster" src={project.poster} alt="" decoding="async" draggable="false" />
                    <span className="project-preview" aria-hidden="true" />
                </span>
                <span className="project-format" aria-hidden="true">{aspectLabel(project)}</span>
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
            </button>
        </article>
    );
}

function launchAnimation(projection, rectangle, reverse) {
    if (lessMotion.matches || !rectangle) return;
    const full = projection.getBoundingClientRect();
    if (!full.width || !full.height) return;
    const small = {
        transform: `translate3d(${rectangle.left - full.left}px,${rectangle.top - full.top}px,0) scale(${rectangle.width / full.width},${rectangle.height / full.height})`,
    };
    const large = { transform: 'none' };
    return projection.animate(reverse ? [large, small] : [small, large], {
        duration: reverse ? 240 : 390,
        easing: 'cubic-bezier(.18,.78,.24,1)',
        fill: reverse ? 'forwards' : 'none',
    });
}

function ProjectGallery() {
    const [language, setLanguage] = useState(languageOfPage);
    const [playing, setPlaying] = useState(null);
    const [error, setError] = useState(false);
    const [muted, setMuted] = useState(false);
    const view = useRef(null);
    const plane = useRef(null);
    const wall = useRef(null);
    const player = useRef(null);
    const projection = useRef(null);
    const pause = useRef(null);
    const video = useRef(null);
    const slider = useRef(null);
    const elapsed = useRef(null);
    const active = useRef(null);
    const pointerFrame = useRef(0);
    const pointer = useRef(null);
    const hoverCandidate = useRef(null);
    const pointerDown = useRef(null);
    const playback = useRef(null);
    const savedTimes = useRef(new Map());
    const prepared = useRef(new Set());
    const restoringFocus = useRef(false);

    useLayoutEffect(() => {
        wall.current = createWall(view.current, plane.current, projects, lessMotion);
        return () => {
            wall.current.destroy();
            cancelAnimationFrame(pointerFrame.current);
            cancelHover();
        };
    }, []);

    useEffect(() => {
        const update = () => setLanguage(languageOfPage());
        document.addEventListener('portfolio-languagechange', update);
        return () => document.removeEventListener('portfolio-languagechange', update);
    }, []);

    function cancelHover() {
        if (!hoverCandidate.current) return;
        clearTimeout(hoverCandidate.current.timer);
        hoverCandidate.current = null;
    }

    function clearPreview() {
        cancelHover();
        if (!active.current) return;
        active.current.node.classList.remove('has-preview-frame');
        active.current = null;
        wall.current.focus(null);
    }

    function positionPreview(node, point) {
        cancelHover();
        if (active.current?.node === node) return active.current;
        active.current?.node.classList.remove('has-preview-frame');
        const project = projects.find(item => item.id === node.dataset.id);
        wall.current.focus(project.id);
        const bounds = wall.current.rect(project.id);
        node.style.setProperty('--skim-inset', `${skimInset(bounds)}px`);
        const selection = {
            node, project, settleUntil: performance.now() + (lessMotion.matches ? 0 : 450),
            cue: savedTimes.current.get(project.id) || 0,
            scrubbed: false, entered: point, frame: -1,
        };
        active.current = selection;
        if (!prepared.current.has(project.id) && project.preview) {
            prepared.current.add(project.id);
            const thumb = new Image();
            thumb.src = project.preview;
            thumb.decode().then(() => {
                node.querySelector('.project-preview').style.backgroundImage = `url("${project.preview}")`;
                node.classList.add('sprite-ready');
            }).catch(() => prepared.current.delete(project.id));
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

    function hoveredTile(clientX, clientY) {
        return document.elementFromPoint(clientX, clientY)?.closest('.project-card');
    }

    function scheduleHover(tile, point) {
        if (hoverCandidate.current?.tile === tile) return;
        cancelHover();
        const timer = setTimeout(() => {
            hoverCandidate.current = null;
            if (!pointer.current || playback.current) return;
            const { clientX, clientY } = pointer.current;
            if (tile && hoveredTile(clientX, clientY) === tile) positionPreview(tile, point);
            else if (!tile && !hoveredTile(clientX, clientY)) clearPreview();
        }, tile ? 80 : 105);
        hoverCandidate.current = { tile, timer };
    }

    function previewAtPointer() {
        pointerFrame.current = 0;
        if (!pointer.current || playback.current) return;
        const { clientX, clientY } = pointer.current;
        const stage = view.current.getBoundingClientRect();
        const point = { x: clientX - stage.left, y: clientY - stage.top };
        const hit = document.elementFromPoint(clientX, clientY);
        const tile = hit?.closest('.project-card');
        const current = active.current;
        if (current) {
            const id = current.project.id;
            const bounds = wall.current.rect(id);
            const inTransition = performance.now() < current.settleUntil;
            const original = inTransition && wall.current.rest(id);
            if (within(bounds, point, 8) || tile === current.node || within(original, point, 5)) {
                cancelHover();
                if (hit?.closest('.project-play, .project-caption')) return;
                const inset = skimInset(bounds);
                if (!within(bounds, point, -inset)) return;
                if (current.entered && Math.abs(point.x - current.entered.x) <= 3 && !current.scrubbed) return;
                current.scrubbed = true;
                const fraction = (point.x - bounds.x - inset) / (bounds.width - inset * 2);
                renderCue(current, Math.min(current.project.duration - .05, fraction * current.project.duration));
                return;
            }
        }
        if (tile && plane.current.contains(tile)) scheduleHover(tile, point);
        else if (current) scheduleHover(null, point);
        else cancelHover();
    }

    function movePointer(event) {
        if (event.buttons || (event.pointerType !== 'mouse' && event.pointerType !== 'pen')) return;
        pointer.current = { clientX: event.clientX, clientY: event.clientY };
        if (!pointerFrame.current) pointerFrame.current = requestAnimationFrame(previewAtPointer);
    }

    function select(project, event) {
        const start = pointerDown.current;
        if (playback.current || (event.detail && start
            && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8)) return;
        cancelHover();
        const button = event.currentTarget;
        const node = button.closest('.project-card');
        const from = node.querySelector('.project-surface').getBoundingClientRect().toJSON();
        const cue = active.current?.node === node ? active.current.cue : savedTimes.current.get(project.id) || 0;
        const pageScroll = window.scrollY;
        const session = { button, node, project, from, pageScroll, anchorTop: from.top + pageScroll };
        playback.current = session;
        flushSync(() => {
            setError(false);
            setPlaying(project);
        });
        const bounds = player.current.getBoundingClientRect();
        if (bounds.top < 10) {
            window.scrollBy({ top: bounds.top - 10, behavior: 'instant' });
        } else if (bounds.bottom > innerHeight - 12) {
            window.scrollBy({ top: Math.min(bounds.top - 10, bounds.bottom - innerHeight + 12), behavior: 'instant' });
        }
        session.animation = launchAnimation(projection.current, { ...from, top: session.anchorTop - window.scrollY }, false);
        const clip = video.current;
        clip.src = project.source;
        clip.currentTime = cue;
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
        session.animation?.cancel();
        if (!failed) {
            const closing = launchAnimation(projection.current,
                { ...session.from, top: session.anchorTop - window.scrollY }, true);
            if (closing) await closing.finished.catch(() => {});
        }
        clip.removeAttribute('src');
        clip.load();
        playback.current = null;
        flushSync(() => {
            setPlaying(null);
            setError(failed);
        });
        window.scrollTo({ top: session.pageScroll, behavior: 'instant' });
        if (!lastPointer || document.elementFromPoint(lastPointer.clientX, lastPointer.clientY)
            ?.closest('.project-card') !== session.node) clearPreview();
        restoringFocus.current = true;
        session.button.focus({ preventScroll: true });
        restoringFocus.current = false;
    }

    function onCardKeyDown(event) {
        if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        event.preventDefault();
        const selection = positionPreview(event.currentTarget.closest('.project-card'), null);
        selection.scrubbed = true;
        const delta = event.key === 'ArrowRight' ? 1 : -1;
        renderCue(selection, clamp(selection.cue + delta, 0, selection.project.duration - .05));
    }

    function updatePlayerTime() {
        if (!slider.current || !video.current) return;
        const time = video.current.currentTime;
        slider.current.value = time;
        elapsed.current.textContent = timecode(time);
    }

    const strings = locale[language];
    return (
        <>
            <div className="project-window" ref={view} hidden={playing !== null} onPointerMove={movePointer}
                onPointerDown={event => { pointerDown.current = { x: event.clientX, y: event.clientY }; }}
                onPointerLeave={() => {
                    pointer.current = null;
                    cancelHover();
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
            <div className="project-player" ref={player} hidden={!playing}
                style={{ '--project-ratio': playing ? playing.width / playing.height : 1 }}
                onKeyDown={event => {
                    if (event.key === 'Escape') {
                        event.preventDefault();
                        closeProject();
                    }
                }}>
                <div className="project-projection" ref={projection}>
                    <video ref={video} playsInline preload="none" muted={muted}
                        poster={playing?.poster} aria-label={playing ? tileTitle(playing, language) : undefined}
                        onTimeUpdate={updatePlayerTime} onLoadedMetadata={updatePlayerTime}
                        onEnded={() => closeProject()} onError={() => closeProject(null, true)} onClick={closeProject} />
                </div>
                <div className="project-transport">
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

createRoot(gallery).render(<ProjectGallery />);
