import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import { GlassLayer } from '../js/vendor/liquid-glass/glass-layer';

const selector = '[data-site-lens]';
// Keep native controls in place so the portfolio, translators, and forms retain their events.
const mounts = new Map();
let nextKey = 0;
const optics = {
    borderColor: '#fff',
    borderAlpha: .5,
    rimShine: .55,
    bendMode: 'bezel',
    dispersion: .18,
    refraction: 1.35,
};

const renderer = createRoot(document.createElement('div'));
const visible = new IntersectionObserver(entries => {
    for (const entry of entries) {
        const mount = mounts.get(entry.target);
        if (mount) mount.visible = entry.isIntersecting;
    }
    draw();
}, { rootMargin: '100px 0px' });

function draw() {
    const layers = [];
    for (const [control, mount] of mounts) {
        if (!mount.visible || !control.isConnected) continue;
        const bar = control.dataset.siteLens === 'bar';
        layers.push(createPortal(
            <GlassLayer material={bar ? 'clear' : 'tinted'} trigger={selector} swell={!bar}
                except={selector} tint={.63} blur={5} optics={bar ? optics : undefined} pull={false} />,
            mount.host, mount.key,
        ));
    }
    renderer.render(layers);
}

function connect() {
    for (const [control] of mounts) {
        if (control.isConnected) continue;
        visible.unobserve(control);
        mounts.delete(control);
    }
    for (const control of document.querySelectorAll(selector)) {
        let mount = mounts.get(control);
        if (!mount) {
            const host = document.createElement('span');
            host.className = 'site-glass-lens';
            host.dataset.glassSkip = '';
            host.dataset.glassHost = '';
            host.setAttribute('aria-hidden', 'true');
            mount = { host, key: String(nextKey++), visible: false };
            mounts.set(control, mount);
            visible.observe(control);
        }
        if (mount.host.parentElement !== control) control.prepend(mount.host);
    }
    draw();
}

connect();
const changes = new MutationObserver(records => {
    if (records.some(record => record.target.matches?.(selector) ||
        [...record.addedNodes, ...record.removedNodes].some(node =>
            node.nodeType === Node.ELEMENT_NODE && (node.matches(selector) || node.querySelector(selector))))) {
        connect();
    }
});
changes.observe(document.body, { childList: true, subtree: true });
