import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import projects from '../assets/projects.json';
import { arrangeProjects, clamp, createCamera } from './project-wall.js';

const gallery = document.getElementById('project-gallery');
const layout = arrangeProjects(projects);
const lessMotion = matchMedia('(prefers-reduced-motion: reduce)');
const languageOfPage = () => document.documentElement.lang === 'ru' ? 'ru' : 'en';
const locale = {
    en: {
        all: 'All projects', back: 'Back to frames', play: 'Play',
        open: 'Explore', pause: 'Pause', sound: 'Sound', canvas: 'Project canvas',
        timeline: 'Video position', count: n => `${n} projects`,
        failed: 'The video could not be opened. Please try again.',
    },
    ru: {
        all: 'Все работы', back: 'Назад к кадрам', play: 'Смотреть',
        open: 'Приблизить', pause: 'Пауза', sound: 'Звук', canvas: 'Поле проектов',
        timeline: 'Позиция в видео', count: n => `${n} работ`,
        failed: 'Видео не открылось. Попробуйте ещё раз.',
    },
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

function ProjectCard({ placement, language, overview, onSelect, onKeyDown }) {
    const { project, x, y, width, height } = placement;
    const title = tileTitle(project, language);
    const action = overview ? locale[language].open : locale[language].play;
    const role = project.role?.[language] || project.role?.en;
    return (
        <article className={`project-card${project.width < project.height ? ' is-vertical' : ''}`} data-id={project.id}
            style={{ left: x, top: y, width, height }}>
            <button className="project-tile" type="button" tabIndex={-1}
                aria-label={`${action} — ${title}`}
                onClick={event => onSelect(project, event)} onKeyDown={onKeyDown}>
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

function positionStyle(card, name, value) {
    card.node.style.setProperty(name, `${value}px`);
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
    const [overview, setOverview] = useState(false);
    const [playing, setPlaying] = useState(null);
    const [error, setError] = useState(false);
    const [muted, setMuted] = useState(false);
    const view = useRef(null);
    const plane = useRef(null);
    const camera = useRef(null);
    const player = useRef(null);
    const projection = useRef(null);
    const pause = useRef(null);
    const video = useRef(null);
    const slider = useRef(null);
    const elapsed = useRef(null);
    const active = useRef(null);
    const held = useRef(null);
    const ignoreClick = useRef(false);
    const pointerFrame = useRef(0);
    const pointer = useRef(null);
    const playback = useRef(null);
    const savedTimes = useRef(new Map());
    const prepared = useRef(new Map());

    useLayoutEffect(() => {
        camera.current = createCamera(view.current, plane.current, layout, clearPreview);
        return () => {
            camera.current.destroy();
            cancelAnimationFrame(pointerFrame.current);
        };
    }, []);

    useEffect(() => {
        function setPageLanguage() { setLanguage(languageOfPage()); }
        function wheel(event) {
            // Ordinary vertical wheel travel stays on the page. Shift or a horizontal trackpad gesture moves the canvas.
            if (event.ctrlKey || (!event.shiftKey && Math.abs(event.deltaX) <= Math.abs(event.deltaY) * .7)
                || camera.current.overview) return;
            event.preventDefault();
            clearPreview();
            const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? view.current.clientHeight : 1;
            camera.current.pan((event.deltaX || event.deltaY) * unit, (event.shiftKey ? 0 : event.deltaY) * unit);
        }
        const viewport = view.current;
        viewport.addEventListener('wheel', wheel, { passive: false });
        document.addEventListener('portfolio-languagechange', setPageLanguage);
        return () => {
            viewport.removeEventListener('wheel', wheel);
            document.removeEventListener('portfolio-languagechange', setPageLanguage);
        };
    }, []);

    function clearPreview() {
        if (!active.current) return;
        const { card, shifted } = active.current;
        card.node.classList.remove('is-preview', 'has-preview-frame');
        for (const item of [card, ...shifted]) {
            item.node.style.removeProperty('--shift-x');
            item.node.style.removeProperty('--shift-y');
        }
        for (const property of ['--zoom-x', '--zoom-y', '--grow-x', '--grow-y']) {
            card.node.style.removeProperty(property);
        }
        active.current = null;
    }

    function positionPreview(card, point) {
        if (active.current?.card === card) return active.current;
        clearPreview();
        const stage = view.current;
        const original = camera.current.screenRect(card);
        const scale = camera.current.scale;
        const aspect = card.ratio;
        const margin = 16;
        const h = Math.min(stage.clientHeight - 2 * margin, (stage.clientWidth - 2 * margin) / aspect,
            original.height * (aspect < 1 ? 1.74 : 1.42));
        const w = h * aspect;
        const preview = {
            x: clamp(original.x + (original.width - w) / 2, margin, Math.max(margin, stage.clientWidth - w - margin)),
            y: clamp(original.y + (original.height - h) / 2, margin, Math.max(margin, stage.clientHeight - h - margin)),
            width: w, height: h,
        };
        positionStyle(card, '--shift-x', (preview.x - original.x) / scale);
        positionStyle(card, '--shift-y', (preview.y - original.y) / scale);
        positionStyle(card, '--grow-x', (w - original.width) / scale);
        positionStyle(card, '--grow-y', (h - original.height) / scale);
        card.node.style.setProperty('--zoom-x', w / original.width);
        card.node.style.setProperty('--zoom-y', h / original.height);

        const shifted = [];
        for (const other of camera.current.cards) {
            if (other === card) continue;
            const rect = camera.current.screenRect(other);
            const separation = 14;
            const left = rect.x + rect.width - preview.x + separation;
            const right = preview.x + w - rect.x + separation;
            const up = rect.y + rect.height - preview.y + separation;
            const down = preview.y + h - rect.y + separation;
            if (Math.min(left, right, up, down) <= 0) continue;
            const moves = [[-left, 0], [right, 0], [0, -up], [0, down]];
            const [dx, dy] = moves.reduce((best, move) =>
                Math.abs(move[0] || move[1]) < Math.abs(best[0] || best[1]) ? move : best);
            positionStyle(other, '--shift-x', dx / scale);
            positionStyle(other, '--shift-y', dy / scale);
            shifted.push(other);
        }
        card.node.classList.add('is-preview');
        active.current = {
            card, shifted, bounds: preview, original,
            // Keep the projection coordinate stable even while CSS is animating its frame.
            cue: savedTimes.current.get(card.project.id) || 0,
            scrubbed: false,
            entered: point,
            frame: -1,
        };
        const preparedSprite = prepared.current.get(card.project.id);
        if (!preparedSprite && card.project.preview) {
            const thumb = new Image();
            thumb.src = card.project.preview;
            const ready = thumb.decode().then(() => {
                card.node.querySelector('.project-preview').style.backgroundImage = `url("${card.project.preview}")`;
                card.node.classList.add('sprite-ready');
            }).catch(() => {});
            prepared.current.set(card.project.id, ready);
        }
        renderCue(active.current, active.current.cue);
        return active.current;
    }

    function renderCue(selection, seconds) {
        const project = selection.card.project;
        const { node } = selection.card;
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

    function within(rect, point) {
        return point.x >= rect.x && point.y >= rect.y
            && point.x <= rect.x + rect.width && point.y <= rect.y + rect.height;
    }

    function previewAtPointer() {
        pointerFrame.current = 0;
        if (!pointer.current || camera.current.busy || camera.current.overview || held.current || playback.current) return;
        const { clientX, clientY } = pointer.current;
        const bounds = view.current.getBoundingClientRect();
        const point = { x: clientX - bounds.left, y: clientY - bounds.top };
        const hit = document.elementFromPoint(clientX, clientY);
        const current = active.current;
        if (current && (within(current.bounds, point) || within(current.original, point))) {
            if (hit?.closest('.project-play, .project-caption')) return;
            if (!current.entered || Math.abs(point.x - current.entered.x) > 3 || current.scrubbed) {
                current.scrubbed = true;
                const fraction = clamp((point.x - current.bounds.x) / current.bounds.width, 0, 1);
                renderCue(current, Math.min(current.card.project.duration - .05, fraction * current.card.project.duration));
            }
            return;
        }
        const node = hit?.closest('.project-card');
        const card = camera.current.cards.find(item => item.node === node);
        if (card) positionPreview(card, point);
        else clearPreview();
    }

    function startDrag(event) {
        if (event.button !== 0) return;
        ignoreClick.current = false;
        if (camera.current.overview) return;
        camera.current.stop();
        held.current = { id: event.pointerId, x: event.clientX, y: event.clientY,
            last: performance.now(), vx: 0, vy: 0, dx: 0, dy: 0, moved: false };
    }

    function movePointer(event) {
        const drag = held.current;
        if (drag?.id === event.pointerId) {
            const dx = drag.x - event.clientX;
            const dy = drag.y - event.clientY;
            if (!drag.moved && Math.hypot(dx, dy) < 6) return;
            if (!drag.moved) {
                clearPreview();
                drag.moved = true;
                ignoreClick.current = true;
                view.current.setPointerCapture(event.pointerId);
                view.current.classList.add('is-dragging');
            }
            const now = performance.now();
            const interval = Math.max(8, now - drag.last);
            drag.vx = clamp(dx / interval, -2.2, 2.2);
            drag.vy = clamp(dy / interval, -2.2, 2.2);
            drag.x = event.clientX;
            drag.y = event.clientY;
            drag.last = now;
            drag.dx += dx;
            drag.dy += dy;
            if (!pointerFrame.current) pointerFrame.current = requestAnimationFrame(() => {
                pointerFrame.current = 0;
                if (held.current === drag) {
                    camera.current.pan(drag.dx, drag.dy);
                    drag.dx = 0;
                    drag.dy = 0;
                }
            });
            return;
        }
        if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
        pointer.current = { clientX: event.clientX, clientY: event.clientY };
        if (!pointerFrame.current) pointerFrame.current = requestAnimationFrame(previewAtPointer);
    }

    function endDrag(event) {
        const drag = held.current;
        if (drag?.id !== event.pointerId) return;
        held.current = null;
        if (!drag.moved) return;
        cancelAnimationFrame(pointerFrame.current);
        pointerFrame.current = 0;
        camera.current.pan(drag.dx, drag.dy);
        view.current.classList.remove('is-dragging');
        if (event.type === 'pointerup' && performance.now() - drag.last < 84) camera.current.glide(drag.vx, drag.vy);
    }

    function toggleOverview(value, target) {
        if (playback.current) return;
        camera.current.showOverview(value, target);
        setOverview(value);
        if (value) {
            const bounds = view.current.getBoundingClientRect();
            if (bounds.bottom > innerHeight - 12 && bounds.height + 65 < innerHeight) {
                window.scrollBy({ top: bounds.bottom - innerHeight + 12, behavior: 'instant' });
            }
        }
    }

    function select(project, event) {
        if (ignoreClick.current && event.detail) return;
        if (playback.current) return;
        if (camera.current.overview) {
            toggleOverview(false, project.id);
            view.current.focus({ preventScroll: true });
            return;
        }
        camera.current.stop();
        const card = camera.current.cards.find(item => item.project === project);
        const from = card.node.querySelector('.project-surface').getBoundingClientRect().toJSON();
        const cue = active.current?.card === card ? active.current.cue : savedTimes.current.get(project.id) || 0;
        const pageScroll = window.scrollY;
        const session = { card, from, pageScroll, anchorTop: from.top + pageScroll };
        playback.current = session;
        camera.current.freeze(true);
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
        savedTimes.current.set(session.card.project.id, finalTime);
        if (active.current?.card === session.card) {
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
        camera.current.freeze(false);
        pointer.current = lastPointer;
        if (lastPointer) {
            // Keep the paused frame visible when the pointer returns into its original card.
            const rect = view.current.getBoundingClientRect();
            const point = { x: lastPointer.clientX - rect.left, y: lastPointer.clientY - rect.top };
            if (!active.current || !within(active.current.bounds, point)) clearPreview();
        } else {
            clearPreview();
        }
        session.card.button.focus({ preventScroll: true });
    }

    function onCardKeyDown(event) {
        if (overview || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        const card = camera.current.cards.find(item => item.button === event.currentTarget);
        if (!card) return;
        event.preventDefault();
        const selection = positionPreview(card, null);
        selection.scrubbed = true;
        const delta = event.key === 'ArrowRight' ? 1 : -1;
        renderCue(selection, clamp(selection.cue + delta, 0, card.project.duration - .05));
    }

    function moveWithKeys(event) {
        if (event.target !== view.current || camera.current.overview) return;
        const direction = { ArrowLeft: [-155, 0], ArrowRight: [155, 0], ArrowUp: [0, -120], ArrowDown: [0, 120] }[event.key];
        if (!direction) return;
        event.preventDefault();
        clearPreview();
        camera.current.pan(...direction);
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
            <div className="project-toolbar">
                <span className="project-count">{strings.count(projects.length)}</span>
                <button className="project-overview" type="button"
                    aria-pressed={overview} disabled={playing !== null} onClick={() => toggleOverview(!overview)}>
                    <span className="project-overview-icon" aria-hidden="true" />
                    {overview ? strings.back : strings.all}
                </button>
            </div>
            <div className="project-window" ref={view} tabIndex={0} aria-label={strings.canvas} hidden={playing !== null}
                onPointerDown={startDrag} onPointerMove={movePointer} onPointerUp={endDrag}
                onPointerCancel={endDrag} onLostPointerCapture={endDrag} onKeyDown={moveWithKeys}
                onPointerLeave={event => {
                    if (!held.current?.moved) endDrag(event);
                    pointer.current = null;
                    if (!playback.current && !held.current) clearPreview();
                }}
                onBlur={event => {
                    if (!event.currentTarget.contains(event.relatedTarget) && !playback.current) clearPreview();
                }}>
                <div className="project-plane" ref={plane}>
                    {layout.positions.map(placement => (
                        <ProjectCard key={placement.project.id} placement={placement} language={language}
                            overview={overview} onSelect={select} onKeyDown={onCardKeyDown} />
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
