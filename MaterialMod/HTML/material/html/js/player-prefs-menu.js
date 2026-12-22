/**
 * LMS-Material — desktop NP-bar player preferences menu helpers
 * WiiM input/output, SqueezeDSP presets, Denon/Marantz source select.
 */
'use strict';

(function(global) {
    var CAP_TTL_MS = 60000;
    var BT_CACHE_MS = 60000;
    var capCache = {}; /* playerId -> { ts, wiim, dsp, denon } */
    var btInputCache = {}; /* playerId -> { at, items } */
    var activePresetNum = {}; /* playerId -> preset number chosen in this session */

    function now() {
        return Date.now ? Date.now() : (new Date()).getTime();
    }

    function playerIdOf(storeOrId) {
        if (!storeOrId) { return ''; }
        if (typeof storeOrId === 'string') { return storeOrId; }
        try {
            if (storeOrId.state && storeOrId.state.player && storeOrId.state.player.id) {
                return storeOrId.state.player.id;
            }
        } catch (e) {}
        return '';
    }

    function playerMeta(store) {
        try {
            var p = store && store.state && store.state.player;
            if (!p) { return { id: '', name: '', model: '', isgroup: false }; }
            return {
                id: p.id || '',
                name: p.name || '',
                model: p.model || p.modelname || '',
                modelname: p.modelname || p.model || '',
                isgroup: !!p.isgroup
            };
        } catch (e) {
            return { id: '', name: '', model: '', isgroup: false };
        }
    }

    function isWiimHeuristic(meta) {
        var m = ((meta && (meta.modelname || meta.model)) || '') + ' ' + ((meta && meta.name) || '');
        return /wiim/i.test(m);
    }

    function rpcResult(r) {
        // axios response: { data: { result: {...} } }
        if (!r) { return null; }
        if (r.data && r.data.result) { return r.data.result; }
        if (r.result) { return r.result; }
        if (r.data && !r.data.method) { return r.data; }
        return null;
    }

    function canCmd(playerId, cmdParts) {
        if (typeof lmsCommand !== 'function') {
            return Promise.resolve(false);
        }
        var args = ['can'].concat(cmdParts).concat(['?']);
        return lmsCommand(playerId || '', args).then(function(r) {
            var res = rpcResult(r);
            var v = res && (res._can != null ? res._can : res.can);
            return v === 1 || v === '1' || v === true;
        }).catch(function() { return false; });
    }

    /**
     * SqueezeDSP is registered globally, so `can squeezedsp.filters` is true for every
     * player. Per-player enablement is Client.Bypass in the player JSON
     * (Bypass "1" = DSP off — default for new players in SqueezeDSP).
     */
    function isDspEnabledForPlayer(playerId) {
        return canCmd(playerId, ['squeezedsp.filters']).then(function(can) {
            if (!can) {
                return false;
            }
            return lmsCommand(playerId, ['squeezedsp.readclientSettings']).then(function(r) {
                var res = rpcResult(r);
                if (!res) {
                    return false;
                }
                // Fresh player with no settings file → SqueezeDSP leaves Bypass on
                if (res.fresh_player === 1 || res.fresh_player === '1' || res.fresh_player === true) {
                    return false;
                }
                try {
                    var j = res.json
                        ? (typeof res.json === 'string' ? JSON.parse(res.json) : res.json)
                        : res;
                    if (!j || typeof j !== 'object') {
                        return false;
                    }
                    // Empty defaults: only Bypass/Revision → treat as disabled
                    var client = (j.Client && typeof j.Client === 'object') ? j.Client : {};
                    var bypass = (client.Bypass != null) ? client.Bypass
                        : (j.Bypass != null ? j.Bypass : null);
                    if (bypass === 1 || bypass === '1' || bypass === true) {
                        return false;
                    }
                    // Explicit Bypass off → enabled. Missing Bypass on a real settings
                    // file also means the player has been configured (enabled).
                    return true;
                } catch (e) {
                    return false;
                }
            }).catch(function() {
                return false;
            });
        });
    }

    /**
     * { installed, enabled }. Installed is enough to show the DSP section, so the
     * on/off toggle stays reachable while Bypass is on.
     */
    function dspStateForPlayer(playerId) {
        return canCmd(playerId, ['squeezedsp.filters']).then(function(can) {
            if (!can) {
                return { installed: false, enabled: false };
            }
            return isDspEnabledForPlayer(playerId).then(function(on) {
                return { installed: true, enabled: !!on };
            });
        }).catch(function() {
            return { installed: false, enabled: false };
        });
    }

    function detectCaps(playerId, meta) {
        var id = playerId || (meta && meta.id) || '';
        if (!id) {
            return Promise.resolve({ wiim: false, dsp: false, denon: false, ts: now() });
        }
        var cached = capCache[id];
        if (cached && (now() - cached.ts) < CAP_TTL_MS) {
            return Promise.resolve(cached);
        }
        if (meta && meta.isgroup) {
            var empty = { wiim: false, dsp: false, denon: false, ts: now() };
            capCache[id] = empty;
            return Promise.resolve(empty);
        }
        return Promise.all([
            canCmd(id, ['wiimintegration', 'sources']).then(function(ok) {
                // `can` is global once the plugin is installed, like SqueezeDSP
                // and avpSourceSelect. Only real WiiM players should be probed;
                // other models (pCP, Boom, groups) hang or drop the HTTP session.
                return !!(ok && isWiimHeuristic(meta));
            }),
            dspStateForPlayer(id),
            canCmd(id, ['avpSourceSelect']),
            canCmd(id, ['bluetooth', 'sub', 'settings'])
        ]).then(function(flags) {
            var caps = {
                wiim: !!flags[0],
                dsp: !!(flags[1] && flags[1].installed),
                dspOn: !!(flags[1] && flags[1].enabled),
                denon: !!flags[2],
                sub: !!flags[3],
                ts: now()
            };
            // Denon avpSourceSelect can report can=1 for all players — require
            // a non-empty source list later; keep flag as "try denon".
            capCache[id] = caps;
            return caps;
        });
    }

    function invalidateCaps(playerId) {
        if (playerId) {
            delete capCache[playerId];
        } else {
            capCache = {};
        }
    }

    function parseItemLoop(result) {
        var loop = (result && result.item_loop) ? result.item_loop : [];
        return loop.map(function(it, i) {
            var cmd = null;
            var actions = it.actions || {};
            var doAct = actions.do || actions.go;
            if (doAct && doAct.cmd && doAct.cmd.length) {
                cmd = doAct.cmd.slice();
            }
            return {
                id: it.id || ('item-' + i),
                text: it.text || it.title || '',
                radio: !!(it.radio === 1 || it.radio === '1' || it.radio === true),
                cmd: cmd,
                raw: it
            };
        }).filter(function(it) { return it.text; });
    }

    function loadWiimSources(playerId) {
        return lmsCommand(playerId, ['wiimintegration', 'sources', 0, 50]).then(function(r) {
            var res = rpcResult(r);
            return parseItemLoop(res).map(function(it) {
                // cmd: ['wiimintegration','source','bluetooth']
                var mode = (it.cmd && it.cmd.length >= 3) ? it.cmd[2] : null;
                return {
                    id: it.id,
                    label: it.text,
                    mode: mode,
                    selected: it.radio,
                    section: 'input',
                    apply: ['wiimintegration', 'source', mode]
                };
            }).filter(function(it) { return it.mode; });
        }).catch(function() { return []; });
    }

    function loadWiimLineouts(playerId) {
        return lmsCommand(playerId, ['wiimintegration', 'lineouts', 0, 80]).then(function(r) {
            var res = rpcResult(r);
            var current = res && res.current != null ? String(res.current) : '';
            var items = parseItemLoop(res).map(function(it) {
                var cmd = (it.cmd && it.cmd.length) ? it.cmd.slice() : null;
                var verb = cmd && cmd.length >= 2 ? String(cmd[1]) : '';
                var mode = cmd && cmd.length >= 3 ? String(cmd[2]) : '';
                var label = String(it.text || '').replace(/\s*✓\s*$/, '');
                var isLineout = verb === 'lineout';
                return {
                    id: it.id,
                    label: label,
                    mode: mode || verb,
                    verb: verb,
                    selected: isLineout
                        ? !!(it.radio || (current !== '' && mode === current))
                        : !!it.radio,
                    section: 'output',
                    apply: cmd,
                    exclusive: isLineout
                };
            }).filter(function(it) {
                if (!it.apply || it.apply.length < 2 || !it.verb) { return false; }
                if (it.verb === 'lineout' && it.apply.length < 3) { return false; }
                return true;
            });
            var rows = [];
            var sawLineout = false;
            var split = false;
            for (var i = 0; i < items.length; i++) {
                var row = items[i];
                if (!split && sawLineout && row.verb !== 'lineout') {
                    rows.push({
                        id: 'wiim-output-sep',
                        divider: true,
                        section: 'output'
                    });
                    split = true;
                }
                if (row.verb === 'lineout') { sawLineout = true; }
                rows.push(row);
            }
            return rows;
        }).catch(function() { return []; });
    }

    /** Base URL for WiiM Integration HTTP bridges (preset/N, control/…). */
    function wiimBridgeBaseUrl() {
        try {
            if (typeof window !== 'undefined' && window.location && window.location.origin) {
                return String(window.location.origin).replace(/\/$/, '');
            }
        } catch (e) {}
        return '';
    }

    function wiimPresetCopyUrl(num, playerId) {
        var base = wiimBridgeBaseUrl();
        var n = parseInt(num, 10) || 1;
        return base ? (base + '/preset/' + n) : ('/preset/' + n);
    }

    /**
     * WiiM hardware presets 1–6 (physical buttons on the device / app).
     * Each item carries a copyUrl for the LMS bridge endpoint from WiimIntegration.
     */
    function loadWiimPresets(playerId) {
        return lmsCommand(playerId, ['wiimintegration', 'presets', 0, 20]).then(function(r) {
            var res = rpcResult(r);
            var items = parseItemLoop(res);
            if (!items.length) {
                // Plugin falls back to 1..6 server-side; mirror if empty
                items = [];
                for (var n = 1; n <= 6; n++) {
                    items.push({
                        id: 'wiim_preset_' + n,
                        text: 'Preset ' + n,
                        radio: false,
                        cmd: ['wiimintegration', 'preset', String(n)]
                    });
                }
            }
            return items.map(function(it) {
                var num = null;
                if (it.cmd && it.cmd.length >= 3) {
                    num = parseInt(it.cmd[it.cmd.length - 1], 10);
                }
                if (!num || isNaN(num)) {
                    var m = String(it.id || it.text || '').match(/(\d+)/);
                    num = m ? parseInt(m[1], 10) : null;
                }
                if (!num || isNaN(num)) {
                    return null;
                }
                var raw = it.raw || {};
                var rawName = String(raw.wiim_name || it.text || '').replace(/\s*✓\s*$/, '');
                var url = raw.url || it.url || '';
                var lmsSlot = parseInt(raw.lms_slot, 10) || 0;
                return {
                    id: it.id || ('wiim_preset_' + num),
                    /* Same title as the editor row. The detail keeps what the button plays. */
                    label: 'Preset ' + num,
                    name: rawName,
                    url: url,
                    number: num,
                    kind: raw.kind || '',
                    source: raw.source || '',
                    sourceLabel: wiimSourceLabel(raw.source),
                    lmsSlot: lmsSlot,
                    copyable: raw.copyable === 1 || raw.copyable === '1',
                    selected: activePresetNum[playerId] === num || !!it.radio,
                    section: 'presets',
                    /* Server decides: remote → MCUKey, local → the slot named by the URL. */
                    apply: ['wiimintegration', 'preset', String(num)]
                };
            }).filter(function(it) { return it; }).sort(function(a, b) {
                return (a.number || 0) - (b.number || 0);
            });
        }).then(function(list) {
            return enrichWiimPresetsWithLmsSlots(playerId, list);
        }).catch(function() {
            // Fallback static 1–6 if query fails but player is WiiM
            var out = [];
            for (var n = 1; n <= 6; n++) {
                out.push({
                    id: 'wiim_preset_' + n,
                    label: 'Preset ' + n,
                    number: n,
                    selected: activePresetNum[playerId] === n,
                    section: 'presets',
                    kind: '',
                    apply: ['wiimintegration', 'preset', String(n)]
                });
            }
            return enrichWiimPresetsWithLmsSlots(playerId, out);
        });
    }

    function humanizePresetUrl(url) {
        var u = String(url || '').trim();
        if (!u) {
            return '';
        }
        if (/^spotify:playlist/i.test(u)) { return (typeof i18n==='function' ? i18n('Spotify playlist') : 'Spotify playlist'); }
        if (/^spotify:album/i.test(u)) { return (typeof i18n==='function' ? i18n('Spotify album') : 'Spotify album'); }
        if (/^spotify:artist/i.test(u)) { return (typeof i18n==='function' ? i18n('Spotify artist') : 'Spotify artist'); }
        if (/^spotify:/i.test(u)) { return 'Spotify'; }
        if (/tunein|radio\.|aac|mp3/i.test(u) && /http/i.test(u)) { return (typeof i18n==='function' ? i18n('Radio') : 'Radio'); }
        try {
            var parsed = new URL(u);
            var host = (parsed.hostname || '').replace(/^www\./, '');
            var path = (parsed.pathname || '').replace(/\/+$/, '');
            if (path && path !== '/') {
                var last = path.split('/').filter(Boolean).pop() || '';
                last = decodeURIComponent(last).replace(/[-_+]/g, ' ');
                if (last && last.length > 2 && !/\.(m3u8?|pls|mp3|aac)$/i.test(last)) {
                    return last;
                }
            }
            return host;
        } catch (e) {
            return u.length > 42 ? u.slice(0, 40) + '…' : u;
        }
    }

    function isGenericPresetName(s) {
        return !s || /^preset\s*\d+$/i.test(String(s).trim());
    }

    /**
     * Lyrion button presets for a non-WiiM player. Slots with an empty url
     * are dropped, so a player with none defined yields no Presets section.
     */
    function loadLmsPlayerPresets(playerId) {
        if (!playerId || typeof lmsCommand !== 'function') {
            return Promise.resolve([]);
        }
        return lmsCommand('', ['material-skin', 'player-presets', 'player:' + playerId, 'part:slots']).then(function(r) {
            var res = rpcResult(r);
            var slots = (res && res.presets_loop) ? res.presets_loop : [];
            var items = [];
            for (var i = 0; i < slots.length; i++) {
                var slot = slots[i];
                if (!slot) { continue; }
                var url = String(slot.url || '').trim();
                if (!url) { continue; }
                var index = parseInt(slot.index, 10);
                if (!index) { continue; }
                var text = String(slot.text || '').trim();
                var label = isGenericPresetName(text) ? ('Preset ' + index) : text;
                /* Home rows use detail || label as the only title, so a
                   humanized url is useful only when the slot name is generic. */
                var human = humanizePresetUrl(url);
                var detail = (isGenericPresetName(text) && human && human !== label) ? human : '';
                var shuffle = parseInt(slot.shuffle, 10) === 1 ? 1 : 0;
                var repeat = parseInt(slot.repeat, 10);
                if (repeat !== 1 && repeat !== 2) { repeat = 0; }
                items.push({
                    id: 'lms_preset_' + index,
                    label: label,
                    name: text,
                    url: url,
                    number: index,
                    lmsNative: true,
                    selected: false,
                    section: 'presets',
                    shuffle: shuffle,
                    repeat: repeat,
                    apply: ['playlist', 'play', url],
                    detail: detail
                });
            }
            return items;
        }).catch(function() {
            return [];
        });
    }

    function wiimSourceLabel(source) {
        var s = String(source || '').toUpperCase();
        if (s === 'SPOTIFY') { return 'Spotify'; }
        if (s === 'TIDAL') { return 'TIDAL'; }
        if (s === 'QOBUZ') { return 'Qobuz'; }
        if (s === 'ROUTINE') { return (typeof i18n === 'function') ? i18n('Routine') : 'Routine'; }
        return '';
    }

    function presetTargetDetail(it) {
        if (!it) { return ''; }
        if (it.kind === 'remote') {
            var parts = [(typeof i18n === 'function') ? i18n('Remote preset') : 'Remote preset'];
            if (it.sourceLabel) { parts.push(it.sourceLabel); }
            if (it.name && !isGenericPresetName(it.name)) { parts.push(it.name); }
            return parts.join(' · ');
        }
        var target = '';
        if (it.lmsText && !isGenericPresetName(it.lmsText)) {
            target = it.lmsText;
        } else {
            target = humanizePresetUrl(it.lmsUrl || '');
        }
        if (!target && it.name && !isGenericPresetName(it.name)) {
            target = it.name;
        }
        if (it.kind === 'local' && it.lmsSlot && it.lmsSlot !== it.number) {
            var via = (typeof i18n === 'function')
                ? i18n('Button plays preset %1', it.lmsSlot)
                : ('Button plays preset ' + it.lmsSlot);
            return target ? (via + ' · ' + target) : via;
        }
        return target;
    }

    function enrichWiimPresetsWithLmsSlots(playerId, list) {
        if (!list || !list.length || typeof lmsCommand !== 'function') {
            return Promise.resolve((list || []).map(function(it) {
                it.detail = presetTargetDetail(it);
                return it;
            }));
        }
        return lmsCommand('', ['material-skin', 'player-presets', 'player:' + playerId, 'part:slots']).then(function(r) {
            var res = rpcResult(r);
            var slots = (res && res.presets_loop) ? res.presets_loop : [];
            var byIndex = {};
            slots.forEach(function(s) {
                var idx = parseInt(s.index, 10);
                if (idx) { byIndex[idx] = s; }
            });
            return list.map(function(it) {
                var row = byIndex[it.number] || {};
                it.rowText = row.text || '';
                if (it.rowText && !isGenericPresetName(it.rowText)) {
                    it.label = it.rowText;
                } else if (it.name && !isGenericPresetName(it.name)) {
                    it.label = it.name;
                }
                if (it.kind === 'remote') {
                    it.detail = presetTargetDetail(it);
                    if (it.detail === it.label) { it.detail = ''; }
                    return it;
                }
                var slotNum = (it.kind === 'local' && it.lmsSlot) ? it.lmsSlot : it.number;
                var slot = byIndex[slotNum] || {};
                it.lmsText = slot.text || '';
                it.lmsUrl = slot.url || '';
                if (!it.url) { it.url = it.lmsUrl; }
                it.detail = presetTargetDetail(it);
                if (it.detail === it.label) { it.detail = ''; }
                return it;
            });
        }).catch(function() {
            return list.map(function(it) {
                it.detail = presetTargetDetail(it);
                return it;
            });
        });
    }

    function displayNameFromPresetPath(path) {
        var s = String(path || '');
        // basename
        var slash = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\'));
        if (slash >= 0) { s = s.substring(slash + 1); }
        s = s.replace(/\.preset\.json$/i, '');
        // SqueezeDSP UI uses value="-" for None — keep as sentinel, not a real label
        if (s === '-' || s === 'undefined' || !s) {
            return null;
        }
        // File literally named "None" is the clear-preset option, not a real preset
        if (/^none$/i.test(s)) {
            return null;
        }
        return s;
    }

    function normalizePathKey(path) {
        return String(path || '').replace(/\\/g, '/').toLowerCase();
    }

    function normalizeLabelKey(label) {
        // Collapse whitespace + case so "Late Night Music" / "Late  Night Music" match
        return String(label || '').replace(/\s+/g, ' ').trim().toLowerCase();
    }

    function noneLabel() {
        return (typeof i18n === 'function') ? i18n('None') : 'None';
    }

    /**
     * SqueezeDSP: setval key:Preset is broken upstream (calls missing Utils::loadPrefs).
     * The working load path is squeezedsp.readpresetSettings with full preset path.
     * Current selection comes from squeezedsp.readclientSettings JSON.
     */
    function loadCurrentDspPreset(playerId) {
        return lmsCommand(playerId, ['squeezedsp.readclientSettings']).then(function(r) {
            var res = rpcResult(r);
            var cur = { path: '', name: '', last: '', bypass: null };
            if (!res) { return cur; }
            try {
                var j = res.json ? (typeof res.json === 'string' ? JSON.parse(res.json) : res.json) : res;
                var client = (j && j.Client) || {};
                cur.path = client.Preset || j.Preset || '';
                cur.last = client.Last_preset || j.Last_preset || '';
                cur.name = j.PresetName || cur.last || displayNameFromPresetPath(cur.path) || '';
                cur.bypass = (client.Bypass != null) ? client.Bypass : (j.Bypass != null ? j.Bypass : null);
            } catch (e) {}
            return cur;
        }).catch(function() {
            return { path: '', name: '', last: '', bypass: null };
        });
    }

    function isNoneSelection(current) {
        if (!current) { return true; }
        var p = String(current.path || '').trim();
        if (!p || p === '-' || /^none$/i.test(p)) { return true; }
        // Basename "-" / empty after strip
        if (!displayNameFromPresetPath(p)) { return true; }
        var n = String(current.name || current.last || '').trim();
        if (/^none$/i.test(n) || n === '-') { return true; }
        return false;
    }

    function loadDspPresets(playerId) {
        return Promise.all([
            lmsCommand(playerId, ['squeezedsp.filters']),
            loadCurrentDspPreset(playerId)
        ]).then(function(pair) {
            var res = rpcResult(pair[0]);
            var current = pair[1] || {};
            var loop = (res && res.Preset_loop) ? res.Preset_loop : [];
            var curPath = normalizePathKey(current.path);
            var curName = normalizeLabelKey(current.name || current.last || '');
            var out = [];
            for (var i = 0; i < loop.length; i++) {
                var entry = loop[i];
                // filtersQuery stores path under numeric key "0"
                var path = entry && (entry[0] != null ? entry[0]
                    : (entry['0'] != null ? entry['0']
                    : (entry.path || entry.preset || entry.name)));
                path = path != null ? String(path) : '';
                var label = displayNameFromPresetPath(path);
                if (!label) { continue; }
                var basenam = path;
                var slash = Math.max(basenam.lastIndexOf('/'), basenam.lastIndexOf('\\'));
                if (slash >= 0) { basenam = basenam.substring(slash + 1); }
                var pathKey = normalizePathKey(path);
                var labelKey = normalizeLabelKey(label);
                var selected = !!(curPath && pathKey === curPath) ||
                    !!(curName && labelKey === curName);
                out.push({
                    id: 'dsp-' + labelKey,
                    label: label,
                    path: path,
                    basename: basenam,
                    selected: selected,
                    section: 'dsp',
                    // Custom apply path (see applyDspPreset): readpresetSettings only
                    // copies the file; saveall writes + forces DSP reload via seek.
                    apply: ['squeezedsp.readpresetSettings', 'presetFileName:' + path],
                    applyDsp: true
                });
            }
            // de-dupe by normalized label (prefer selected; else first path)
            var seen = {};
            var deduped = [];
            for (var j = 0; j < out.length; j++) {
                var it = out[j];
                var key = normalizeLabelKey(it.label);
                if (seen[key] != null) {
                    if (it.selected) {
                        deduped[seen[key]] = it;
                    }
                    continue;
                }
                seen[key] = deduped.length;
                deduped.push(it);
            }
            // SqueezeDSP UI always offers value="-" → None (not in Preset_loop)
            var noneSelected = isNoneSelection(current);
            if (noneSelected) {
                for (var k = 0; k < deduped.length; k++) {
                    deduped[k].selected = false;
                }
            }
            deduped.unshift({
                id: 'dsp-none',
                label: noneLabel(),
                path: '-',
                basename: '-',
                selected: noneSelected,
                section: 'dsp',
                applyDsp: true,
                clearDsp: true
            });
            return deduped;
        }).catch(function() { return []; });
    }

    /** On/off row at the top of the DSP section (Client.Bypass). */
    function dspToggleItem(on) {
        return {
            id: 'dsp-power',
            label: 'SqueezeDSP',
            section: 'dsp',
            toggle: true,
            dspToggle: true,
            on: !!on,
            selected: false,
            exclusive: false
        };
    }

    /** Toggle first. Presets only while DSP is on (they do nothing under Bypass). */
    function loadDspSection(playerId, on) {
        if (!on) {
            return Promise.resolve([dspToggleItem(false)]);
        }
        return loadDspPresets(playerId).then(function(list) {
            return [dspToggleItem(true), { id: 'dsp-div', divider: true, section: 'dsp', exclusive: false }]
                .concat(list || []);
        }).catch(function() {
            return [dspToggleItem(true)];
        });
    }

    function subNum(v, def) {
        var n = parseInt(v, 10);
        return isNaN(n) ? def : n;
    }

    /**
     * Subwoofers linked to this player (Bluetooth plugin `bluetooth sub settings`).
     * One control panel per sub; the menu renders it instead of a plain row.
     */
    function loadSubPanels(playerId) {
        return lmsCommand(playerId, ['bluetooth', 'sub', 'settings']).then(function(r) {
            var res = rpcResult(r);
            var loop = (res && res.sub_loop) ? res.sub_loop : [];
            var ranges = (res && res.ranges) || {};
            var rng = function(key, min, max) {
                var x = ranges[key] || {};
                return { min: subNum(x.min, min), max: subNum(x.max, max) };
            };
            var lv = rng('level', 0, 100), lp = rng('lowpass', 35, 120), ph = rng('phase', 0, 180);
            var out = [];
            for (var i = 0; i < loop.length; i++) {
                var s = loop[i];
                if (!s || !s.id) { continue; }
                out.push({
                    id: 'sub-' + s.id,
                    label: s.name || s.id,
                    section: 'sub',
                    subPanel: true,
                    showName: loop.length > 1,
                    exclusive: false,
                    selected: false,
                    sub: {
                        id: s.id,
                        name: s.name || s.id,
                        mode: s.mode || 'music',
                        level: subNum(s.level, 0),
                        lowpass: subNum(s.lowpass, 80),
                        phase: subNum(s.phase, 0),
                        polarity: s.polarity === 'inverted' ? 'inverted' : 'normal',
                        sent: s.sent === 1 || s.sent === '1',
                        live: s.live === 1 || s.live === '1',
                        source: s.source || 'stored',
                        connected: s.connected === 1 || s.connected === 'true',
                        model: s.model || '',
                        sku: s.sku || '',
                        manufacturer: s.manufacturer || '',
                        gapName: s.gap_name || '',
                        settingsReadable: s.settings_readable === 1 || s.settings_readable === '1',
                        pending: s.pending === 1 || s.pending === '1' || s.pending === true,
                        bridgeError: s.bridge_error || ''
                    },
                    ranges: { level: lv, lowpass: lp, phase: ph }
                });
            }
            return out;
        }).catch(function() { return []; });
    }

    /** Close the Pi BLE session to the sub when the menu is dismissed. */
    function releaseSubBridge(playerId) {
        if (typeof lmsCommand !== 'function') {
            return Promise.resolve({ ok: false });
        }
        return lmsCommand(playerId || '', ['bluetooth', 'sub', 'close']).catch(function() {
            return { ok: false };
        });
    }

    /** Store one sub setting. Resolves { ok, sent, value }. */
    function setSubSetting(playerId, subId, setting, value) {
        if (typeof lmsCommand !== 'function' || !subId || !setting) {
            return Promise.resolve({ ok: false });
        }
        return lmsCommand(playerId || '', ['bluetooth', 'sub', 'set', subId, setting, String(value)]).then(function(r) {
            var res = rpcResult(r) || {};
            return {
                ok: res.ok === 1 || res.ok === '1',
                sent: res.sent === 1 || res.sent === '1',
                value: res.value,
                error: res.error
            };
        }).catch(function() {
            return { ok: false };
        });
    }

    function loadDenonSources(playerId) {
        return lmsCommand(playerId, ['avpSourceSelect']).then(function(r) {
            var res = rpcResult(r);
            var count = res && res.count != null ? parseInt(res.count, 10) : 0;
            if (!count) { return []; }
            return parseItemLoop(res).map(function(it) {
                var src = (it.cmd && it.cmd.length >= 2) ? it.cmd[1] : null;
                return {
                    id: it.id || ('denon-' + src),
                    label: it.text,
                    mode: src,
                    selected: it.radio,
                    section: 'source',
                    apply: src ? ['avpSetSource', src] : null
                };
            }).filter(function(it) { return it.apply; });
        }).catch(function() { return []; });
    }

    function btCacheKey(playerId) {
        return String(playerId || '').toLowerCase();
    }

    function cachedBluetoothInputs(playerId) {
        var slot = btInputCache[btCacheKey(playerId)];
        if (!slot) { return null; }
        return slot.items || [];
    }

    function bluetoothCacheFresh(playerId) {
        var slot = btInputCache[btCacheKey(playerId)];
        return !!(slot && (now() - slot.at) < BT_CACHE_MS);
    }

    function pageHasLinkedSub(playerId, page) {
        var want = String(playerId || '').toLowerCase();
        var cards = (page && page.cards) || [];
        var i, j, card, rows, row;
        for (i = 0; i < cards.length; i++) {
            card = cards[i];
            if (!card || card.role !== 'subwoofer') { continue; }
            rows = card.rows || [];
            for (j = 0; j < rows.length; j++) {
                row = rows[j];
                if (row && String(row.player_id || '').toLowerCase() === want) { return true; }
            }
        }
        return false;
    }

    /*
     * Registry only (noscan). Fills the input rows and whether this player
     * has a linked sub. Does not scan and does not open a sub connection.
     */
    function loadBluetoothPage(playerId) {
        var key = btCacheKey(playerId);
        var slot = btInputCache[key];
        if (slot && slot.hasSub != null && (now() - slot.at) < BT_CACHE_MS) {
            return Promise.resolve(slot);
        }
        if (!playerId || typeof lmsCommand !== 'function') {
            return Promise.resolve(slot || { items: [], hasSub: false });
        }
        return lmsCommand(playerId, ['bluetooth', 'page', 'noscan:1'], undefined, 3000).then(function(r) {
            var res = rpcResult(r);
            if (!res || !res.page) {
                return slot || { items: [], hasSub: false };
            }
            var page = null;
            try { page = JSON.parse(res.page); } catch (e) {
                return slot || { items: [], hasSub: false };
            }
            var next = {
                at: now(),
                items: parseBluetoothInputs(playerId, page),
                hasSub: pageHasLinkedSub(playerId, page)
            };
            btInputCache[key] = next;
            return next;
        }).catch(function() {
            return slot || { items: [], hasSub: false };
        });
    }

    function playerHasLinkedSub(storeOrId) {
        return loadBluetoothPage(playerIdOf(storeOrId)).then(function(slot) {
            return !!(slot && slot.hasSub);
        });
    }

    function parseBluetoothInputs(playerId, page) {
        var want = String(playerId || '').toLowerCase();
        var items = [];
        var cards = (page && page.cards) || [];
        for (var i = 0; i < cards.length; i++) {
            var card = cards[i];
            if (!card || card.role !== 'input') { continue; }
            var rows = card.rows || [];
            var linked = false;
            var selected = false;
            for (var j = 0; j < rows.length; j++) {
                var row = rows[j];
                if (!row || String(row.player_id || '').toLowerCase() !== want) { continue; }
                linked = true;
                if (row.active === 1 || row.active === '1' || row.active === true) { selected = true; }
            }
            if (!linked) { continue; }
            items.push({
                id: 'bt-in-' + card.id,
                label: card.name || card.id,
                section: 'input',
                selected: selected,
                apply: ['bluetooth', 'input', 'use', card.id]
            });
        }
        return items;
    }

    // Known inputs only. noscan does not arm an LE scan. Gives up after 3 s.
    function loadBluetoothInputs(playerId) {
        return loadBluetoothPage(playerId).then(function(slot) {
            return (slot && slot.items) || [];
        });
    }

    // Swap the Bluetooth rows on a menu that is already on screen.
    function patchBluetoothInputs(built, extra) {
        if (!built) { return; }
        extra = extra || [];
        var sections = built.sections || (built.sections = []);
        var input = null;
        var inputAt = -1;
        var i;
        for (i = 0; i < sections.length; i++) {
            if (sections[i] && sections[i].id === 'input') {
                input = sections[i];
                inputAt = i;
                break;
            }
        }
        var kept = [];
        if (input) {
            var items = input.items || [];
            for (i = 0; i < items.length; i++) {
                if (!items[i] || String(items[i].id || '').indexOf('bt-in-') !== 0) {
                    kept.push(items[i]);
                }
            }
        }
        if (!extra.length && !kept.length) {
            if (inputAt >= 0) { sections.splice(inputAt, 1); }
            built.hasAnything = sections.length > 0;
            return;
        }
        var currentLabel = '';
        var n;
        for (n = 0; n < extra.length; n++) {
            if (extra[n].selected) { currentLabel = extra[n].label || ''; break; }
        }
        if (!input) {
            sections.unshift({
                id: 'input',
                title: (typeof i18n === 'function') ? i18n('Input') : 'Input',
                items: extra.slice(),
                layout: 'list',
                expanded: true,
                currentLabel: currentLabel,
                currentNum: null
            });
            built.hasAnything = true;
            return;
        }
        input.items = kept.concat(extra);
        if (currentLabel) { input.currentLabel = currentLabel; }
        built.hasAnything = sections.length > 0;
    }

    function mergeBluetoothInputs(built, extra) {
        var sections = (built && built.sections) ? built.sections.slice() : [];
        if (extra && extra.length) {
            var found = null;
            for (var i = 0; i < sections.length; i++) {
                if (sections[i] && sections[i].id === 'input') { found = sections[i]; break; }
            }
            var currentLabel = '';
            for (var n = 0; n < extra.length; n++) {
                if (extra[n].selected) { currentLabel = extra[n].label || ''; break; }
            }
            if (found) {
                found.items = (found.items || []).concat(extra);
                if (!found.currentLabel && currentLabel) { found.currentLabel = currentLabel; }
            } else {
                sections.unshift({
                    id: 'input',
                    title: (typeof i18n === 'function') ? i18n('Input') : 'Input',
                    items: extra,
                    layout: 'list',
                    expanded: true,
                    currentLabel: currentLabel,
                    currentNum: null
                });
            }
        }
        return {
            sections: sections,
            hasAnything: sections.length > 0,
            caps: built ? built.caps : null
        };
    }

    function withBluetoothInputs(playerId, built) {
        return loadBluetoothInputs(playerId).then(function(extra) {
            return mergeBluetoothInputs(built, extra);
        });
    }

    function sectionFilterIds(filter) {
        if (!filter) { return null; }
        if (filter === 'home') { return ['input', 'source', 'output', 'presets', 'dsp']; }
        if (filter === 'input') { return ['input', 'source', 'output']; }
        return [filter];
    }

    function wantsSection(filter, id) {
        var ids = sectionFilterIds(filter);
        return !ids || ids.indexOf(id) >= 0;
    }

    /**
     * Load applicable sections for the player.
     * filter: undefined (all), 'input', 'presets', 'dsp', 'sub', or 'home'
     * (home skips the subwoofer BLE read so the Input button can appear).
     * The home probe never asks Bluetooth. A menu open uses the 60 s cache,
     * paints at once, then fills the input rows in place.
     * Returns { sections: [{id,title,items:[]}], hasAnything:bool }
     */
    function loadMenu(store, filter) {
        var meta = playerMeta(store);
        var id = meta.id;
        if (!id || meta.isgroup) {
            return Promise.resolve({ sections: [], hasAnything: false, caps: null });
        }
        // Always re-probe caps when opening the menu (Bypass can change in SqueezeDSP UI)
        invalidateCaps(id);
        // Home status polls must not touch Bluetooth. Only an open menu does,
        // and it does not wait on that request.
        var fetchBluetooth = filter !== 'home' && wantsSection(filter, 'input');
        return detectCaps(id, meta).then(function(caps) {
            var jobs = [];
            var order = [];
            if (caps.wiim && wantsSection(filter, 'input')) {
                order.push('input');
                jobs.push(loadWiimSources(id));
            }
            if (caps.wiim && wantsSection(filter, 'output')) {
                order.push('output');
                jobs.push(loadWiimLineouts(id));
            }
            if (caps.dsp && wantsSection(filter, 'dsp')) {
                order.push('dsp');
                jobs.push(loadDspSection(id, caps.dspOn));
            }
            if (caps.denon && wantsSection(filter, 'source')) {
                order.push('source');
                jobs.push(loadDenonSources(id));
            }
            if (caps.sub && wantsSection(filter, 'sub')) {
                order.push('sub');
                jobs.push(loadSubPanels(id));
            }
            // WiiM hardware presets last — plain text list (not pills)
            if (caps.wiim && wantsSection(filter, 'presets')) {
                order.push('presets');
                jobs.push(loadWiimPresets(id));
            }
            // Same section for squeezelite / pCP / other non-WiiM players.
            if (!caps.wiim && wantsSection(filter, 'presets')) {
                order.push('presets');
                jobs.push(loadLmsPlayerPresets(id));
            }
            return Promise.all(jobs).then(function(lists) {
                var titles = {
                    input: (typeof i18n === 'function') ? i18n('Input') : 'Input',
                    output: (typeof i18n === 'function') ? i18n('Output') : 'Output',
                    presets: (typeof i18n === 'function') ? i18n('Presets') : 'Presets',
                    dsp: (typeof i18n === 'function') ? i18n('DSP presets') : 'DSP presets',
                    sub: (typeof i18n === 'function') ? i18n('Subwoofer') : 'Subwoofer',
                    source: (typeof i18n === 'function') ? i18n('Source') : 'Source'
                };
                var sections = [];
                for (var i = 0; i < order.length; i++) {
                    var items = lists[i] || [];
                    if (!items.length) { continue; }
                    var sid = order[i];
                    var currentLabel = '';
                    var currentNum = null;
                    var diffuseLabel = '';
                    for (var j = 0; j < items.length; j++) {
                        if (!items[j].selected) { continue; }
                        if (!currentLabel) {
                            currentLabel = items[j].label || '';
                            currentNum = items[j].number != null ? items[j].number : null;
                        }
                        if (items[j].verb === 'diffuse') {
                            diffuseLabel = items[j].label || diffuseLabel;
                        }
                    }
                    if (diffuseLabel) { currentLabel = diffuseLabel; }
                    if (sid === 'sub') {
                        currentLabel = items.length === 1 ? (items[0].label || '') : String(items.length);
                    }
                    if (sid === 'dsp' && !caps.dspOn) {
                        currentLabel = (typeof i18n === 'function') ? i18n('Disabled') : 'Disabled';
                    }
                    sections.push({
                        id: sid,
                        title: titles[sid] || sid,
                        items: items,
                        layout: 'list',
                        expanded: true,
                        currentLabel: currentLabel,
                        currentNum: currentNum
                    });
                }
                var merged = mergeBluetoothInputs({
                    sections: sections,
                    hasAnything: sections.length > 0,
                    caps: caps
                }, cachedBluetoothInputs(id) || []);
                if (fetchBluetooth && !bluetoothCacheFresh(id)) {
                    loadBluetoothInputs(id).then(function(extra) {
                        patchBluetoothInputs(merged, extra || []);
                    });
                }
                return merged;
            });
        });
    }

    /**
     * Load + apply a SqueezeDSP preset the same way the SqueezeDSP web UI does:
     * 1) readpresetSettings — copy preset → client settings.json
     * 2) saveall — rewrite settings and force DSP reload (seek 0.5s while playing)
     * setval key:Preset is broken (missing Utils::loadPrefs) so we never use it.
     */
    function parseSettingsJson(raw) {
        if (!raw) { return null; }
        try {
            return (typeof raw === 'string') ? JSON.parse(raw) : raw;
        } catch (e) {
            return null;
        }
    }

    function saveClientSettings(playerId, data) {
        if (!data || typeof data !== 'object') {
            data = {};
        }
        if (!data.Client || typeof data.Client !== 'object') {
            data.Client = {};
        }
        var payload = JSON.stringify(data);
        return lmsCommand(playerId, ['squeezedsp.saveall', 'val:' + payload]).then(function() {
            return lmsCommand(playerId, ['time', '+0.5']).catch(function() {
                return null;
            });
        }).then(function() {
            return true;
        });
    }

    /**
     * SqueezeDSP on/off, as its own web UI does it: flip Client.Bypass ("0" on,
     * "1" off) in the player JSON and write it back with saveall (which also
     * reloads the DSP on the playing track).
     */
    function setDspEnabled(playerId, on) {
        if (!playerId || typeof lmsCommand !== 'function') {
            return Promise.resolve(false);
        }
        return lmsCommand(playerId, ['squeezedsp.readclientSettings']).then(function(r) {
            var res = rpcResult(r);
            var data = parseSettingsJson(res && res.json) || {};
            if (!data.Client || typeof data.Client !== 'object') {
                data.Client = {};
            }
            if (res && (res.fresh_player === 1 || res.fresh_player === '1')) {
                // Same shape SqueezeDSP writes for a new player.
                if (data.ClientName == null) { data.ClientName = res.clientName || ''; }
                if (data.Revision == null) { data.Revision = 0; }
            }
            var cur = data.Client.Bypass;
            var val = on ? 0 : 1;
            data.Client.Bypass = (typeof cur === 'number') ? val : String(val);
            return saveClientSettings(playerId, data);
        }).then(function(ok) {
            invalidateCaps(playerId);
            return ok;
        }).catch(function() {
            return false;
        });
    }

    /** Clear active preset (SqueezeDSP UI "None" / value="-"). */
    function clearDspPreset(playerId) {
        return lmsCommand(playerId, ['squeezedsp.readclientSettings']).then(function(r) {
            var res = rpcResult(r);
            var data = parseSettingsJson(res && res.json) || {};
            if (!data.Client || typeof data.Client !== 'object') {
                data.Client = {};
            }
            data.Client.Last_preset = '';
            data.Client.Preset = '';
            data.PresetName = noneLabel();
            return saveClientSettings(playerId, data);
        }).catch(function() {
            return false;
        });
    }

    function applyDspPreset(playerId, item) {
        if (!item || typeof lmsCommand !== 'function') {
            return Promise.resolve(false);
        }
        // None / clear selection
        if (item.clearDsp || item.path === '-' || item.path === '' || /^none$/i.test(String(item.path || ''))) {
            return clearDspPreset(playerId);
        }
        var path = item.path ? String(item.path) : '';
        if (!path) {
            return Promise.resolve(false);
        }
        var label = item.label || displayNameFromPresetPath(path) || '';

        return lmsCommand(playerId, ['squeezedsp.readpresetSettings', 'presetFileName:' + path]).then(function(r) {
            var res = rpcResult(r);
            var data = parseSettingsJson(res && res.json);
            if (data) {
                return data;
            }
            // Fallback: re-read after copy
            return lmsCommand(playerId, ['squeezedsp.readclientSettings']).then(function(r2) {
                var res2 = rpcResult(r2);
                return parseSettingsJson(res2 && res2.json) || {};
            });
        }).then(function(data) {
            if (!data || typeof data !== 'object') {
                data = {};
            }
            if (!data.Client || typeof data.Client !== 'object') {
                data.Client = {};
            }
            // Stamp selection metadata so checkmarks and next load stay consistent.
            // Do not touch data.Revision — SqueezeDSP stores a version string there
            // (e.g. "0.1.08"), not a counter.
            data.Client.Last_preset = label;
            data.Client.Preset = path;
            data.PresetName = label;
            return saveClientSettings(playerId, data);
        }).catch(function() {
            return false;
        });
    }

    /**
     * Play the editor slot the same way GET /preset/N does: LMS button, then
     * Wi-Fi so a WiiM on Bluetooth or optical actually outputs that stream.
     */
    function applyWiimPreset(playerId, item) {
        var num = parseInt(item && item.number, 10);
        if (!playerId || !num) {
            return Promise.resolve(false);
        }
        activePresetNum[playerId] = num;
        // Remote stays on the WiiM. Local plays the Lyrion slot the button
        // actually names, and the plugin returns the renderer to wifi itself.
        return lmsCommand(playerId, ['wiimintegration', 'preset', String(num)]).then(function() {
            return true;
        }).catch(function() {
            return false;
        });
    }

    function applyItem(playerId, item) {
        if (!item || typeof lmsCommand !== 'function') {
            return Promise.resolve(false);
        }
        if (item.dspToggle) {
            return setDspEnabled(playerId, item.wantOn != null ? !!item.wantOn : !item.on);
        }
        if (item.applyDsp || item.section === 'dsp') {
            return applyDspPreset(playerId, item);
        }
        // Lyrion slots: play the url here. Do not send these to wiimintegration.
        if (item.section === 'presets' && item.lmsNative && item.url) {
            if (!playerId) {
                return Promise.resolve(false);
            }
            return lmsCommand(playerId, ['playlist', 'play', item.url, item.label || '']).then(function() {
                if (item.shuffle !== 1) {
                    return true;
                }
                return lmsCommand(playerId, ['playlist', 'shuffle', 1]).then(function() {
                    return true;
                });
            }).catch(function() {
                return false;
            });
        }
        if (item.section === 'presets' && item.number) {
            return applyWiimPreset(playerId, item);
        }
        if (!item.apply || !item.apply.length) {
            return Promise.resolve(false);
        }
        if (item.apply[0] === 'bluetooth' && item.apply[1] === 'input') {
            delete btInputCache[btCacheKey(playerId)];
        }
        return lmsCommand(playerId, item.apply.slice()).then(function() {
            var extras = item.applyExtra || [];
            if (!extras.length) {
                return true;
            }
            var chain = Promise.resolve();
            for (var i = 0; i < extras.length; i++) {
                (function(cmd) {
                    chain = chain.then(function() {
                        return lmsCommand(playerId, cmd.slice()).catch(function() { return null; });
                    });
                })(extras[i]);
            }
            return chain.then(function() { return true; });
        }).catch(function() {
            return false;
        });
    }

    global.PlayerPrefsMenu = {
        detectCaps: detectCaps,
        invalidateCaps: invalidateCaps,
        loadMenu: loadMenu,
        applyItem: applyItem,
        setDspEnabled: setDspEnabled,
        setSubSetting: setSubSetting,
        releaseSubBridge: releaseSubBridge,
        playerHasLinkedSub: playerHasLinkedSub,
        playerMeta: playerMeta,
        isWiimHeuristic: isWiimHeuristic,
        wiimPresetCopyUrl: wiimPresetCopyUrl,
        wiimBridgeBaseUrl: wiimBridgeBaseUrl
    };
})(typeof window !== 'undefined' ? window : this);
