/**
 * LMS-Material — 1001 Albums magazine view and Accueil Hero
 *
 * New-file integration: hooks the browse Vue instance without editing
 * browse-page.js. Uses material-skin 1001-today, FastAverageColor,
 * Vibrant / extractPalette when present.
 */
'use strict';

var HOME1001_MODULE_IDS = {
    '3rdparty_1001AlbumsHome': 1,
    '1001AlbumsHome': 1
};
var HOME1001_CACHE_MS = 5 * 60 * 1000;
var HOME1001_RATINGS_KEY = 'home1001-ratings';
var HOME1001_MAX_DOTS = 10;
var _home1001Fac = undefined;
var _home1001Data = undefined;
var _home1001FetchedAt = 0;
var _home1001Fetching = false;
var _home1001BoundVm = undefined;
var _home1001Timer = undefined;
var _home1001ShownKey = '';
var _home1001KeysBound = false;

function home1001I18n(str, a, b) {
    try {
        if (typeof i18n === 'function') {
            return i18n(str, a, b);
        }
    } catch (e) {}
    return str;
}

function home1001Esc(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function home1001ModuleEnabled() {
    try {
        var list = (typeof store !== 'undefined' && store.state && store.state.detailedHomeItems) || [];
        for (var i = 0; i < list.length; ++i) {
            if (HOME1001_MODULE_IDS[list[i]]) {
                return true;
            }
        }
    } catch (e) {}
    return false;
}

function home1001IsModuleId(id) {
    if (!id) {
        return false;
    }
    var s = String(id);
    return !!HOME1001_MODULE_IDS[s] || s.indexOf('1001AlbumsHome') >= 0;
}

function home1001IsPluginView(vm) {
    if (!vm || vm.isTop) {
        return false;
    }
    var cur = vm.current || {};
    var id = String(cur.id || cur.cmd || '');
    var title = String(cur.title || vm.headerTitle || vm.toolbarTitle || '');
    var cmd = '';
    if (vm.command) {
        try { cmd = JSON.stringify(vm.command); } catch (e) { cmd = String(vm.command); }
    }
    if (/1001Albums/i.test(id) || /1001Albums/i.test(cmd)) {
        return true;
    }
    if (/1001\s*Albums/i.test(title)) {
        return true;
    }
    return false;
}

function home1001ProxyImage(url) {
    if (!url) {
        return '';
    }
    if (url.charAt(0) === '/') {
        return url;
    }
    return '/imageproxy/' + encodeURIComponent(url) + '/image.jpg';
}

function home1001GenreLine(data) {
    var genres = (data && data.genres) || [];
    if (typeof genres === 'string') {
        try { genres = JSON.parse(genres); } catch (e) { genres = [genres]; }
    }
    var seen = {};
    var out = [];
    for (var i = 0; i < genres.length && out.length < 3; ++i) {
        var g = String(genres[i] || '').replace(/[-_]/g, ' ').trim();
        if (!g) { continue; }
        var key = g.toLowerCase();
        if (seen[key]) { continue; }
        seen[key] = 1;
        out.push(g.charAt(0).toUpperCase() + g.slice(1));
    }
    return out.join(' · ');
}

function home1001MetaLine(data) {
    var parts = [];
    if (data && data.year) { parts.push(data.year); }
    var g = home1001GenreLine(data);
    if (g) { parts.push(g); }
    return parts.join(' · ');
}

function home1001Description(data) {
    var notes = (data && data.notes) ? String(data.notes).trim() : '';
    var extract = (data && data.wikipediaExtract) ? String(data.wikipediaExtract).trim() : '';
    if (data && data._fromHistory) {
        return notes || extract || '';
    }
    if (notes && extract) {
        return notes + ' ' + extract;
    }
    return notes || extract || '';
}

function home1001AlbumKey(album) {
    if (!album) { return ''; }
    if (album.uuid) { return String(album.uuid); }
    return [album.artist || '', album.title || '', album.year || ''].join('::').toLowerCase();
}

function home1001LoadLocalRatings() {
    try {
        var raw = (typeof getLocalStorageVal === 'function')
            ? getLocalStorageVal(HOME1001_RATINGS_KEY, '{}')
            : (window.localStorage ? localStorage.getItem('lms-material::' + HOME1001_RATINGS_KEY) : '{}');
        var map = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw || {});
        return map && typeof map === 'object' ? map : {};
    } catch (e) {
        return {};
    }
}

function home1001SaveLocalRating(album, rating) {
    var key = home1001AlbumKey(album);
    if (!key) { return; }
    var map = home1001LoadLocalRatings();
    if (rating === 0 || rating === null || typeof rating === 'undefined') {
        delete map[key];
    } else {
        map[key] = rating;
    }
    var json = JSON.stringify(map);
    if (typeof setLocalStorageVal === 'function') {
        setLocalStorageVal(HOME1001_RATINGS_KEY, json);
    } else if (window.localStorage) {
        localStorage.setItem('lms-material::' + HOME1001_RATINGS_KEY, json);
    }
}

function home1001EffectiveRating(album) {
    var key = home1001AlbumKey(album);
    var map = home1001LoadLocalRatings();
    if (key && Object.prototype.hasOwnProperty.call(map, key)) {
        var n = Number(map[key]);
        return isNaN(n) ? null : n;
    }
    if (album && (album.personalRating === 0 || album.personalRating)) {
        var p = Number(album.personalRating);
        return isNaN(p) ? null : p;
    }
    return null;
}

function home1001HasLocalRating(album) {
    var key = home1001AlbumKey(album);
    var map = home1001LoadLocalRatings();
    return !!(key && Object.prototype.hasOwnProperty.call(map, key));
}

function home1001HistoryList(data) {
    var hist = (data && data.history) || [];
    if (typeof hist === 'string') {
        try { hist = JSON.parse(hist); } catch (e) { hist = []; }
    }
    return hist || [];
}

function home1001Pages(data) {
    var pages = [];
    if (!data) { return pages; }
    if (data.title || data.artist) {
        var today = Object.assign({}, data);
        delete today.history;
        today._fromHistory = false;
        today._pageKind = 'album';
        pages.push(today);
    }
    var hist = home1001HistoryList(data);
    var todayUuid = data.uuid || '';
    for (var i = 0; i < hist.length; ++i) {
        var h = hist[i] || {};
        if (todayUuid && h.uuid && String(h.uuid) === String(todayUuid)) {
            continue;
        }
        pages.push(Object.assign({}, h, { _fromHistory: true, _pageKind: 'album' }));
    }
    if (hist.length) {
        pages.push({ _pageKind: 'index', history: hist });
    }
    return pages;
}

function home1001StarsHtml(rating, album) {
    var n = (rating === 0 || rating) ? Number(rating) : NaN;
    if (isNaN(n) || n < 0) { n = 0; }
    n = Math.max(0, Math.min(5, Math.round(n)));
    var html = '<div class="home1001-stars" role="radiogroup" aria-label="' +
        home1001Esc(home1001I18n('Your rating')) + '">';
    for (var i = 1; i <= 5; ++i) {
        var on = i <= n;
        html += '<button type="button" data-act="star" data-star="' + i + '"' +
            ' class="' + (on ? 'is-on' : '') + '"' +
            ' role="radio" aria-checked="' + (n === i ? 'true' : 'false') + '"' +
            ' aria-label="' + i + '/5">★</button>';
    }
    html += '</div>';
    return html;
}

function home1001FindBrowseVm() {
    if (_home1001BoundVm && _home1001BoundVm.$el) {
        return _home1001BoundVm;
    }
    var el = document.getElementById('browse-view');
    if (el && el.__vue__) {
        return el.__vue__;
    }
    return undefined;
}

function home1001Fetch(force) {
    if (_home1001Fetching) {
        return _home1001Fetching;
    }
    if (!force && _home1001Data && (Date.now() - _home1001FetchedAt) < HOME1001_CACHE_MS) {
        return Promise.resolve(_home1001Data);
    }
    _home1001Fetching = lmsCommand('', ['material-skin', '1001-today']).then(function(res) {
        var data = (res && res.data && res.data.result) ? res.data.result : (res && res.result) || {};
        _home1001Data = data;
        _home1001FetchedAt = Date.now();
        _home1001Fetching = false;
        return data;
    }).catch(function(err) {
        _home1001Fetching = false;
        throw err;
    });
    return _home1001Fetching;
}

function home1001Mount(id) {
    var el = document.getElementById(id);
    if (el) {
        return el;
    }
    el = document.createElement('div');
    el.id = id;
    el.className = 'home1001-root';
    el.setAttribute('tabindex', '0');
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', '1001 Albums');
    return el;
}

function home1001PlaceHero(el) {
    var list = document.getElementById('browse-list');
    var cstats = document.querySelector('#browse-view .cstats-home-section');
    var host = document.getElementById('browse-view');
    if (!host) {
        return;
    }
    if (cstats && cstats.parentNode) {
        if (el.parentNode !== cstats.parentNode || el.previousElementSibling !== cstats) {
            cstats.parentNode.insertBefore(el, cstats.nextSibling);
        }
        return;
    }
    if (list && list.parentNode) {
        if (el.parentNode !== list.parentNode || el.nextElementSibling !== list) {
            list.parentNode.insertBefore(el, list);
        }
        return;
    }
    host.appendChild(el);
}

function home1001PlacePage(el) {
    var list = document.getElementById('browse-list');
    if (list && list.parentNode) {
        if (el.parentNode !== list.parentNode || el.nextElementSibling !== list) {
            list.parentNode.insertBefore(el, list);
        }
        return;
    }
    var host = document.getElementById('browse-view');
    if (host) {
        host.appendChild(el);
    }
}

function home1001PlayIcon() {
    return '<svg class="home1001-play-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M8.2 5.2v13.6L19.5 12 8.2 5.2z"></path></svg>';
}

function home1001DotsHtml(count, current) {
    if (count <= 1) {
        return '';
    }
    var html = '<div class="home1001-nav"><div class="home1001-dots" role="tablist">';
    var max = HOME1001_MAX_DOTS;
    var start = 0;
    var end = count;
    if (count > max) {
        start = Math.max(0, Math.min(current - Math.floor(max / 2) + 1, count - max));
        end = start + max;
    }
    for (var i = start; i < end; ++i) {
        var fade = (count > max) && ((i === start && start > 0) || (i === end - 1 && end < count));
        html += '<button type="button" class="home1001-dot' +
            (i === current ? ' is-active' : '') +
            (fade ? ' is-fade' : '') +
            '" data-act="page" data-idx="' + i + '" aria-label="' +
            (i + 1) + ' / ' + count + '"' +
            (i === current ? ' aria-current="true"' : '') + '></button>';
    }
    html += '</div></div>';
    return html;
}

function home1001AlbumSlideHtml(shown, data, idx) {
    var img = home1001ProxyImage(shown.image);
    var desc = home1001Description(shown);
    var personal = home1001EffectiveRating(shown);
    var globalR = shown.globalRating;
    var kicker = shown._fromHistory
        ? home1001I18n('From your history')
        : home1001I18n('Album of the day');
    var metaLine = home1001MetaLine(shown);
    var projectUrl = shown.albumUrl || data.projectUrl || '';

    var ratingHtml = home1001StarsHtml(personal, shown);
    if (globalR === 0 || globalR) {
        var gnum = Number(globalR);
        ratingHtml += '<span class="home1001-community">' +
            home1001Esc(home1001I18n('Community average')) + ' · ' +
            home1001Esc(isNaN(gnum) ? globalR : gnum.toFixed(1)) + '</span>';
    }
    if (home1001HasLocalRating(shown)) {
        ratingHtml += '<span class="home1001-saved">' +
            home1001Esc(home1001I18n('Saved in Lyrion')) + '</span>';
    }
    if (projectUrl) {
        ratingHtml += '<button type="button" class="home1001-publish" data-act="publish" data-idx="' + idx + '">' +
            home1001Esc(home1001I18n('Publish on the website')) + '</button>';
    }

    var by = home1001I18n('by') || 'by';
    var listen = home1001I18n('Listen');
    var history = home1001I18n('History');
    var headline = '<span class="home1001-title">' + home1001Esc(shown.title || '') + '</span>';
    if (shown.artist) {
        headline += '<span class="home1001-credit">' +
            '<span class="home1001-by"> ' + home1001Esc(by) + ' </span>' +
            '<span class="home1001-artist">' + home1001Esc(shown.artist) + '</span>' +
            '</span>';
    }

    return '<article class="home1001-slide" data-idx="' + idx + '" data-kind="album">' +
        '<div class="home1001-inner">' +
            '<div class="home1001-art">' +
                (img ? '<img class="home1001-art-img" src="' + home1001Esc(img) + '" alt="" crossorigin="anonymous">' : '') +
                '<button type="button" class="home1001-play home1001-play-overlay" data-act="listen" data-idx="' + idx + '" aria-label="' +
                    home1001Esc(listen) + '">' +
                    '<span class="home1001-play-circle">' + home1001PlayIcon() + '</span>' +
                '</button>' +
            '</div>' +
            '<div class="home1001-meta">' +
                '<div class="home1001-kicker-row">' +
                    '<div class="home1001-kicker">1001 Albums • ' + home1001Esc(kicker) + '</div>' +
                    '<button type="button" class="home1001-hist-link" data-act="history">' +
                        home1001Esc(history) +
                        ' <span class="home1001-hist-chevron" aria-hidden="true">›</span></button>' +
                '</div>' +
                '<div class="home1001-headline">' + headline + '</div>' +
                (metaLine ? '<div class="home1001-meta-line">' + home1001Esc(metaLine) + '</div>' : '') +
                (desc ? '<div class="home1001-desc">' + home1001Esc(desc) + '</div>' : '') +
                '<div class="home1001-rating">' + ratingHtml + '</div>' +
                '<div class="home1001-actions">' +
                    '<button type="button" class="home1001-play" data-act="listen" data-idx="' + idx + '" aria-label="' +
                        home1001Esc(listen) + '">' +
                        '<span class="home1001-play-circle">' + home1001PlayIcon() + '</span>' +
                        '<span class="home1001-play-label">' + home1001Esc(listen) + '</span>' +
                    '</button>' +
                    '<button type="button" class="home1001-hist-pill" data-act="history">' +
                        home1001Esc(history) + '</button>' +
                '</div>' +
            '</div>' +
        '</div>' +
    '</article>';
}

function home1001IndexSlideHtml(page, data, idx) {
    var hist = page.history || [];
    var html = '<article class="home1001-slide home1001-slide-index" data-idx="' + idx + '" data-kind="index">' +
        '<div class="home1001-index">' +
        '<div class="home1001-index-title">1001 Albums · ' + home1001Esc(home1001I18n('History')) + '</div>' +
        '<div class="home1001-index-grid">';
    for (var i = 0; i < hist.length; ++i) {
        var h = hist[i] || {};
        html += '<button type="button" class="home1001-hist-card" data-act="hist" data-uuid="' +
            home1001Esc(h.uuid || '') + '" data-hidx="' + i + '">';
        if (h.image) {
            html += '<img src="' + home1001Esc(home1001ProxyImage(h.image)) + '" alt="" loading="lazy">';
        }
        html += '<span class="t">' + home1001Esc(h.title || '') + '</span>';
        html += '<span class="s">' + home1001Esc((h.artist || '') + (h.year ? ' · ' + h.year : '')) +
            (h.personalRating || h.personalRating === 0 ? ' · ' + h.personalRating + '★' : '') + '</span>';
        html += '</button>';
    }
    html += '</div></div></article>';
    return html;
}

function home1001RenderInto(el, data, mode, vm, keepPage) {
    if (!el) {
        return;
    }
    if (!data || !data.configured) {
        el.innerHTML = '<div class="home1001-status">' +
            home1001Esc(home1001I18n('Enter your 1001albumsgenerator.com username in the 1001 Albums plugin settings.')) +
            '</div>';
        return;
    }
    if (data.error && !data.title) {
        var msg = data.error === 'rate_limited'
            ? home1001I18n('Please try again in a minute or two.')
            : home1001I18n('Could not load the album of the day.');
        el.innerHTML = '<div class="home1001-status">' + home1001Esc(msg) + '</div>';
        return;
    }
    if (data.paused && !data.title) {
        el.innerHTML = '<div class="home1001-status">' +
            home1001Esc(home1001I18n('This project is paused.')) +
            ' <a href="' + home1001Esc(data.projectUrl || '') + '" target="_blank" rel="noopener">' +
            home1001Esc(home1001I18n('Open project page')) + '</a></div>';
        return;
    }

    var pages = home1001Pages(data);
    var current = keepPage && typeof el._home1001Page === 'number' ? el._home1001Page : 0;
    if (current < 0 || current >= pages.length) {
        current = 0;
    }
    el._home1001Pages = pages;
    el._home1001Page = current;
    el._home1001Mode = mode;
    el._home1001Data = data;

    var hasArt = pages.some(function(p) { return p && p.image; });
    el.classList.toggle('home1001-has-art', hasArt);

    var slides = '';
    for (var i = 0; i < pages.length; ++i) {
        var p = pages[i];
        if (p._pageKind === 'index') {
            slides += home1001IndexSlideHtml(p, data, i);
        } else {
            slides += home1001AlbumSlideHtml(p, data, i);
        }
    }

    el._home1001Fills = new Array(pages.length);
    el.innerHTML =
        '<div class="home1001-tone" aria-hidden="true"></div>' +
        '<div class="home1001-viewport">' +
            '<div class="home1001-track">' + slides + '</div>' +
        '</div>' +
        home1001DotsHtml(pages.length, current);

    home1001BindClearanceOnce();
    home1001SyncClearance(el);
    home1001BindActions(el, data, vm);
    home1001BindSwipe(el);
    home1001GoTo(el, current, true);
    home1001BindSlidePalettes(el, vm, mode);
}

function home1001CurrentAlbum(el) {
    var pages = el && el._home1001Pages || [];
    var i = el && el._home1001Page || 0;
    var p = pages[i];
    if (p && p._pageKind !== 'index') {
        return p;
    }
    return pages[0] || null;
}

function home1001UpdateStars(slide, album) {
    if (!slide || !album) { return; }
    var wrap = slide.querySelector('.home1001-rating');
    if (!wrap) { return; }
    var rating = home1001EffectiveRating(album);
    var n = (rating === 0 || rating) ? Math.max(0, Math.min(5, Math.round(Number(rating)))) : 0;
    if (isNaN(n)) { n = 0; }
    var btns = wrap.querySelectorAll('.home1001-stars button');
    for (var i = 0; i < btns.length; ++i) {
        var on = (i + 1) <= n;
        btns[i].classList.toggle('is-on', on);
        btns[i].setAttribute('aria-checked', n === (i + 1) ? 'true' : 'false');
    }
    var saved = wrap.querySelector('.home1001-saved');
    if (home1001HasLocalRating(album)) {
        if (!saved) {
            saved = document.createElement('span');
            saved.className = 'home1001-saved';
            saved.textContent = home1001I18n('Saved in Lyrion');
            var comm = wrap.querySelector('.home1001-community');
            var pub = wrap.querySelector('.home1001-publish');
            if (comm && comm.nextSibling) {
                wrap.insertBefore(saved, comm.nextSibling);
            } else if (pub) {
                wrap.insertBefore(saved, pub);
            } else {
                wrap.appendChild(saved);
            }
        }
    } else if (saved && saved.parentNode) {
        saved.parentNode.removeChild(saved);
    }
}

function home1001PlayerId(vm) {
    try {
        if (vm && typeof vm.playerId === 'function') {
            return vm.playerId();
        }
        if (typeof store !== 'undefined' && store.state && store.state.player) {
            return store.state.player.id;
        }
    } catch (e) {}
    return '';
}

function home1001RateAlbum(el, album, star, vm) {
    if (!album) { return; }
    var current = home1001EffectiveRating(album);
    var value = star;
    if (current && Number(current) === Number(star)) {
        value = 0;
    }
    album.personalRating = value || undefined;
    if (value) {
        home1001SaveLocalRating(album, value);
    } else {
        home1001SaveLocalRating(album, null);
    }
    var slide = el.querySelector('.home1001-slide[data-idx="' + (el._home1001Page || 0) + '"]');
    home1001UpdateStars(slide, album);

    var play = album.play || {};
    var inLibrary = play.source === 'library' && play.albumId;
    var plugin = (typeof LMS_P_RP !== 'undefined') ? LMS_P_RP : '';
    if (inLibrary && plugin === 'ratingslight') {
        var player = home1001PlayerId(vm);
        var pct = (value || 0) * 20;
        lmsCommand(player, ['ratingslight', 'ratealbum', String(play.albumId), String(pct), 0]).catch(function() {});
    }
}

function home1001BindActions(el, data, vm) {
    el.onclick = function(ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest('[data-act]') : null;
        if (!btn) {
            return;
        }
        ev.preventDefault();
        ev.stopPropagation();
        var act = btn.getAttribute('data-act');
        var pages = el._home1001Pages || home1001Pages(data);
        if (act === 'listen') {
            var idxL = parseInt(btn.getAttribute('data-idx'), 10);
            var album = pages[idxL] || home1001CurrentAlbum(el);
            home1001Listen(vm, album, data);
        } else if (act === 'star') {
            var star = parseInt(btn.getAttribute('data-star'), 10);
            var albumS = home1001CurrentAlbum(el);
            home1001RateAlbum(el, albumS, star, vm);
        } else if (act === 'publish') {
            var albumP = home1001CurrentAlbum(el) || {};
            home1001OpenUrl(albumP.albumUrl || data.projectUrl, albumP.title || data.projectName);
        } else if (act === 'history') {
            var last = pages.length - 1;
            if (last >= 0) {
                home1001GoTo(el, last, false);
            }
        } else if (act === 'page') {
            var to = parseInt(btn.getAttribute('data-idx'), 10);
            if (!isNaN(to)) {
                home1001GoTo(el, to, false);
            }
        } else if (act === 'hist') {
            var uuid = btn.getAttribute('data-uuid') || '';
            var target = 0;
            for (var i = 0; i < pages.length; ++i) {
                if (pages[i] && pages[i]._pageKind !== 'index' && pages[i]._fromHistory &&
                    uuid && String(pages[i].uuid || '') === String(uuid)) {
                    target = i;
                    break;
                }
            }
            if (!target) {
                var hidx = parseInt(btn.getAttribute('data-hidx'), 10);
                // today is page 0; history pages follow, skipping today's uuid
                target = isNaN(hidx) ? 0 : Math.min(pages.length - 1, hidx + 1);
            }
            home1001GoTo(el, target, false);
        }
    };
}

function home1001FitHeight(el) {
    /* v5: card height is fixed in CSS so artwork can stay edge-to-edge.
       Clear any leftover inline heights from earlier layouts. */
    var track = el && el.querySelector('.home1001-track');
    if (!track) {
        return;
    }
    var slides = el.querySelectorAll('.home1001-slide');
    for (var i = 0; i < slides.length; ++i) {
        slides[i].style.height = '';
        slides[i].style.alignSelf = '';
    }
    track.style.height = '';
}

function home1001GoTo(el, index, instant) {
    var track = el && el.querySelector('.home1001-track');
    var pages = el && el._home1001Pages || [];
    if (!track || !pages.length) {
        return;
    }
    index = Math.max(0, Math.min(pages.length - 1, index | 0));
    el._home1001Page = index;
    el._home1001ProgrammaticScroll = !instant;
    el.classList.remove('is-swiping');
    var width = track.clientWidth || el.clientWidth || 1;
    if (instant) {
        var prev = track.style.scrollBehavior;
        track.style.scrollBehavior = 'auto';
        track.scrollLeft = width * index;
        track.style.scrollBehavior = prev || '';
    } else {
        track.scrollTo({ left: width * index, behavior: 'smooth' });
    }
    home1001SyncDots(el);
    home1001FitHeight(el);
    home1001SetFillRgb(el, home1001FillForIndex(el, index), !instant);
    if (el._home1001ProgTimer) { clearTimeout(el._home1001ProgTimer); }
    if (!instant) {
        el._home1001ProgTimer = setTimeout(function() {
            el._home1001ProgrammaticScroll = false;
        }, 450);
    } else {
        el._home1001ProgrammaticScroll = false;
    }
}

function home1001SyncDots(el) {
    var nav = el.querySelector('.home1001-nav');
    var pages = el._home1001Pages || [];
    var current = el._home1001Page || 0;
    var html = home1001DotsHtml(pages.length, current);
    if (!html) {
        if (nav && nav.parentNode) { nav.parentNode.removeChild(nav); }
        return;
    }
    var tmp = document.createElement('div');
    tmp.innerHTML = html;
    var fresh = tmp.firstElementChild;
    if (nav && nav.parentNode) {
        nav.parentNode.replaceChild(fresh, nav);
    } else {
        el.appendChild(fresh);
    }
}

function home1001BindSwipe(el) {
    var track = el.querySelector('.home1001-track');
    if (!track || track._home1001Swipe) {
        return;
    }
    track._home1001Swipe = true;
    var startX = 0, startY = 0, startScroll = 0, pointerId = null, dragging = false, maybe = false;

    track.addEventListener('scroll', function() {
        var width = track.clientWidth || 1;
        var idx = Math.round(track.scrollLeft / width);
        if (!el._home1001ProgrammaticScroll) {
            el.classList.add('is-swiping');
            home1001MorphFillFromScroll(el);
            if (el._home1001ScrollEnd) { clearTimeout(el._home1001ScrollEnd); }
            el._home1001ScrollEnd = setTimeout(function() {
                el.classList.remove('is-swiping');
                var endIdx = Math.round(track.scrollLeft / (track.clientWidth || 1));
                el._home1001Page = endIdx;
                home1001SyncDots(el);
                home1001SetFillRgb(el, home1001FillForIndex(el, endIdx), true);
                home1001FitHeight(el);
            }, 90);
        }
        if (idx !== el._home1001Page) {
            el._home1001Page = idx;
            home1001SyncDots(el);
            home1001FitHeight(el);
        }
    }, { passive: true });

    track.addEventListener('pointerdown', function(e) {
        if (e.pointerType === 'touch') {
            return;
        }
        if (e.button != null && e.button !== 0) {
            return;
        }
        if (e.target && e.target.closest && e.target.closest('button, a, .home1001-stars, .home1001-hist-card')) {
            return;
        }
        maybe = true;
        dragging = false;
        pointerId = e.pointerId;
        startX = e.clientX;
        startY = e.clientY;
        startScroll = track.scrollLeft;
    });

    window.addEventListener('pointermove', function(e) {
        if (!maybe || e.pointerId !== pointerId) {
            return;
        }
        var dx = e.clientX - startX;
        var dy = e.clientY - startY;
        if (!dragging) {
            if (Math.abs(dx) < 8 && Math.abs(dy) < 8) {
                return;
            }
            if (Math.abs(dx) < Math.abs(dy)) {
                maybe = false;
                return;
            }
            dragging = true;
            track.classList.add('is-dragging');
            el.classList.add('is-swiping');
            try { track.setPointerCapture(pointerId); } catch (err) {}
        }
        e.preventDefault();
        track.scrollLeft = startScroll - dx;
    });

    function endDrag(e) {
        if (!maybe && !dragging) {
            return;
        }
        if (e && pointerId != null && e.pointerId !== pointerId) {
            return;
        }
        var wasDragging = dragging;
        maybe = false;
        dragging = false;
        track.classList.remove('is-dragging');
        pointerId = null;
        if (wasDragging) {
            var width = track.clientWidth || 1;
            var idx = Math.round(track.scrollLeft / width);
            home1001GoTo(el, idx, false);
        }
    }
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
}

function home1001BindKeysOnce() {
    if (_home1001KeysBound) {
        return;
    }
    _home1001KeysBound = true;
    document.addEventListener('keydown', function(e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') {
            return;
        }
        var t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) {
            return;
        }
        var page = document.getElementById('home1001-page');
        var hero = document.getElementById('home1001-hero');
        var el = (page && page.offsetParent !== null && page.querySelector('.home1001-track')) ? page
            : (hero && hero.querySelector('.home1001-track') ? hero : null);
        if (!el) {
            return;
        }
        e.preventDefault();
        home1001GoTo(el, (el._home1001Page || 0) + (e.key === 'ArrowRight' ? 1 : -1), false);
    });
}

function home1001OpenUrl(url, title) {
    if (!url) {
        return;
    }
    var item = { weblink: url, title: title || '1001 Albums' };
    if (typeof openWebLink === 'function') {
        openWebLink(item);
        return;
    }
    window.open(url, '_blank', 'noopener');
}

function home1001FindPlayItem(vm, album) {
    if (!vm || !album) {
        return null;
    }
    var lists = [].concat(vm.topExtra || [], vm.items || []);
    var title = String(album.title || '').toLowerCase();
    var artist = String(album.artist || '').toLowerCase();
    if (!title) {
        return null;
    }
    for (var i = 0; i < lists.length; ++i) {
        var it = lists[i];
        if (!it || it.header) { continue; }
        var t = String(it.title || it.line1 || '').toLowerCase();
        var s = String(it.subtitle || it.line2 || it.artist || '').toLowerCase();
        if (t.indexOf(title) >= 0 && (!artist || t.indexOf(artist) >= 0 || s.indexOf(artist) >= 0)) {
            return it;
        }
    }
    return null;
}

function home1001Listen(vm, album, root) {
    album = album || {};
    var player = home1001PlayerId(vm);

    var item = home1001FindPlayItem(vm, album);
    if (item && vm && typeof vm.itemAction === 'function' && typeof PLAY_ACTION !== 'undefined') {
        try {
            vm.itemAction(PLAY_ACTION, item, item.gidx);
            return;
        } catch (e) {}
    }

    var play = album.play || {};
    if (play.albumId) {
        lmsCommand(player, ['playlistcontrol', 'cmd:load', 'album_id:' + play.albumId]).then(function() {
            bus.$emit('playQueueRefresh');
        }).catch(function() {});
        return;
    }
    if (play.url) {
        lmsCommand(player, ['playlist', 'play', play.url]).then(function() {
            bus.$emit('playQueueRefresh');
        }).catch(function() {});
        return;
    }
    if (typeof bus !== 'undefined') {
        bus.$emit('showMessage', home1001I18n('Nothing to play for this album.'));
    }
}

function home1001RgbFromColor(color) {
    if (!color) { return null; }
    if (color.rgb && color.rgb.length >= 3) {
        return [color.rgb[0], color.rgb[1], color.rgb[2]];
    }
    if (color.value && color.value.length >= 3) {
        return [color.value[0], color.value[1], color.value[2]];
    }
    if (Array.isArray(color) && color.length >= 3) {
        return [color[0], color[1], color[2]];
    }
    return null;
}

function home1001Tone(rgb, amt) {
    return [
        Math.max(0, Math.min(255, Math.round(rgb[0] + amt))),
        Math.max(0, Math.min(255, Math.round(rgb[1] + amt))),
        Math.max(0, Math.min(255, Math.round(rgb[2] + amt)))
    ];
}

function home1001GlassFill(rgb) {
    // Mute chroma and blend toward the Glass dark mesh so the card
    // is a uniform tonal fill, not a loud wash.
    var r = rgb[0], g = rgb[1], b = rgb[2];
    var avg = (r + g + b) / 3;
    var sat = 0.42;
    r = avg + (r - avg) * sat;
    g = avg + (g - avg) * sat;
    b = avg + (b - avg) * sat;
    var mix = 0.40;
    var bg = [16, 18, 24];
    return [
        Math.round(r * mix + bg[0] * (1 - mix)),
        Math.round(g * mix + bg[1] * (1 - mix)),
        Math.round(b * mix + bg[2] * (1 - mix))
    ];
}

function home1001Hex(rgb) {
    if (typeof morphRgb2Hex === 'function') {
        return morphRgb2Hex(rgb);
    }
    var h = function(n) {
        var s = Math.max(0, Math.min(255, Math.round(n))).toString(16);
        return s.length === 1 ? '0' + s : s;
    };
    return '#' + h(rgb[0]) + h(rgb[1]) + h(rgb[2]);
}

function home1001LerpRgb(a, b, t) {
    if (!a) { return b; }
    if (!b) { return a; }
    t = Math.max(0, Math.min(1, t));
    return [
        Math.round(a[0] + (b[0] - a[0]) * t),
        Math.round(a[1] + (b[1] - a[1]) * t),
        Math.round(a[2] + (b[2] - a[2]) * t)
    ];
}

function home1001FillForIndex(el, i) {
    var fills = (el && el._home1001Fills) || [];
    i = Math.max(0, i | 0);
    if (fills[i]) { return fills[i]; }
    var j;
    for (j = i; j >= 0; --j) {
        if (fills[j]) { return fills[j]; }
    }
    for (j = i; j < fills.length; ++j) {
        if (fills[j]) { return fills[j]; }
    }
    return [28, 30, 36];
}

function home1001SetFillRgb(el, rgb, animate) {
    if (!el || !rgb) { return; }
    el._home1001CurrentFill = rgb;
    var hex = home1001Hex(rgb);
    el.style.setProperty('--home1001-fill', hex);
    var tone = el.querySelector('.home1001-tone');
    if (tone) {
        tone.style.transition = animate ? 'background-color 400ms ease' : 'none';
        tone.style.backgroundColor = hex;
    }
}

function home1001MorphFillFromScroll(el) {
    var track = el && el.querySelector('.home1001-track');
    if (!track) { return; }
    var width = track.clientWidth || 1;
    var progress = track.scrollLeft / width;
    var max = Math.max(0, ((el._home1001Pages || []).length || 1) - 1);
    progress = Math.max(0, Math.min(max, progress));
    var i = Math.floor(progress);
    var frac = progress - i;
    var rgb = home1001LerpRgb(home1001FillForIndex(el, i), home1001FillForIndex(el, i + 1), frac);
    home1001SetFillRgb(el, rgb, false);
}

function home1001SyncClearance(el) {
    if (!el) { return; }
    var isMobile = window.matchMedia && window.matchMedia('(max-width: 700px)').matches;
    if (isMobile) {
        el.style.removeProperty('--home1001-clear-left');
        el.style.removeProperty('--home1001-clear-top');
        return;
    }
    var view = document.getElementById('browse-view');
    if (!view) { return; }
    var host = el.parentElement || view;
    var hostRect = host.getBoundingClientRect();
    var leftPx = 0;
    var topPx = 0;
    var pane = view.querySelector('.browse-home-pane');
    if (pane && view.classList.contains('browse-home-split')) {
        var pcs = window.getComputedStyle(pane);
        var pr = pane.getBoundingClientRect();
        if (pr.width > 32 && (pcs.position === 'absolute' || pcs.position === 'fixed')) {
            /* 32px gutter after the shortcuts card, matching --glass-split-content-x */
            leftPx = Math.max(0, Math.round(pr.right - hostRect.left) + 32);
        }
    }
    /* Sticky/fixed chrome. getBoundingClientRect already includes macOS --top-pad: 28px. */
    var prevTop = parseFloat(el.style.getPropertyValue('--home1001-clear-top')) || 0;
    var naturalTop = el.getBoundingClientRect().top - prevTop;
    var nodes = view.querySelectorAll('.browse-subheader-wrap, .browse-subheader, #nav-bar, .nav-shortcut-bar, .lms-toolbar');
    for (var n = 0; n < nodes.length; ++n) {
        var node = nodes[n];
        if (el.contains(node)) { continue; }
        var cs = window.getComputedStyle(node);
        if (cs.position !== 'sticky' && cs.position !== 'fixed' && cs.position !== 'absolute') {
            continue;
        }
        if (cs.display === 'none' || cs.visibility === 'hidden') { continue; }
        var br = node.getBoundingClientRect();
        if (br.height < 8 || br.height > 200) { continue; }
        if (br.bottom <= naturalTop + 1) { continue; }
        if (br.top > naturalTop + 80) { continue; }
        if (br.bottom > naturalTop) {
            var need = Math.ceil(br.bottom - naturalTop) + 8;
            if (need > topPx) { topPx = need; }
        }
    }
    if (leftPx) {
        el.style.setProperty('--home1001-clear-left', leftPx + 'px');
    } else {
        el.style.removeProperty('--home1001-clear-left');
    }
    if (topPx) {
        el.style.setProperty('--home1001-clear-top', topPx + 'px');
    } else {
        el.style.removeProperty('--home1001-clear-top');
    }
}

function home1001BindClearanceOnce() {
    if (window._home1001ClearBound) { return; }
    window._home1001ClearBound = true;
    var refresh = function() {
        home1001SyncClearance(document.getElementById('home1001-hero'));
        home1001SyncClearance(document.getElementById('home1001-page'));
    };
    window.addEventListener('resize', refresh);
    if (typeof bus !== 'undefined' && bus.$on) {
        bus.$on('layoutChanged', function() { setTimeout(refresh, 50); });
        bus.$on('themeChanged', function() { setTimeout(refresh, 50); });
    }
}

function home1001ApplyCssPalette(el, palette) {
    if (!el || !palette || !palette[0]) {
        return;
    }
    var fill = home1001GlassFill(palette[0]);
    el.style.setProperty('--home1001-p1', home1001Hex(palette[0]));
    el.style.setProperty('--home1001-p2', home1001Hex(palette[1] || palette[0]));
    el.style.setProperty('--home1001-fill', home1001Hex(fill));
}

function home1001ExtractPalette(img, done) {
    var darkUi = true;
    try { darkUi = !!(store && store.state && store.state.darkUi); } catch (e) {}

    try {
        if (typeof Vibrant !== 'undefined' && img) {
            var vibrant = new Vibrant(img);
            var swatches = vibrant.swatches();
            if (typeof extractPalette === 'function') {
                var avRgb = (typeof swatchRgb === 'function' && (swatchRgb(swatches, 'Vibrant') || swatchRgb(swatches, 'Muted'))) || [72, 72, 78];
                done(extractPalette(swatches, darkUi, avRgb));
                return;
            }
        }
    } catch (e) {}

    try {
        if (typeof FastAverageColor !== 'undefined') {
            if (!_home1001Fac) {
                _home1001Fac = new FastAverageColor();
            }
            _home1001Fac.getColorAsync(img, { mode: 'speed', algorithm: 'dominant' }).then(function(color) {
                var rgb = home1001RgbFromColor(color);
                if (!rgb) { return; }
                done([home1001Tone(rgb, darkUi ? -24 : 16), rgb, home1001Tone(rgb, darkUi ? -48 : -20)]);
            }).catch(function() {});
            return;
        }
    } catch (e) {}
}

function home1001BindSlidePalettes(el, vm, mode) {
    var imgs = el.querySelectorAll('.home1001-art-img');
    if (!el._home1001Fills) {
        el._home1001Fills = [];
    }
    for (var i = 0; i < imgs.length; ++i) {
        (function(img) {
            var apply = function() {
                home1001ExtractPalette(img, function(palette) {
                    img._home1001Palette = palette;
                    var slide = img.closest && img.closest('.home1001-slide');
                    var idx = slide ? parseInt(slide.getAttribute('data-idx'), 10) : -1;
                    if (palette && palette[0] && idx >= 0) {
                        var fill = home1001GlassFill(palette[0]);
                        el._home1001Fills[idx] = fill;
                        slide._home1001FillRgb = fill;
                    }
                    if (!el.classList.contains('is-swiping') && idx === (el._home1001Page || 0)) {
                        home1001ApplyCssPalette(el, palette);
                        home1001SetFillRgb(el, el._home1001Fills[idx], false);
                    }
                });
            };
            if (img.complete) {
                apply();
            } else {
                img.addEventListener('load', apply, { once: true });
            }
        })(imgs[i]);
    }
    home1001SetFillRgb(el, home1001FillForIndex(el, el._home1001Page || 0), false);
}

function home1001ApplyCurrentPalette(el) {
    home1001SetFillRgb(el, home1001FillForIndex(el, el._home1001Page || 0), false);
}

function home1001FilterHomeItems(vm) {
    if (!vm || !vm.isTop || !vm.items || !vm.items.length) {
        return false;
    }
    var src = vm.items;
    var out = [];
    var skip = false;
    var removed = false;
    for (var i = 0; i < src.length; ++i) {
        var it = src[i];
        if (it && it.header && home1001IsModuleId(it.id)) {
            skip = true;
            removed = true;
            continue;
        }
        if (it && it.header) {
            skip = false;
        }
        if (skip) {
            removed = true;
            continue;
        }
        out.push(it);
    }
    if (removed && out.length !== src.length) {
        vm.items = out;
        return true;
    }
    return false;
}

function home1001CollapseGridRows(vm) {
    if (!vm || !vm.grid || !vm.grid.rows) {
        return;
    }
    var rows = vm.grid.rows;
    var hide = false;
    var changed = false;
    for (var i = 0; i < rows.length; ++i) {
        var row = rows[i];
        var it = row && (row.item || (row.items && row.items[0]));
        if (row.header && it && home1001IsModuleId(it.id)) {
            hide = true;
        } else if (row.header) {
            hide = false;
        } else if (it && home1001IsModuleId(it.id)) {
            hide = true;
        }
        if (!row.header && hide && row.items) {
            hide = true;
        }
        if (hide && row.size) {
            row._home1001Size = row.size;
            row.size = 0;
            changed = true;
        }
    }
    if (changed && typeof vm.gridRowStyle === 'function') {
        var y = 0;
        for (var j = 0; j < rows.length; ++j) {
            if (typeof rows[j].pos === 'number') { rows[j].pos = y; }
            if (typeof rows[j].y === 'number') { rows[j].y = y; }
            y += rows[j].size || 0;
        }
    }
}

function home1001Sync(vm) {
    vm = vm || home1001FindBrowseVm();
    if (!vm) {
        return;
    }
    home1001BindVm(vm);
    home1001BindKeysOnce();
    var view = document.getElementById('browse-view');
    var wantHero = !!(vm.isTop && home1001ModuleEnabled());
    var wantPage = home1001IsPluginView(vm);

    if (view) {
        view.classList.toggle('home1001-hero-on', wantHero);
        view.classList.toggle('home1001-page-on', wantPage);
    }

    var hero = document.getElementById('home1001-hero');
    var page = document.getElementById('home1001-page');

    if (!wantHero && hero && hero.parentNode) {
        hero.parentNode.removeChild(hero);
    }
    if (!wantPage && page && page.parentNode) {
        page.parentNode.removeChild(page);
        if (vm && typeof vm.clearBrowseCatalogPalette === 'function' && !vm.browseCatalogHero) {
            try { vm.clearBrowseCatalogPalette(); } catch (e) {}
        }
    }
    if (!wantHero && !wantPage) {
        _home1001ShownKey = '';
        return;
    }

    if (wantHero) {
        hero = home1001Mount('home1001-hero');
        home1001PlaceHero(hero);
        home1001FilterHomeItems(vm);
        home1001CollapseGridRows(vm);
    }
    if (wantPage) {
        page = home1001Mount('home1001-page');
        home1001PlacePage(page);
    }

    home1001Fetch(false).then(function(data) {
        var still = home1001FindBrowseVm() || vm;
        var key = (wantPage ? 'page' : 'hero') + ':' + ((still.current && still.current.id) || '') + ':' + (_home1001FetchedAt || 0);
        if (wantHero && still && still.isTop && home1001ModuleEnabled()) {
            var h = document.getElementById('home1001-hero') || home1001Mount('home1001-hero');
            home1001PlaceHero(h);
            if (!(_home1001ShownKey === key && h.querySelector('.home1001-track'))) {
                home1001RenderInto(h, data, 'hero', still, false);
            }
            if (home1001FilterHomeItems(still) && typeof still.layoutGrid === 'function') {
                still._home1001Filtering = true;
                try { still.layoutGrid(true); } finally { still._home1001Filtering = false; }
                home1001CollapseGridRows(still);
            } else {
                home1001CollapseGridRows(still);
            }
        }
        if (wantPage && still && home1001IsPluginView(still)) {
            var p = document.getElementById('home1001-page') || home1001Mount('home1001-page');
            home1001PlacePage(p);
            if (!(_home1001ShownKey === key && p.querySelector('.home1001-track'))) {
                home1001RenderInto(p, data, 'page', still, false);
            }
        }
        _home1001ShownKey = key;
    }).catch(function() {
        var el = document.getElementById(wantPage ? 'home1001-page' : 'home1001-hero');
        if (el) {
            el.innerHTML = '<div class="home1001-status">' +
                home1001Esc(home1001I18n('Could not load the album of the day.')) + '</div>';
        }
    });
}

function home1001BindVm(vm) {
    if (!vm || vm._home1001Bound) {
        return;
    }
    vm._home1001Bound = true;
    _home1001BoundVm = vm;
    if (typeof vm.layoutGrid === 'function') {
        var origLayout = vm.layoutGrid;
        vm.layoutGrid = function() {
            if (this.isTop && home1001ModuleEnabled() && !this._home1001Filtering) {
                home1001FilterHomeItems(this);
            }
            var result = origLayout.apply(this, arguments);
            if (this.isTop && home1001ModuleEnabled()) {
                home1001CollapseGridRows(this);
            }
            if (!this._home1001Filtering) {
                home1001ScheduleSync();
            }
            return result;
        };
    }
    if (typeof vm.handleHomeExtra === 'function') {
        var origExtra = vm.handleHomeExtra;
        vm.handleHomeExtra = function() {
            var result = origExtra.apply(this, arguments);
            home1001ScheduleSync();
            return result;
        };
    }
    if (typeof vm.handleListResponse === 'function') {
        var origList = vm.handleListResponse;
        vm.handleListResponse = function() {
            var result = origList.apply(this, arguments);
            home1001ScheduleSync();
            return result;
        };
    }
}

function home1001ScheduleSync() {
    if (_home1001Timer) {
        clearTimeout(_home1001Timer);
    }
    _home1001Timer = setTimeout(function() {
        _home1001Timer = undefined;
        home1001Sync();
    }, 80);
}

function home1001Init() {
    home1001BindClearanceOnce();
    home1001ScheduleSync();
    if (typeof bus !== 'undefined' && bus.$on) {
        bus.$on('refresh-home', function() {
            _home1001FetchedAt = 0;
            home1001ScheduleSync();
        });
        bus.$on('layoutChanged', home1001ScheduleSync);
        bus.$on('refreshList', home1001ScheduleSync);
    }
    var tries = 0;
    var boot = setInterval(function() {
        tries += 1;
        if (home1001FindBrowseVm() || tries > 40) {
            clearInterval(boot);
            home1001Sync();
        }
    }, 250);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', home1001Init);
} else {
    home1001Init();
}
