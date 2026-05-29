/* ── Scroll sync: gantt-body → tree-body (vertical) + timeline (horizontal) ── */
document.addEventListener('scroll', function (e) {
    if (!e.target || e.target.id !== 'gantt-body') return;
    var tree = document.getElementById('tree-body');
    var tl   = document.getElementById('timeline-inner');
    if (tree) tree.scrollTop = e.target.scrollTop;
    if (tl)   tl.style.transform = 'translateX(-' + e.target.scrollLeft + 'px)';
}, true);

/* ── Drag-to-resize: divisor entre painel esquerdo e gantt ─────────────────── */
(function () {
    var dragging   = false;
    var startX     = 0;
    var startWidth = 0;
    var MIN_W = 200;
    var MAX_W = 700;

    /* event delegation — não depende de o elemento existir na hora do bind */
    document.addEventListener('mousedown', function (e) {
        var target = e.target;
        if (!target || target.id !== 'panel-resizer') return;
        var lp = document.getElementById('left-panel');
        if (!lp) return;
        dragging   = true;
        startX     = e.clientX;
        startWidth = lp.offsetWidth;
        target.classList.add('dragging');
        document.body.style.cursor     = 'col-resize';
        document.body.style.userSelect = 'none';
        e.preventDefault();
    });

    document.addEventListener('mousemove', function (e) {
        if (!dragging) return;
        var lp = document.getElementById('left-panel');
        if (!lp) return;
        var newW = Math.min(MAX_W, Math.max(MIN_W, startWidth + (e.clientX - startX)));
        lp.style.width = newW + 'px';
    });

    document.addEventListener('mouseup', function () {
        if (!dragging) return;
        dragging = false;
        var r = document.getElementById('panel-resizer');
        if (r) r.classList.remove('dragging');
        document.body.style.cursor     = '';
        document.body.style.userSelect = '';
    });
})();

/* ── Drag-to-scroll no cabeçalho da timeline ───────────────────────────────── */
(function () {
    var dragging   = false;
    var startX     = 0;
    var startScroll = 0;

    function getHeader() { return document.getElementById('timeline-header'); }
    function getGantt()  { return document.getElementById('gantt-body'); }

    document.addEventListener('mousedown', function (e) {
        var hdr = getHeader();
        if (!hdr || !hdr.contains(e.target)) return;
        var g = getGantt();
        if (!g) return;
        dragging    = true;
        startX      = e.clientX;
        startScroll = g.scrollLeft;
        hdr.style.cursor = 'grabbing';
        e.preventDefault();
    });

    document.addEventListener('mousemove', function (e) {
        if (!dragging) return;
        var g = getGantt();
        if (!g) return;
        var dx = e.clientX - startX;
        g.scrollLeft = startScroll - dx;
    });

    document.addEventListener('mouseup', function () {
        if (!dragging) return;
        dragging = false;
        var hdr = getHeader();
        if (hdr) hdr.style.cursor = 'grab';
    });

    /* touch support */
    document.addEventListener('touchstart', function (e) {
        var hdr = getHeader();
        if (!hdr || !hdr.contains(e.target)) return;
        var g = getGantt();
        if (!g) return;
        dragging    = true;
        startX      = e.touches[0].clientX;
        startScroll = g.scrollLeft;
    }, { passive: true });

    document.addEventListener('touchmove', function (e) {
        if (!dragging) return;
        var g = getGantt();
        if (!g) return;
        var dx = e.touches[0].clientX - startX;
        g.scrollLeft = startScroll - dx;
    }, { passive: true });

    document.addEventListener('touchend', function () { dragging = false; });

    /* set initial cursor when header is available */
    function initCursor() {
        var hdr = getHeader();
        if (hdr) { hdr.style.cursor = 'grab'; return; }
        setTimeout(initCursor, 300);
    }
    initCursor();
})();

/* ── Gantt bar tooltip (position:fixed so it never clips) ──────────────────── */
(function () {
    var tip = document.createElement('div');
    tip.id = 'g-tooltip';
    tip.style.cssText = [
        'position:fixed', 'z-index:9999', 'pointer-events:none',
        'background:#1F2937', 'color:#F9FAFB',
        'padding:10px 14px', 'border-radius:10px',
        'font-size:12px', 'font-family:Inter,system-ui,sans-serif',
        'line-height:1.75', 'white-space:pre',
        'box-shadow:0 6px 24px rgba(0,0,0,.28)',
        'display:none', 'max-width:300px',
    ].join(';');
    document.body.appendChild(tip);

    document.addEventListener('mouseover', function (e) {
        var bar = e.target.closest('.g-bar');
        if (bar && bar.dataset.tip) {
            tip.textContent = bar.dataset.tip;
            tip.style.display = 'block';
        }
    });

    document.addEventListener('mousemove', function (e) {
        if (tip.style.display === 'none') return;
        var x = e.clientX + 18, y = e.clientY - 10;
        if (x + 310 > window.innerWidth)  x = e.clientX - 318;
        if (y + 120 > window.innerHeight) y = e.clientY - 120;
        tip.style.left = x + 'px';
        tip.style.top  = y + 'px';
    });

    document.addEventListener('mouseout', function (e) {
        if (e.target.closest('.g-bar')) tip.style.display = 'none';
    });
})();

/* ── Date hover indicator on gantt-body ────────────────────────────────────── */
(function () {
    var MONTHS = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
    var DAYS   = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];

    var dateTip = document.createElement('div');
    dateTip.id  = 'g-date-tip';
    dateTip.style.cssText = [
        'position:fixed', 'z-index:9998', 'pointer-events:none',
        'background:rgba(31,41,55,.88)', 'color:#F9FAFB',
        'padding:4px 12px', 'border-radius:7px',
        'font-size:11px', 'font-family:Inter,system-ui,sans-serif',
        'font-weight:500', 'white-space:nowrap',
        'box-shadow:0 2px 10px rgba(0,0,0,.22)',
        'display:none',
    ].join(';');
    document.body.appendChild(dateTip);

    /* vertical crosshair line inside gantt-body */
    var crosshair = document.createElement('div');
    crosshair.style.cssText = [
        'position:absolute', 'top:0', 'width:1px', 'pointer-events:none',
        'background:rgba(79,127,255,.35)', 'display:none', 'z-index:5',
    ].join(';');

    function ensureCrosshairInGantt() {
        var inner = document.getElementById('gantt-inner');
        if (inner && crosshair.parentNode !== inner) inner.appendChild(crosshair);
    }

    document.addEventListener('mousemove', function (e) {
        var gb = document.getElementById('gantt-body');
        if (!gb) return;
        var rect = gb.getBoundingClientRect();
        var inGantt = e.clientX >= rect.left && e.clientX <= rect.right &&
                      e.clientY >= rect.top  && e.clientY <= rect.bottom;

        /* hide if hovering a bar tooltip (let bar tip take over) */
        var onBar = !!e.target.closest('.g-bar');

        if (!inGantt || onBar) {
            dateTip.style.display = 'none';
            crosshair.style.display = 'none';
            return;
        }

        var minDateStr = window._ganttMinDate;
        var dayPx      = window._ganttDayPx || 18;
        if (!minDateStr) return;

        var xInGantt = e.clientX - rect.left + gb.scrollLeft;
        var dayIndex = Math.floor(xInGantt / dayPx);
        var minDate  = new Date(minDateStr + 'T00:00:00');
        var hDate    = new Date(minDate.getTime() + dayIndex * 86400000);

        var label = DAYS[hDate.getDay()] + ', ' +
                    hDate.getDate() + ' ' + MONTHS[hDate.getMonth()] + ' ' + hDate.getFullYear();
        dateTip.textContent = label;
        dateTip.style.display = 'block';

        var tx = e.clientX + 14;
        var ty = e.clientY - 32;
        if (tx + 200 > window.innerWidth)  tx = e.clientX - 180;
        if (ty < 4) ty = e.clientY + 10;
        dateTip.style.left = tx + 'px';
        dateTip.style.top  = ty + 'px';

        /* crosshair */
        ensureCrosshairInGantt();
        var inner = document.getElementById('gantt-inner');
        if (inner) {
            var h = inner.offsetHeight || gb.offsetHeight;
            crosshair.style.height  = h + 'px';
            crosshair.style.left    = (dayIndex * dayPx) + 'px';
            crosshair.style.display = 'block';
        }
    });

    document.addEventListener('mouseleave', function () {
        dateTip.style.display   = 'none';
        crosshair.style.display = 'none';
    });
})();
