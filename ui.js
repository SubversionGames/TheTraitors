// Everyone's timers, reveals and signals run on the server's clock, so a computer with the
// wrong time still sees everything at the right moment.
window.svGap = 0;
window.svNow = () => Date.now() + window.svGap;

// Names are always shown as plain text, whatever characters they contain
window.svEsc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

/* ============================================================
   UI.JS: shared layout, windows and messages for the host and
   player pages. Loaded before game.js.
   ============================================================ */
(function () {
    'use strict';
    // Log messages are only for building. To see them, run
    // localStorage.setItem('showLogs', '1') in the browser tools and reload.
    try {
        if (!localStorage.getItem('showLogs')) ['log', 'debug', 'info', 'trace'].forEach((k) => { console[k] = function () {}; });
    } catch (e) {}
    const root = document.documentElement;
    const $ = (id) => document.getElementById(id);

    // ── Which kind of screen ──────────────────────────────────
    // phone = upright phone, wide = phone held sideways, desk = everything else
    function setVar(k, v) { if (root.style.getPropertyValue(k) !== v) root.style.setProperty(k, v); }
    function mode() {
        const w = window.innerWidth, h = window.innerHeight;
        if (w <= 600) return 'phone';
        if (h <= 500 && w <= 1024) return 'wide';
        return 'desk';
    }
    function setMode() { root.dataset.ui = mode(); }
    setMode();

    // ── Fit n seats in a space: the biggest circles that leave room for names ──
    function fit(n, W, H, labelH, gapX, gapY, max, forceCols) {
        let best = { size: 0, rows: 1, cols: n, score: 0 };
        for (let c = 1; c <= n; c++) {
            const rows = Math.ceil(n / c);
            if (forceCols && rows !== forceCols.rows) continue;
            const cols = forceCols ? forceCols.cols : Math.ceil(n / rows);
            const size = Math.min(W / cols - gapX, H / rows - labelH - gapY, max);
            // columns too narrow for a name only win when they give clearly bigger circles
            const score = !forceCols && W / cols < 60 ? size * 0.78 : size;
            if (score > best.score + 0.5) best = { size, rows, cols, score };
        }
        return best;
    }
    // How many seats go in each row: extras go to the outer rows first (8-7-8)
    function spread(n, rows) {
        const base = Math.floor(n / rows), extra = n % rows;
        const out = new Array(rows).fill(base);
        if (rows === 3 && extra === 1) { out[1]++; return out; }
        for (let i = 0; i < extra; i++) out[i % 2 === 0 ? i / 2 : rows - 1 - (i - 1) / 2]++;
        return out;
    }
    function shown(el) {
        return !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
    }
    const ACTION_BUTTONS = ['my-reveal-button', 'role-reveal-btn', 'endgame-smoke-reveal-btn',
        'endgame-banish-reveal-btn', 'endgame-role-reveal-btn'];

    // ── The free space for the table: what the panel, tabs and title leave over ──
    function space() {
        const m = mode(), W = root.clientWidth, H = window.innerHeight;
        const panel = $('tab-panel'), tabs = document.querySelector('.tab-buttons');
        const tabsOn = shown(tabs);
        const open = tabsOn && panel && panel.classList.contains('open');
        const inRoom = shown($('room-overlay'));
        const action = ACTION_BUTTONS.some((id) => shown($(id)));
        const s = { m, W, H, open, inRoom };
        if (m === 'phone') {
            const panelH = Math.round(H * (H < 700 ? 0.38 : 0.46));
            setVar('--drawer', panelH + 'px');
            const drawer = 53 + (open ? panelH : 0);
            s.left = 4; s.right = W - 4;
            s.topMin = 112; s.topMax = 164;
            s.bottom = H - drawer - (open && !action ? 4 : 58);
            s.strip = drawer + 8;
        } else if (m === 'wide') {
            s.left = 106; s.right = W - (tabsOn ? 46 : 0) - (open ? Math.min(320, W * 0.42) : 0) - 4;
            s.topMin = 30; s.topMax = 74;
            s.bottom = H - (open && !action ? 4 : 52);
            s.strip = 6;
        } else {
            const tabW = tabsOn ? tabs.offsetWidth : 0;
            s.left = Math.max(110, Math.round(W * 0.12));
            s.right = W - tabW - (open ? 350 : 0) - (open ? 14 : Math.max(0, s.left - tabW));
            if (inRoom) { s.left = 20; if (!open) s.right = W - tabW - 20; }
            s.topMin = H < 720 ? 88 : 106; s.topMax = 170;
            s.bottom = H - 66;
            s.strip = 14;
        }
        s.cx = (s.left + s.right) / 2;
        s.width = s.right - s.left;
        const win = $('endgame-winners-names-display');
        if (shown(win)) s.topMin = Math.max(s.topMin, win.getBoundingClientRect().bottom + 10);
        s.topMax = Math.max(s.topMax, s.topMin);
        return s;
    }
    function labels(s, cell) {
        if (s.m !== 'desk') return { name: 13, pron: 11, h: 37 };
        if (cell >= 115) return { name: 19, pron: 13, h: 66 };
        return { name: 14, pron: 12, h: 48 };
    }
    // Choose where the table starts: as much room for the title as fits without shrinking seats
    // Name tags are measured, so the rows always leave exactly the room they need
    function tagHeight(l, tight, cell, sel, cellVar) {
        setVar('--name-size', l.name + 'px');
        setVar('--pron-size', l.pron + 'px');
        setVar(cellVar, Math.floor(cell) + 'px');
        root.classList.toggle('ui-tight', tight);
        let h = 0;
        document.querySelectorAll(sel).forEach((e) => { h = Math.max(h, e.offsetHeight); });
        return h ? h + (mode() === 'desk' ? 8 : 3) : l.h;
    }
    function plan(s, n, cols, rows, sel, cellVar) {
        const lab = labels(s, s.width / (cols || Math.min(n, 8)));
        const gx = s.m === 'desk' ? 12 : 8, gy = s.m === 'desk' ? 8 : 4;
        const max = s.m === 'desk' ? 200 : 130;
        const force = cols ? { cols, rows } : null;
        const at = (top, l) => fit(n, s.width, s.bottom - top, l.h, gx, gy, max, force);
        let l = lab, tight = false, base = at(s.topMin, l);
        l.h = tagHeight(l, false, s.width / base.cols - 6, sel, cellVar);
        base = at(s.topMin, l);
        if (base.size < (s.open ? 52 : 44)) { // small seats: the name matters more than the pronouns
            l = { name: 12, pron: 11, h: 19 };
            tight = true;
            l.h = tagHeight(l, true, s.width / base.cols - 6, sel, cellVar);
            base = at(s.topMin, l);
        }
        let top = s.topMin, f = base;
        for (let t = s.topMax; t > s.topMin; t -= 6) {
            const g = at(t, l);
            if (g.size >= base.size * 0.94) { top = t; f = g; break; }
        }
        return { top, f, l, tight };
    }
    function place(el, x, y, size, instant) {
        if (!el) return;
        el.style.left = x.toFixed(1) + 'px';
        el.style.top = y.toFixed(1) + 'px';
        el.style.setProperty('width', size.toFixed(1) + 'px', 'important');
        el.style.setProperty('height', size.toFixed(1) + 'px', 'important');
    }
    function grid(s, p, n, put) {
        const { f, l, top } = p;
        const per = spread(n, f.rows);
        const cellW = s.width / f.cols;
        const cellH = (s.bottom - top) / f.rows;
        let i = 0;
        per.forEach((count, r) => {
            const rowW = Math.min(s.width / count, cellW);
            const x0 = s.cx - (rowW * count) / 2 + rowW / 2;
            // the circle and its name are centered together in the row
            const y = top + cellH * r + (cellH - f.size - l.h) / 2 + f.size / 2;
            for (let c = 0; c < count; c++) put(++i, x0 + c * rowW, y, f.size);
        });
        return cellW;
    }

    // Circle of Truth: the chosen player gets a clear space of their own and everyone else
    // moves aside, so every reaction stays visible. Either the rows part to the left and
    // right of them, or (upright phones) they sit above the table.
    function circlePlan(s, n, sel) {
        const desk = s.m === 'desk', gx = desk ? 12 : 8, gy = desk ? 8 : 4, max = desk ? 170 : 110;
        const top = s.m === 'phone' && s.open ? 126 : s.topMax, H = s.bottom - top, W = s.width;
        const best = (l) => {
            let b = null;
            const add = (c) => {
                if (c.size < 16) return;
                c.score = c.size * c.size * c.big * (c.cell < 60 ? 0.6 : 1);
                if (!b || c.score > b.score * 1.03) b = c;
            };
            for (let big = 44; big <= Math.min(W * 0.6, 420); big += 4) {
                const gap = Math.max(12, big * 0.12);
                for (let rows = 1; rows <= 7; rows++) {
                    const per = spread(n, rows), widest = Math.max(...per);
                    if (big + gap * 2 <= H) { // rows part around the player
                        const cell = (W - big - gap * 2) / 2 / Math.ceil(widest / 2);
                        const size = Math.min(cell - gx, H / rows - l.h - gy, max, big / 1.7);
                        if (big <= size * 2.8) add({ side: true, big, gap, rows, per, cell, size });
                    }
                    const h = H - big - gap; // the player above, everyone else below
                    const cell = W / widest;
                    const size = Math.min(cell - gx, h / rows - l.h - gy, max, big / 1.5);
                    if (big <= size * 2.8) add({ side: false, big, gap, rows, per, cell, size });
                }
            }
            return b;
        };
        let l = labels(s, desk ? 100 : 60), tight = false, f = best(l);
        if (f) { l.h = tagHeight(l, false, f.cell - 6, sel, '--cell'); f = best(l) || f; }
        if (!f || f.size < (s.open ? 52 : 44)) {
            l = { name: 12, pron: 11, h: 19 }; tight = true;
            f = best(l) || f;
            if (f) { l.h = tagHeight(l, true, f.cell - 6, sel, '--cell'); f = best(l) || f; }
        }
        return f && { ...f, l, tight, top, H };
    }
    function circlePlace(s, p, chosen, others) {
        let i = 0;
        const y0 = p.side ? p.top : p.top + p.big + p.gap;
        const rowH = (s.bottom - y0) / p.rows;
        place(chosen, s.cx, p.side ? p.top + p.H / 2 : p.top + p.big / 2, p.big);
        p.per.forEach((count, r) => {
            const y = y0 + rowH * r + (rowH - p.size - p.l.h) / 2 + p.size / 2;
            if (!p.side) {
                for (let c = 0; c < count; c++) place(others[i++], s.cx + (c - (count - 1) / 2) * p.cell, y, p.size);
                return;
            }
            const left = r % 2 ? Math.floor(count / 2) : Math.ceil(count / 2);
            const half = (s.width - p.big - p.gap * 2) / 2;
            [[left, s.left + half / 2], [count - left, s.right - half / 2]].forEach(([k, cx]) => {
                for (let c = 0; c < k; c++) place(others[i++], cx + (c - (k - 1) / 2) * p.cell, y, p.size);
            });
        });
    }

    // ── Lay out the whole page ────────────────────────────────
    let busy = false, lastW = 0, lastH = 0;
    window.svLayout = function () {
        if (busy) return;
        busy = true;
        try {
            setMode();
            lastW = window.innerWidth; lastH = window.innerHeight;
            const s = space();
            root.classList.toggle('ui-panel-open', !!s.open);
            root.classList.toggle('ui-in-room', !!s.inRoom);
            setVar('--area-cx', s.cx + 'px');
            setVar('--area-w', s.width + 'px');
            setVar('--area-left', s.left + 'px');
            setVar('--strip-b', s.strip + 'px');

            // Main table
            const seats = [...document.querySelectorAll('.video-seat')].filter((e) => /^seat-\d+$/.test(e.id))
                .sort((a, b) => a.id.slice(5) - b.id.slice(5));
            const sMain = s;
            if (seats.length) {
                const n = seats.length;
                let p;
                const sel = '.video-seat[id^="seat-"]:not(.prod-seat):not(.host) .seat-label';
                if (s.m === 'desk' && s.width >= 640) {
                    const rows = n <= 8 ? 1 : n <= 16 ? 2 : n <= 24 ? 3 : 4;
                    p = plan(s, n, 8, rows, sel, '--cell');
                } else p = plan(s, n, 0, 0, sel, '--cell');
                const chosen = !s.inRoom && seats.find((e) => e.dataset.cotActive);
                const cp = chosen && circlePlan(s, n - 1, sel);
                let cell, seatSize = p.f.size;
                if (cp) {
                    p = cp;
                    cell = cp.cell; seatSize = cp.size;
                    circlePlace(s, cp, chosen, seats.filter((e) => e !== chosen));
                } else {
                    cell = grid(s, p, n, (i, x, y, size) => place(seats[i - 1], x, y, size));
                }
                window.currentPlayerSize = seatSize;
                setVar('--name-size', p.l.name + 'px');
                setVar('--pron-size', p.l.pron + 'px');
                setVar('--cell', Math.floor(cell - 6) + 'px');
                setVar('--seat', seatSize + 'px');
                root.classList.toggle('ui-tight', p.tight);
                if (!s.inRoom) setVar('--area-top', p.top + 'px');
                setVar('--table-bottom', s.bottom + 'px');
            }
            // Host and co-hosts
            const A = $('seat-A');
            const prods = ['B', 'C', 'D'].map((l) => $('seat-' + l));
            if (A) {
                const here = prods.filter(Boolean);
                if (s.m === 'phone') {
                    place(A, 8 + 29, 8 + 29, 58);
                    here.forEach((e, i) => place(e, 74 + 20 + i * 45, 8 + 24, 38));
                    setVar('--host-cell', '64px');
                    setVar('--prod-cell', '43px');
                } else if (s.m === 'wide') {
                    place(A, 53, 8 + 27, 54);
                    const step = Math.min(66, (s.H - 100 - 108) / Math.max(here.length, 1));
                    here.forEach((e, i) => place(e, 53, 98 + step * i + 17, Math.min(36, step - 20)));
                    setVar('--host-cell', '98px');
                    setVar('--prod-cell', '98px');
                } else {
                    const col = Math.max(110, Math.round(s.W * 0.12));
                    const size = Math.min(col - 40, 170, (s.H - 60) / 4);
                    place(A, col / 2, size / 2 + 14, size);
                    const t0 = size + 14 + 74, each = (s.H - 16 - t0) / 3;
                    const ps = Math.max(40, Math.min(size * 0.8, each - 62));
                    prods.forEach((e, i) => { if (e) place(e, col / 2, t0 + each * i + ps / 2, ps); });
                    setVar('--host-cell', (col - 8) + 'px');
                    setVar('--prod-cell', (col - 8) + 'px');
                }
                window.currentHostSize = parseFloat(A.style.width);
            }
            // Side room
            if (s.inRoom) {
                const rs = [...document.querySelectorAll('.room-seat')];
                if (rs.length) {
                    const p = plan(s, rs.length, 0, 0, '.room-seat .seat-label', '--room-cell');
                    const cell = grid(s, p, rs.length, (i, x, y, size) => place(rs[i - 1], x - size / 2, y - size / 2, size));
                    window.currentRoomSeatSize = p.f.size;
                    setVar('--room-cell', Math.floor(Math.min(cell - 6, 230)) + 'px');
                    setVar('--room-name-size', p.l.name + 'px');
                    setVar('--area-top', p.top + 'px');
                }
            }
            title();
            document.querySelectorAll('.hand-raised-indicator').forEach((h) => {
                const seat = h.closest('.video-seat');
                if (seat) h.style.fontSize = Math.round(parseFloat(seat.style.width) * 0.4) + 'px';
            });
        } finally { busy = false; }
    };
    function title() {
        const t = $('timer-phase-display');
        const s = space();
        let from = s.m === 'phone' ? 4 : s.left;
        if (s.m !== 'phone') {
            ['raise-hand-btn', 'obs-mic-btn', 'breakout-room-label'].forEach((id) => {
                const e = $(id);
                if (!shown(e)) return;
                const r = e.getBoundingClientRect();
                if (r.top < 60) from = Math.max(from, r.right + 10);
            });
        }
        let cx = s.cx, half = Math.min(cx - from, s.right - cx);
        if (half < 190) { cx = (from + s.right) / 2; half = (s.right - from) / 2; }
        setVar('--title-cx', cx.toFixed(0) + 'px');
        setVar('--title-w', Math.max(120, half * 2).toFixed(0) + 'px');
        const b = shown(t) ? t.getBoundingClientRect().bottom : 0;
        setVar('--title-bottom', Math.max(b, 6) + 'px');
    }
    // Called when a player enters or leaves the Circle of Truth: everyone glides to their place
    let gliding = 0;
    window.svCircle = function () {
        root.classList.add('ui-glide');
        clearTimeout(gliding);
        gliding = setTimeout(() => root.classList.remove('ui-glide'), 700);
        window.svLayout();
    };

    let queued = 0;
    function soon() {
        if (queued) return;
        queued = setTimeout(() => { queued = 0; window.svLayout(); }, 30);
    }
    window.svLayoutSoon = soon;
    window.addEventListener('resize', soon, { passive: true });
    window.addEventListener('orientationchange', () => setTimeout(soon, 250), { passive: true });
    document.addEventListener('visibilitychange', soon);

    // ── Messages: replace the browser's own pop-ups ───────────
    function tray() {
        let t = $('sv-messages');
        if (!t) {
            t = document.createElement('div');
            t.id = 'sv-messages';
            t.setAttribute('role', 'alert');
            document.body.appendChild(t);
        }
        return t;
    }
    window.svSay = function (text, opts) {
        opts = opts || {};
        const m = document.createElement('div');
        m.className = 'sv-message';
        const p = document.createElement('span');
        p.textContent = text;
        m.appendChild(p);
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = opts.button || 'OK';
        b.onclick = () => { m.remove(); if (opts.onClick) opts.onClick(); };
        m.appendChild(b);
        tray().appendChild(m);
        if (!opts.stay) setTimeout(() => m.remove(), 8000);
        return m;
    };
    window.svAsk = function (heading, message, yes, onYes) {
        const d = document.createElement('div');
        d.className = 'modal visible sv-ask';
        d.innerHTML = '<div class="modal-content"><h2></h2><p></p><div class="modal-buttons">'
            + '<button type="button" class="control-button" data-cancel>Cancel</button>'
            + '<button type="button" class="control-button primary" data-yes></button></div></div>';
        d.querySelector('h2').textContent = heading;
        d.querySelector('p').textContent = message;
        d.querySelector('[data-yes]').textContent = yes;
        d.querySelector('[data-cancel]').onclick = () => d.remove();
        d.querySelector('[data-yes]').onclick = () => { d.remove(); onYes(); };
        document.body.appendChild(d);
        manage(d);
    };
    window.svLeave = function () { // not allowed on this page: say so on the login page
        try { sessionStorage.setItem('loginMessage', 'Please log in to open that page.'); } catch (e) {}
        window.location.href = 'index.html';
    };

    // After locking in, the voting screen shows only the vote that was cast
    window.svLocked = function (id, choice) {
        const w = $(id);
        if (!w) return;
        w.classList.toggle('voted', !!choice);
        let p = w.querySelector('.voted-for');
        if (!choice) { if (p) p.remove(); return; }
        if (!p) { p = document.createElement('p'); p.className = 'voted-for'; w.insertBefore(p, w.querySelector('.vote-bar')); }
        p.innerHTML = 'You voted for <strong></strong>';
        p.querySelector('strong').textContent = choice;
        w.scrollTop = 0;
    };

    // ── Windows: name them, move the keyboard in, keep it there, close with Escape ──
    const WINDOWS = '.modal, #smoke-revealer-picker, #banish-revealer-picker, #role-assign-picker,'
        + '#first-revealer-modal, #revote-reveal-modal, #host-assign-vote-modal, #vote-pill-overlay, #smoke-vote-overlay,'
        + '#banishment-vote-overlay, .sv-window';
    const NO_ESCAPE = ['vote-pill-overlay', 'smoke-vote-overlay', 'banishment-vote-overlay',
        'host-name-pronouns-modal', 'room-invite-modal'];
    const stack = [];
    const known = new WeakSet();
    let ids = 0;
    function focusable(w) {
        return [...w.querySelectorAll('button, input, select, textarea, a[href], [tabindex="0"]')]
            .filter((e) => !e.disabled && e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden');
    }
    function update(w) {
        const on = shown(w) && w.isConnected, at = stack.findIndex((x) => x.w === w);
        if (on && at < 0) {
            const first = w.id === 'name-pronouns-modal' && !window.editingNamePronouns && !window.pendingSeatNumber;
            w.classList.toggle('sv-first-time', first);
            const h = w.querySelector('h2, h3');
            w.setAttribute('role', 'dialog');
            w.setAttribute('aria-modal', 'true');
            if (h) { if (!h.id) h.id = 'sv-h-' + (++ids); w.setAttribute('aria-labelledby', h.id); }
            stack.push({ w, back: document.activeElement });
            setTimeout(() => {
                if (!shown(w) || w.contains(document.activeElement)) return;
                const f = focusable(w), go = f.find((e) => e.tagName === 'INPUT') || f[0];
                if (go) go.focus({ preventScroll: true });
                else { w.tabIndex = -1; w.focus({ preventScroll: true }); }
            }, 60);
        } else if (!on && at >= 0) {
            const [x] = stack.splice(at, 1);
            if (x.back && x.back.isConnected && x.back !== document.body && !stack.length) {
                setTimeout(() => { if (shown(x.back)) x.back.focus({ preventScroll: true }); }, 30);
            }
        }
    }
    const watcher = new MutationObserver((list) => new Set(list.map((m) => m.target)).forEach(update));
    function manage(w) {
        if (known.has(w)) return;
        known.add(w);
        watcher.observe(w, { attributes: true, attributeFilter: ['style', 'class'] });
        update(w);
    }
    function top() {
        while (stack.length && !shown(stack[stack.length - 1].w)) update(stack[stack.length - 1].w);
        return stack.length ? stack[stack.length - 1].w : null;
    }
    document.addEventListener('keydown', (e) => {
        const w = (e.key === 'Tab' || e.key === 'Escape') && top();
        if (!w) return;
        if (e.key === 'Escape') {
            if (NO_ESCAPE.includes(w.id) || w.classList.contains('sv-first-time')) return;
            const c = w.querySelector('[data-cancel]')
                || [...w.querySelectorAll('button')].find((b) => /^(cancel|close|ok$)/i.test(b.textContent.trim()) && b.offsetParent);
            if (c) { e.preventDefault(); c.click(); }
            return;
        }
        const f = focusable(w);
        if (!f.length) { e.preventDefault(); return; }
        const i = f.indexOf(document.activeElement);
        if (i < 0 || (e.shiftKey && i === 0) || (!e.shiftKey && i === f.length - 1)) {
            e.preventDefault();
            (e.shiftKey ? f[f.length - 1] : f[0]).focus();
        }
    }, true);

    // ── Seats work from the keyboard and say who is in them ───
    function describe(seat) {
        const id = seat.id.replace(/^(room-)?seat-/, '');
        const name = seat.querySelector('.player-name');
        const n = name ? name.textContent.trim() : '';
        const cu = window.currentUser || {};
        const mine = String(cu.seat) === id && seat.id.startsWith('seat-');
        const pr = n ? (seat.querySelector('.player-pronouns, [id^="pronouns-"], [id*="pronouns"]')?.textContent || '').trim() : '';
        const text = (/^\d+$/.test(id) ? 'Seat ' + id + ', ' : '') + (n || 'Empty') + (pr ? ' ' + pr : '') + (mine ? ', your seat' : '');
        const canPress = !mine && seat.id.startsWith('seat-') && (cu.role === 'host' || n === 'Empty');
        const set = (k, v) => { if (seat.getAttribute(k) !== v) seat.setAttribute(k, v); };
        set('aria-label', text);
        set('role', canPress ? 'button' : 'group');
        if (canPress) set('tabindex', '0'); else seat.removeAttribute('tabindex');
    }
    document.addEventListener('keydown', (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('video-seat')) {
            e.preventDefault();
            e.stopPropagation();
            const r = e.target.getBoundingClientRect();
            e.target.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
        }
    }, true);
    // A long name shrinks to fit its tag instead of being cut off
    const pen = document.createElement('canvas').getContext('2d');
    let sizeKey = '';
    function fitName(el) {
        // Only when something changed: this runs often, on every seat
        const key = el.textContent + '|' + el.style.fontFamily + '|' + sizeKey;
        if (el.dataset.fitted === key) return;
        const label = el.closest('.seat-label');
        if (!label || !el.textContent || !el.offsetParent) return;
        const settled = el.dataset.fitting === key;
        el.dataset.fitting = key;
        if (settled) el.dataset.fitted = key;
        const cs = getComputedStyle(el), size = parseFloat(cs.fontSize) || 14;
        const now = parseFloat(el.style.getPropertyValue('--fit')) || 1;
        pen.font = cs.fontWeight + ' ' + (size / now) + 'px ' + cs.fontFamily;
        const need = pen.measureText(el.textContent.trim()).width;
        const lcs = getComputedStyle(label);
        const room = parseFloat(lcs.maxWidth) - parseFloat(lcs.paddingLeft) - parseFloat(lcs.paddingRight) - 6;
        if (!(room > 0)) return;
        const least = (el.classList.contains('player-name') ? 11 : 9) / (size / now);
        const k = Math.max(Math.min(1, room / need), Math.min(1, least));
        if (Math.abs(k - now) > 0.02) el.style.setProperty('--fit', k.toFixed(2));
    }
    // The phone mic and camera buttons follow the player's real state
    function avBar() {
        const bar = $('mobile-av-bar'), cu = window.currentUser;
        if (!bar || !cu || !cu.seat) return;
        const seated = !!$('mic-btn-' + cu.seat);
        bar.classList.toggle('on', seated);
        [['mic', 'Microphone'], ['cam', 'Camera']].forEach(([k, name]) => {
            const own = $(k + '-btn-' + cu.seat), b = $('mobile-' + k + '-btn');
            if (!own || !b) return;
            const off = own.classList.contains('av-muted');
            b.classList.toggle('muted', off);
            const text = name + (off ? ' is off, turn on' : ' is on, turn off');
            [own, b].forEach((e) => { if (e.getAttribute('aria-label') !== text) e.setAttribute('aria-label', text); });
        });
    }
    function sweep() {
        sizeKey = ['--name-size', '--pron-size', '--cell', '--room-cell', '--host-cell', '--prod-cell'].map((k) => root.style.getPropertyValue(k)).join() + root.className;
        avBar();
        if (window.innerWidth !== lastW || window.innerHeight !== lastH) window.svLayout(); // a resize the browser never told us about
        document.querySelectorAll('.room-seat').forEach((s) => {
            const n = s.querySelector('.player-name');
            s.classList.toggle('empty', !n || n.textContent.trim() === 'Empty');
        });
        document.querySelectorAll('.video-seat').forEach((s) => {
            const n = s.querySelector('.player-name');
            const key = (n ? n.textContent : '') + '|' + ((window.currentUser || {}).seat || '');
            if (s.dataset.described !== key) { s.dataset.described = key; describe(s); }
        });
        document.querySelectorAll('.player-name, .player-pronouns').forEach(fitName);
    }
    window.svSweep = sweep;

    // ── Tell screen readers what changed ──────────────────────
    let lastSaid = '';
    function announce(text) {
        text = (text || '').replace(/\s+/g, ' ').trim();
        const l = $('sv-live');
        if (!l || !text || text === lastSaid) return;
        lastSaid = text;
        l.textContent = text;
        setTimeout(() => { if (lastSaid === text) lastSaid = ''; }, 4000);
    }
    window.svAnnounce = announce;
    const SPOKEN = ['vote-big-reveal-text', 'endgame-smoke-reveal-text', 'endgame-banish-reveal-text', 'endgame-role-reveal-text', 'role-reveal-text'];

    function start() {
        const live = document.createElement('div');
        live.id = 'sv-live';
        live.className = 'sr-only';
        live.setAttribute('role', 'status');
        live.setAttribute('aria-live', 'polite');
        document.body.appendChild(live);

        document.querySelectorAll(WINDOWS).forEach(manage);
        new MutationObserver((list) => {
            list.forEach((m) => m.addedNodes.forEach((n) => {
                if (n.nodeType !== 1) return;
                if (n.matches(WINDOWS)) manage(n);
                if (SPOKEN.includes(n.id)) { announce(n.textContent); title(); }
                if (ACTION_BUTTONS.includes(n.id)) soon();
            }));
        }).observe(document.body, { childList: true });
        const area = $('seat-area');
        if (area) new MutationObserver(soon).observe(area, { childList: true });

        const re = new MutationObserver(soon);
        ACTION_BUTTONS.concat(['endgame-winners-names-display', 'room-overlay']).forEach((id) => {
            const e = $(id);
            if (e) re.observe(e, { attributes: true, attributeFilter: ['style'], childList: true });
        });
        const panel = $('tab-panel');
        if (panel) re.observe(panel, { attributes: true, attributeFilter: ['class'] });
        const tabs = document.querySelector('.tab-container');
        if (tabs) re.observe(tabs, { attributes: true, attributeFilter: ['style'] });

        const phase = $('phase-name'), timer = $('timer');
        if (phase) {
            new MutationObserver(() => { announce(phase.textContent); title(); })
                .observe(phase, { childList: true, characterData: true, subtree: true });
        }
        if (timer) {
            new MutationObserver(() => {
                title();
                const t = timer.textContent.trim();
                if (shown(timer) && ['01:00', '00:30', '00:10', '00:00'].includes(t)) {
                    announce({ '01:00': 'One minute left', '00:30': '30 seconds left', '00:10': '10 seconds left', '00:00': 'Time is up' }[t]);
                }
            }).observe(timer, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['style'] });
        }
        ['vote-pill-locked-msg', 'smoke-vote-locked-msg', 'banishment-locked-msg'].forEach((id) => {
            const e = $(id);
            if (e) e.setAttribute('role', 'status');
        });
        setInterval(sweep, 900);
        setInterval(title, 2500);
        const parts = new MutationObserver(title);
        ['raise-hand-btn', 'obs-mic-btn', 'breakout-room-label', 'timer-phase-display'].forEach((id) => { const e = $(id); if (e) parts.observe(e, { attributes: true, attributeFilter: ['style'] }); });
        soon();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
