/**
 * LMS-Material
 *
 * Copyright (c) 2018-2026 Craig Drummond <craig.p.drummond@gmail.com>
 * MIT license.
 */
'use strict';

const SEARCH_OTHER = {
    "band's campout":{svg:"bandcamp"},
    "bbc sounds":{svg:"bbc-sounds"},
    "deezer":{svg:"deezer"},
    "qobuz":{svg:"qobuz"},
    "spotty":{svg:"spotify"},
    "tidal":{svg:"tidal"},
    "youtube":{svg:"youtube"},
    "wefunk radio":{svg:"radio-station"},
    "tunein":{svg:"tunein"},
    "tunein radio":{svg:"tunein"},
    "podcasts":{svg:"podcast"},
    "podcast":{svg:"podcast"},
    "radio":{svg:"radio-station"},
    "radios":{svg:"radio-station"}
}

function searchOtherIconForTitle(title) {
    if (!title) {
        return undefined;
    }
    let lc = (''+title).toLowerCase();
    if (SEARCH_OTHER[lc]) {
        return SEARCH_OTHER[lc];
    }
    if (lc.indexOf('tunein')>=0 || lc.indexOf('radio')>=0) {
        return {svg:'tunein'};
    }
    if (lc.indexOf('podcast')>=0) {
        return {svg:'podcast'};
    }
    return undefined;
}


const SEARCH_ONLINE_TIMEOUT = 15000;
const SEARCH_EPISODE_TIMEOUT = 8000;
const SEARCH_ONLINE_LIMIT = 50;
const SEARCH_EPISODE_LIMIT = 8;
const SEARCH_EPISODE_SHOWS = 3;

function searchWithTimeout(promise, ms) {
    return new Promise(function(resolve, reject) {
        var settled = false;
        var timer = setTimeout(function() {
            if (settled) {
                return;
            }
            settled = true;
            reject({timeout: true});
        }, ms);
        promise.then(function(val) {
            if (settled) {
                return;
            }
            settled = true;
            clearTimeout(timer);
            resolve(val);
        }).catch(function(err) {
            if (settled) {
                return;
            }
            settled = true;
            clearTimeout(timer);
            reject(err);
        });
    });
}

function searchItemNormTitle(it) {
    var t = (it && (it.title || it.plainTitle) || '').toString().toLowerCase();
    try {
        t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    } catch (e) {}
    return t.replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function searchItemUrl(it) {
    if (!it) {
        return '';
    }
    if (it.presetParams && (it.presetParams.favorites_url || it.presetParams.url)) {
        return it.presetParams.favorites_url || it.presetParams.url;
    }
    return it.url || '';
}

function searchIsJunkItem(it) {
    if (!it || it.header || it.type=='html' || it.type=='text' || it.type=='search' ||
        it.type=='entry' || it.type=='redirect' || it.style=='itemNoAction') {
        return true;
    }
    var t = (it.title || '').toString().trim();
    if (!t || t==='Vide' || /^no stations added/i.test(t)) {
        return true;
    }
    return false;
}

function searchLooksLikeEpisode(it) {
    if (!it) {
        return false;
    }
    if (it.searchEpisode || it.isEpisode) {
        return true;
    }
    // Live stations often have type=audio, a stream URL, and goAction=play.
    // Only treat as an episode when there is no stream URL and the title
    // looks like a dated, timed segment, or the item is a playable feed entry.
    var title = it.title || '';
    var hasDuration = /\(\s*\d+:\d+\s*\)/.test(title);
    var hasDate = /(20\d{2}|monday|tuesday|wednesday|thursday|friday|saturday|sunday|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)/i.test(title);
    if (hasDuration && hasDate) {
        return true;
    }
    if ((it.goAction=='play' || it.goAction=='playControl' || it.style=='itemplay' || it.style=='item_play') &&
        !searchItemUrl(it) && !it.isRadio && it.type!='audio') {
        return true;
    }
    return false;
}

function searchClassifyRadioItem(it) {
    if (it && (it.searchEpisode || it.isEpisode || searchLooksLikeEpisode(it))) {
        return SEARCH_EPISODES_CAT;
    }
    if (it && (it.isRadio || it.type=='audio' || searchItemUrl(it))) {
        return SEARCH_RADIOS_CAT;
    }
    return SEARCH_PODCASTS_CAT;
}

function searchDedupItems(items) {
    var seen = new Set();
    var out = [];
    for (var i=0, len=items.length; i<len; ++i) {
        var it = items[i];
        var url = searchItemUrl(it);
        var titleKey = searchItemNormTitle(it);
        var key = url ? ('u:'+url) : (titleKey ? ('t:'+titleKey) : '');
        if (key && seen.has(key)) {
            continue;
        }
        if (titleKey && seen.has('t:'+titleKey)) {
            continue;
        }
        if (key) {
            seen.add(key);
        }
        if (titleKey) {
            seen.add('t:'+titleKey);
        }
        out.push(it);
    }
    return out;
}

function searchParamsToList(params) {
    var out = [];
    if (!params) {
        return out;
    }
    if (Array.isArray(params)) {
        return params.slice();
    }
    Object.keys(params).forEach(function(k) {
        if (k==='search' && params[k]==='__TAGGEDINPUT__') {
            return;
        }
        if (params[k]===undefined || params[k]===null) {
            return;
        }
        out.push(k+':'+params[k]);
    });
    return out;
}

function searchShowGo(it) {
    if (!it) {
        return null;
    }
    if (it._searchGo && it._searchGo.cmd) {
        return it._searchGo;
    }
    if (it.actions && it.actions.go && it.actions.go.cmd) {
        return {cmd: it.actions.go.cmd, params: it.actions.go.params};
    }
    if (it.params && it.params.item_id) {
        return null;
    }
    return null;
}

function searchAttachPlayActions(item, baseActions) {
    if (!item || !baseActions) {
        return;
    }
    var play = baseActions.play || baseActions.go;
    if (!play || !play.cmd) {
        return;
    }
    item.actions = item.actions || {};
    if (!item.actions.play) {
        item.actions.play = {
            cmd: play.cmd.slice(),
            params: Object.assign({}, play.params || {}),
            itemsParams: play.itemsParams || 'params',
            player: 0,
            nextWindow: play.nextWindow
        };
    }
    if (!item.actions.go) {
        item.actions.go = item.actions.play;
    }
    if (baseActions.add && baseActions.add.cmd && !item.actions.add) {
        item.actions.add = {
            cmd: baseActions.add.cmd.slice(),
            params: Object.assign({}, baseActions.add.params || {}),
            itemsParams: baseActions.add.itemsParams || 'params',
            player: 0
        };
    }
}

function searchStashGo(items) {
    if (!items) {
        return;
    }
    for (var i=0, len=items.length; i<len; ++i) {
        var it = items[i];
        if (it && !it._searchGo && it.actions && it.actions.go && it.actions.go.cmd) {
            it._searchGo = {cmd: it.actions.go.cmd.slice(), params: Object.assign({}, it.actions.go.params || {})};
        }
    }
}

function searchScoreShow(it, term) {
    var n = searchItemNormTitle(it);
    var q = searchItemNormTitle({title: term});
    if (!n || !q) {
        return 0;
    }
    if (n===q) {
        return 100;
    }
    if (n.indexOf(q)>=0) {
        return 80;
    }
    var toks = q.split(' ').filter(function(t) { return t.length>1; });
    var hit = 0;
    for (var i=0; i<toks.length; ++i) {
        if (n.indexOf(toks[i])>=0) {
            hit += 1;
        }
    }
    return hit*10;
}

function prepareSearchResults(results) {
    var out = [];
    var radioItems = [];
    var podcastItems = [];
    var episodeItems = [];
    var radioCmd, podcastCmd, episodeCmd;
    for (var i=0, len=results.length; i<len; ++i) {
        var r = results[i];
        var cat = r.command && r.command.cat;
        if (cat==SEARCH_RADIOS_CAT || cat==SEARCH_PODCASTS_CAT || cat==SEARCH_EPISODES_CAT) {
            var loop = (r.resp && r.resp.items) || [];
            for (var j=0, jlen=loop.length; j<jlen; ++j) {
                var it = loop[j];
                if (searchIsJunkItem(it)) {
                    continue;
                }
                var dest = (it.searchEpisode || cat==SEARCH_EPISODES_CAT)
                    ? SEARCH_EPISODES_CAT
                    : searchClassifyRadioItem(it);
                if (dest==SEARCH_RADIOS_CAT) {
                    if (!it.svg && !it.icon && !it.image) {
                        it.svg = 'radio-station';
                    }
                    if (typeof SECTION_RADIO!=='undefined') {
                        it.section = SECTION_RADIO;
                    }
                    it.isRadio = true;
                    radioItems.push(it);
                    radioCmd = radioCmd || r.command;
                } else if (dest==SEARCH_EPISODES_CAT) {
                    if (!it.svg && !it.icon && !it.image) {
                        it.svg = 'podcast';
                    }
                    if (typeof SECTION_PODCASTS!=='undefined') {
                        it.section = SECTION_PODCASTS;
                    }
                    episodeItems.push(it);
                    episodeCmd = episodeCmd || r.command;
                } else {
                    if (!it.svg && !it.icon && !it.image) {
                        it.svg = 'podcast';
                    }
                    if (typeof SECTION_PODCASTS!=='undefined') {
                        it.section = SECTION_PODCASTS;
                    }
                    podcastItems.push(it);
                    podcastCmd = podcastCmd || r.command;
                }
            }
        } else {
            out.push(r);
        }
    }
    radioItems = searchDedupItems(radioItems);
    podcastItems = searchDedupItems(podcastItems);
    episodeItems = searchDedupItems(episodeItems);
    if (radioItems.length>0) {
        out.push({command: {cat:SEARCH_RADIOS_CAT}, resp:{items:radioItems}});
    }
    if (podcastItems.length>0) {
        out.push({command: {cat:SEARCH_PODCASTS_CAT}, resp:{items:podcastItems}});
    }
    if (episodeItems.length>0) {
        out.push({command: {cat:SEARCH_EPISODES_CAT}, resp:{items:episodeItems}});
    }
    out.sort(function(a, b) { return a.command.cat<b.command.cat ? -1 : 1; });
    return out;
}

function buildSearchResp(view) {
    let results = prepareSearchResults(view.results);
    let items=[];
    let total=0;
    let forceList = !isSetToUseGrid(GRID_TOP);
    let gridClamp = numScrollItems(view, document.getElementById("browse-view"));
    for (let i=0, len=results.length; i<len; ++i) {
        let all = [];
        let cat = results[i].command.cat;
        let useList = forceList ||
                      SEARCH_TRACKS_CAT==cat ||
                      SEARCH_EPISODES_CAT==cat ||
                      (SEARCH_ARTISTS_CAT==cat && (!isSetToUseGrid({command:['artists']}) || !LMS_P_MAI || !lmsOptions.showArtistImages)) ||
                      (SEARCH_ALBUMS_CAT==cat && !isSetToUseGrid({command:['albums']})) ||
                      (SEARCH_PLAYLISTS_CAT==cat && (!lmsOptions.playlistImages || !isSetToUseGrid({command:['playlists']})))
        let maxItems = useList ? LMS_INITIAL_SEARCH_RESULTS : gridClamp;
        let numItems = results[i].resp.items.length;
        let clamped = SEARCH_OTHER_CAT!=cat && numItems>maxItems
        let limit = clamped ? maxItems : numItems;
        let titleParam = clamped ? limit+" / "+numItems : numItems;
        let filter = undefined;

        total+=numItems;
        if (SEARCH_ARTISTS_CAT==cat) {
            //useList = !getLocalStorageBool('artists-grid', true);
            filter = FILTER_PREFIX+"artist";
            items.push({title: i18n("Artists") + " ("+titleParam+")", id:filter, header:true, hidesub:true, svg:"artist",
                        allItems: clamped ? all : undefined, subtitle: i18np("1 Artist", "%1 Artists", numItems), searchcat:cat, useList:useList});
        } else if (SEARCH_ALBUMS_CAT==cat) {
            //useList = !getLocalStorageBool('albums-grid', true);
            filter = FILTER_PREFIX+"album";
            items.push({title: (lmsOptions.supportReleaseTypes ? i18n("Releases") : i18n("Albums")) + " ("+titleParam+")",
                        id:filter, header:true, hidesub:true, svg: lmsOptions.supportReleaseTypes ? "release" : undefined,
                        icon: lmsOptions.supportReleaseTypes ? undefined : "album",
                        allItems: clamped ? all : undefined, subtitle:lmsOptions.supportReleaseTypes ? i18np("1 Release", "%1 Releases", numItems) : i18np("1 Album", "%1 Albums", numItems),
                        searchcat:cat, useList:useList});
        } else if (SEARCH_WORKS_CAT==cat) {
            if (numItems>0) {
                //useList = !getLocalStorageBool('works-grid', true);
                filter = FILTER_PREFIX+"work";
                items.push({title: i18n("Works") + " ("+titleParam+")",
                            id:filter, header:true, hidesub:true, svg: "classical-work",
                            allItems: clamped ? all : undefined, subtitle:i18np("1 Work", "%1 Works", numItems),
                            searchcat:cat, useList:useList});
            }
        } else if (SEARCH_TRACKS_CAT==cat) {
            filter = FILTER_PREFIX+"track";
            items.push({title: i18n("Tracks", titleParam) + " ("+titleParam+")", id:filter, header:true, hidesub:true,
                        allItems: clamped ? all : undefined, subtitle: i18np("1 Track", "%1 Tracks", numItems),
                        icon: "music_note", searchcat:cat, useList:useList});
        } else if (SEARCH_PLAYLISTS_CAT==cat) {
            //useList = !lmsOptions.playlistImages || !getLocalStorageBool('playlists-grid', true);
            filter = FILTER_PREFIX+"playlist";
            items.push({title: i18n("Playlists") + " ("+titleParam+")", id:filter, header:true, hidesub:true, icon:"list",
                        allItems: clamped ? all : undefined, subtitle: i18np("1 Playlist", "%1 Playlists", numItems),
                        searchcat:cat, useList:useList});
        } else if (SEARCH_RADIOS_CAT==cat) {
            filter = FILTER_PREFIX+"radio";
            items.push({title: i18n("Radio") + " ("+titleParam+")", id:filter, header:true, hidesub:true, svg:"radio-station",
                        allItems: clamped ? all : undefined, subtitle: i18np("1 Station", "%1 Stations", numItems),
                        searchcat:cat, useList:useList});
        } else if (SEARCH_PODCASTS_CAT==cat) {
            filter = FILTER_PREFIX+"podcast";
            items.push({title: i18n("Podcasts") + " ("+titleParam+")", id:filter, header:true, hidesub:true, svg:"podcast",
                        allItems: clamped ? all : undefined, subtitle: i18np("1 Podcast", "%1 Podcasts", numItems),
                        searchcat:cat, useList:useList});
        } else if (SEARCH_EPISODES_CAT==cat) {
            filter = FILTER_PREFIX+"episode";
            items.push({title: i18n("Episodes") + " ("+titleParam+")", id:filter, header:true, hidesub:true, svg:"podcast",
                        allItems: clamped ? all : undefined, subtitle: i18np("1 Episode", "%1 Episodes", numItems),
                        searchcat:cat, useList:useList});
        } else if (SEARCH_OTHER_CAT==cat) {
            items.push({title: i18n("Search on..."), id:"search.other", header:true, icon:"search", searchcat:cat, useList:useList});
        }
        let list = useList ? items : [];
        for (let idx=0, loop=results[i].resp.items; idx<numItems; ++idx) {
            let itm = loop[idx];
            itm.filter=filter;
            if (idx<limit) {
                list.push(itm);
            }
            if (clamped) {
                all.push(itm);
            }
        }
        if (!useList) {
            items.push({items: list, searchcat:cat});
        }
    }
    return items;
}


const SEARCH_ENTER_MS = 200;
const SEARCH_ENTER_STAGGER = 25;
const SEARCH_ENTER_STAGGER_MAX = 8;

function searchPrefersReducedMotion() {
    try {
        return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
        return false;
    }
}

function searchStableItemId(it, cat, idx) {
    if (it && it.id!=null && it.id!=='') {
        return String(it.id);
    }
    var url = searchItemUrl(it);
    if (url) {
        return 'search.u:'+url;
    }
    var title = searchItemNormTitle(it);
    if (title) {
        return 'search.t:'+(cat||'')+':'+title;
    }
    return 'search.i:'+(cat||'')+':'+idx;
}

function searchWalkResultItems(items, fn) {
    if (!items) {
        return;
    }
    for (var i=0, len=items.length; i<len; ++i) {
        var it = items[i];
        if (!it) {
            continue;
        }
        fn(it, i);
        // Grid group from buildSearchResp: {items:[...], searchcat}
        if (it.items && !it.header && (it.searchcat!=null || (!it.title && !it.type && !it.icon && !it.svg))) {
            searchWalkResultItems(it.items, fn);
        }
    }
}

function searchMarkEnterItems(owner, items) {
    if (!owner) {
        return;
    }
    if (!owner._searchSeenIds) {
        owner._searchSeenIds = new Set();
    }
    var seen = owner._searchSeenIds;
    var reduced = searchPrefersReducedMotion();
    var fresh = [];
    searchWalkResultItems(items, function(it, idx) {
        if (it.id==null || it.id==='') {
            it.id = searchStableItemId(it, it.searchcat || it.filter, idx);
        }
        var id = String(it.id);
        if (seen.has(id)) {
            it._searchEnter = false;
            return;
        }
        seen.add(id);
        if (reduced) {
            it._searchEnter = false;
            return;
        }
        fresh.push(it);
    });
    if (!owner._searchEnterTimers) {
        owner._searchEnterTimers = [];
    }
    for (var i=0, len=fresh.length; i<len; ++i) {
        var itm = fresh[i];
        var delay = Math.min(i, SEARCH_ENTER_STAGGER_MAX) * SEARCH_ENTER_STAGGER;
        if (typeof Vue!=='undefined' && Vue.set) {
            Vue.set(itm, '_searchEnter', true);
            Vue.set(itm, '_searchEnterDelay', delay);
        } else {
            itm._searchEnter = true;
            itm._searchEnterDelay = delay;
        }
        (function(item, wait) {
            var t = setTimeout(function() {
                if (typeof Vue!=='undefined' && Vue.set) {
                    Vue.set(item, '_searchEnter', false);
                } else {
                    item._searchEnter = false;
                }
            }, wait);
            owner._searchEnterTimers.push(t);
        })(itm, delay + SEARCH_ENTER_MS + 40);
    }
}

let seachReqId = 0;
Vue.component('lms-search-field', {
    template: `
<v-layout class="lms-search-field">
 <form class="lms-search-list-form" @submit.prevent="submitSearch">
  <input type="text" inputmode="search" class="lms-search-native lms-search lib-search" ref="entry" id="browse-search-input"
   :placeholder="searchLabel" enterkeyhint="search" autocorrect="off" autocomplete="off" autocapitalize="none" spellcheck="false"
   @input="textChanged($event)" @keydown="searchNavKeyDown($event)" @focus="onFocus" @blur="onBlur">
 </form>
 <v-btn v-if="term && term.length>0" flat icon class="toolbar-button" :title="i18n('Clear')" @mousedown.prevent="clearTerm()"><v-icon>cancel</v-icon></v-btn>
 <v-icon v-if="searching" class="toolbar-button pulse">search</v-icon>
 <v-btn v-if="!searching && !queryParams.party && history.length>0 && (history.length>1 || history[0]!=term)" flat icon class="toolbar-button" @click="showHistory()"><v-icon>history</v-icon></v-btn>
 <v-btn v-if="!searching && !queryParams.party" :title="ACTIONS[ADV_SEARCH_ACTION].title" flat icon class="toolbar-button" @click="advanced()"><img :src="ACTIONS[ADV_SEARCH_ACTION].svg | svgIcon(darkUi)"></img></v-btn>
</v-layout>
`,
    props: {
        view: {
            type: Object,
            required: false
        }
    },
    data() {
        return {
            term: "",
            searching: false,
            history: []
        }
    },
    computed: {
        darkUi() {
            return this.$store.state.darkUi
        },
        searchLabel() {
            return ACTIONS[SEARCH_LIB_ACTION].title;
        },
        searchHint() {
            if (IS_MOBILE) {
                return undefined;
            }
            return this.view && this.view.browseListNavActive()
                     ? i18n('↑↓ navigate') + ' · ' + i18n('Enter to open') + ' · ' + i18n('%1 to play', shortcutStr('Enter'))
                     : undefined;
        }
    },
    mounted() {
        this.term = getLocalStorageVal('search', '');
        this.history = JSON.parse(getLocalStorageVal('searchHistory', '[]'));
        this.syncSearchEmpty();
        this.commands=[];
        this.results=[];
        this.searching=false;
        this.str = "";
        this.prevPage = undefined;
        this.writeTermToInput();
        if (this.view && this.view.searchActive==1) {
            this.$nextTick(function() { focusBrowseSearchInput(); }.bind(this));
        }
        this._onSearchFor = function(text, prevPage) {
            this.setTerm(text);
            this.prevPage = prevPage;
            this.searchNow();
        }.bind(this);
        this._onSearchInitial = function() {
            let item = {cancache:false, title:i18n("Search"), id:SEARCH_ID, type:"search", libsearch:true};
            this.$emit('results', item, {command:[], params:[]}, { items:[], baseActions:[], canUseGrid: false, jumplist:[]}, this.prevPage);
        }.bind(this);
        this._onSearchFocus = function() {
            focusBrowseSearchInput();
        }.bind(this);
        bus.$on('search-for', this._onSearchFor);
        bus.$on('search-initial', this._onSearchInitial);
        bus.$on('search-focus', this._onSearchFocus);
        this._onSearchDismiss = function() {
            this.cancel();
        }.bind(this);
        bus.$on('lib-search-dismiss', this._onSearchDismiss);
        this._onSearchHistoryCleared = function() {
            this.history = [];
            setLocalStorageVal('searchHistory', JSON.stringify([]));
        }.bind(this);
        bus.$on('search-history-cleared', this._onSearchHistoryCleared);
    },
    methods: {
        cancel() {
            this.stopDebounce();
            this.stopSearchEmit();
            this.clearSearchEnterTimers();
            this._searchSeenIds = new Set();
            if (this.searching) {
                this.commands=[];
                this.results=[];
                this.searching=false;
                seachReqId++;
            }
            if (this.view) {
                this.view.browseSearching = false;
            }
        },
        stopDebounce() {
            if (undefined!=this.debounceTimer) {
                clearTimeout(this.debounceTimer);
                this.debounceTimer = undefined;
            }
        },
        getInputEl() {
            if (this.$refs.entry && this.$refs.entry.tagName==='INPUT') {
                return this.$refs.entry;
            }
            return document.getElementById('browse-search-input');
        },
        writeTermToInput() {
            let el = this.getInputEl();
            if (el && el.value!==(this.term||'')) {
                el.value = this.term||'';
            }
        },
        setTerm(val) {
            this.term = val==null ? '' : ''+val;
            this.writeTermToInput();
            this.syncSearchEmpty();
        },
        clearTerm() {
            this.setTerm('');
            this.str = '';
            this.stopDebounce();
            if (this.view && 1==this.view.searchActive) {
                bus.$emit('search-initial');
            }
            focusBrowseSearchInput();
        },
        termValueFromEvent(event) {
            if (undefined==event || event===null) {
                return this.term;
            }
            if (typeof event==='string' || typeof event==='number') {
                return ''+event;
            }
            if (event.target && undefined!=event.target.value) {
                return ''+event.target.value;
            }
            return this.term;
        },
        scheduleSearch() {
            this.stopDebounce();
            this.debounceTimer = setTimeout(function () {
                this.searchNow();
            }.bind(this), 400);
        },
        advanced() {
            bus.$emit('closeLibSearch');
            bus.$emit('dlg.open', 'advancedsearch', true, this.$store.state.library ? this.$store.state.library : LMS_DEFAULT_LIBRARY);
        },
        textChanged(event) {
            this.term = this.termValueFromEvent(event);
            this.syncSearchEmpty();
            this.scheduleSearch();
        },
        blurSearchInput() {
            try {
                let away = this.getInputEl();
                if (away && away.blur) {
                    away.blur();
                }
            } catch (e) {}
        },
        onFocus(event) {
            if (this.view && this.view.$store && this.view.$store.state.page!='browse') {
                this.blurSearchInput();
                return;
            }
            let armed = !!(window._mskLibSearchArm || (this.view && this.view._libSearchArm));
            let open = !!(this.view && 1==this.view.searchActive);
            let trusted = !!(event && event.isTrusted);
            // Already in library search, or the button armed this tap: show the bar.
            if (open || armed) {
                let host = document.querySelector('.browse-lib-search-host');
                if (host) {
                    host.classList.add('active');
                }
                if (this.view && this.view.searchActive!=1) {
                    this.view.searchActive = 1;
                    bus.$emit('search-initial');
                }
                return;
            }
            // Programmatic focus after leaving the results. Do not paint the bar.
            if (!trusted) {
                this.blurSearchInput();
                if (this.view && typeof this.view.clearLibSearchHostChrome==='function') {
                    this.view.clearLibSearchHostChrome();
                }
                return;
            }
            // Label tap focuses the field before the click handler opens search.
            // Keep that caret for this turn. A restored focus with no search
            // button behind it must not leave the header on the next page.
            let view = this.view;
            let epoch = view ? (view._libSearchEpoch||0) : 0;
            let self = this;
            setTimeout(function() {
                if (!view) {
                    return;
                }
                if (1==view.searchActive || view._libSearchArm || window._mskLibSearchArm) {
                    return;
                }
                if ((view._libSearchEpoch||0)!=epoch) {
                    self.blurSearchInput();
                    if (typeof view.clearLibSearchHostChrome==='function') {
                        view.clearLibSearchHostChrome();
                    }
                    return;
                }
                self.blurSearchInput();
                if (typeof view.clearLibSearchHostChrome==='function') {
                    view.clearLibSearchHostChrome();
                }
            }, 0);
        },
        onBlur() {
            this.stopDebounce();
            if (IS_MOBILE) {
                return;
            }
            this.searchNow();
        },
        retractSearchKeyboard() {
            if (!IS_MOBILE) {
                return;
            }
            let self = this;
            this.blurSearchInput();
            setTimeout(function() {
                self.blurSearchInput();
            }, 0);
        },
        submitSearch() {
            this.searchNow(true);
            this.retractSearchKeyboard();
        },
        searchNavKeyDown(e) {
            if (!e) {
                return;
            }
            if (e.key==='Enter' || e.keyCode===13 || e.which===13) {
                try { e.preventDefault(); } catch (ex) {}
                try { e.stopPropagation(); } catch (ex2) {}
                this.searchNow(true);
                this.retractSearchKeyboard();
                return;
            }
            if (this.view && this.view.browseListNavFromKey(e)) {
                return;
            }
        },
        searchNow(force) {
            if (this.view && 1!=this.view.searchActive && !window._mskLibSearchArm && !this.view._libSearchArm) {
                this.cancel();
                return;
            }
            this._libSearchEpoch = this.view ? (this.view._libSearchEpoch||0) : 0;
            try {
                let el = this.getInputEl();
                if (el && undefined!=el.value) {
                    this.term = el.value;
                }
            } catch (e) {}
            if (undefined==this.term) {
                return;
            }
            let str = this.term.trim().replace(/\s+/g, " ");
            if (str.length<2) {
                return;
            }
            if (!force && str==this.str) {
                return;
            }
            this.cancel();
            this.results = [];
            this.str = str;
            setLocalStorageVal('search', this.str);
            this.addToHistory(str);
            this.commands=[];
            if (!queryParams.party) {
                this.commands.push({cat:SEARCH_ARTISTS_CAT, command:["artists"], params:["tags:s", "search:"+this.str]});
                this.commands.push({cat:SEARCH_ALBUMS_CAT, command:["albums"], params:[(lmsOptions.showAllArtists ? ALBUM_TAGS_ALL_ARTISTS : ALBUM_TAGS).replace("W", "")+(lmsOptions.serviceEmblems ? "E" : ""), "search:"+this.str]});
                this.commands.push({cat:SEARCH_WORKS_CAT, command:["works"], params:["search:"+this.str]});
            }
            this.commands.push({cat:SEARCH_TRACKS_CAT, command:["tracks"], params:[SEARCH_TRACK_TAGS+"elcy"+
                                                                   (this.$store.state.showRating ? "R" : "")+
                                                                   (lmsOptions.serviceEmblems ? "E" : "")+
                                                                   (lmsOptions.techInfo ? TECH_INFO_TAGS : ""), "search:"+this.str]});
            if (!queryParams.party) {
                this.commands.push({cat:SEARCH_PLAYLISTS_CAT, command:["playlists"], params:["tags:su", "search:"+this.str]});
                // Real provider searches: "radios search:term" only returns the
                // radio category menu (Favourites, Local, Music, ...), not stations.
                this.commands.push({cat:SEARCH_RADIOS_CAT, source:"tunein", online:true, timeout:SEARCH_ONLINE_TIMEOUT,
                    command:["search", "items"], params:["menu:search", "search:"+this.str]});
                this.commands.push({cat:SEARCH_RADIOS_CAT, source:"radionet", online:true, timeout:SEARCH_ONLINE_TIMEOUT,
                    command:["radionet", "items"], params:["menu:radionet", "item_id:0", "cachesearch:1", "search:"+this.str]});
                this.commands.push({cat:SEARCH_RADIOS_CAT, source:"rnp", online:true, timeout:SEARCH_ONLINE_TIMEOUT,
                    command:["radionowplaying", "items"], params:["menu:radionowplaying", "item_id:0", "cachesearch:1", "search:"+this.str]});
                this.commands.push({cat:SEARCH_PODCASTS_CAT, source:"podcasts", online:true, timeout:SEARCH_ONLINE_TIMEOUT,
                    command:["podcasts", "items"], params:["menu:podcasts", "item_id:0", "cachesearch:1", "search:"+this.str]});
                this.commands.push({cat:SEARCH_OTHER_CAT, command:["globalsearch", "items"], params:["menu:1", "search:"+this.str]});
            }
            let libId = this.$store.state.library ? this.$store.state.library : LMS_DEFAULT_LIBRARY;
            if (libId) {
                for (let i=0, len=this.commands.length; i<len; ++i) {
                    let cat = this.commands[i].cat;
                    if (cat==SEARCH_RADIOS_CAT || cat==SEARCH_PODCASTS_CAT || cat==SEARCH_EPISODES_CAT || cat==SEARCH_OTHER_CAT) {
                        continue;
                    }
                    this.commands[i].params.push("library_id:"+libId);
                }
            }
            this.searching = true;
            seachReqId++;
            if (this.view) {
                this.view.browseSearching = true;
                this.view.fetchingItem = SEARCH_ID;
                this.view.items = [];
                this.view.jumplist = [];
                this.view.filteredJumplist = [];
            }
            this.doSearch();
        },
        addToHistory(str) {
            for (let i=0, len=this.history.length; i<len; ++i) {
                if (str==this.history[i]) {
                    this.history.splice(i, 1);
                    break;
                }
            }
            this.history.unshift(str);
            if (this.history.length>20) {
                this.history = this.history.slice(0, 20);
            }
            setLocalStorageVal('searchHistory', JSON.stringify(this.history));
            this.syncSearchEmpty();
        },
        stillCurrentSearch(reqId) {
            if (!this.searching || reqId!=seachReqId) {
                return false;
            }
            if (this.view && (1!=this.view.searchActive || (this.view._libSearchEpoch||0)!=this._libSearchEpoch)) {
                return false;
            }
            return true;
        },
        emitSearchResults(final) {
            if (!this.searching && !final) {
                return;
            }
            if (this.view && (1!=this.view.searchActive || (this.view._libSearchEpoch||0)!=this._libSearchEpoch)) {
                this.searching = false;
                this.commands = [];
                this.results = [];
                if (this.view.fetchingItem==SEARCH_ID) {
                    this.view.fetchingItem = undefined;
                }
                this.view.browseSearching = false;
                return;
            }
            if (0==this.results.length) {
                if (final) {
                    bus.$emit('showMessage', i18n('No results found'));
                    this.finishSearch();
                }
                return;
            }
            let item = {cancache:false, title:i18n("Search") + SEPARATOR + this.str, id:SEARCH_ID, type:"search", libsearch:true};
            let items = buildSearchResp(this);
            searchMarkEnterItems(this, items);
            this.$emit('results', item, {command:[], params:[]}, { items:items, baseActions:[], canUseGrid: false, jumplist:[], allowHoverBtns:true}, this.prevPage);
            if (!final && this.view && this.searching) {
                this.view.browseSearching = true;
                this.view.fetchingItem = SEARCH_ID;
            }
        },
        finishSearch() {
            this.commands=[];
            this.searching=false;
            this.stopSearchEmit();
            if (this.view) {
                this.view.browseSearching = false;
                if (this.view.fetchingItem==SEARCH_ID) {
                    this.view.fetchingItem = undefined;
                }
            }
        },
        stopSearchEmit() {
            if (undefined!=this._searchEmitTimer) {
                clearTimeout(this._searchEmitTimer);
                this._searchEmitTimer = undefined;
            }
        },
        clearSearchEnterTimers() {
            if (this._searchEnterTimers) {
                for (let i=0, len=this._searchEnterTimers.length; i<len; ++i) {
                    clearTimeout(this._searchEnterTimers[i]);
                }
            }
            this._searchEnterTimers = [];
        },
        scheduleSearchEmit() {
            if (undefined!=this._searchEmitTimer) {
                return;
            }
            this._searchEmitTimer = setTimeout(function() {
                this._searchEmitTimer = undefined;
                this.emitSearchResults(false);
            }.bind(this), 40);
        },
        runSearchCommand(command, reqId) {
            let self = this;
            let online = !!command.online || command.cat==SEARCH_RADIOS_CAT || command.cat==SEARCH_PODCASTS_CAT || command.cat==SEARCH_EPISODES_CAT || command.cat==SEARCH_OTHER_CAT;
            let usePlayer = online && this.$store.state.player ? this.$store.state.player.id : "";
            let start = SEARCH_PLAYLISTS_CAT==command.cat ? 1 : 0;
            let limit = command.limit || (command.online ? SEARCH_ONLINE_LIMIT : LMS_SEARCH_LIMIT);
            let p = lmsList(usePlayer, command.command, command.params, start, limit, false, reqId);
            if (command.timeout) {
                p = searchWithTimeout(p, command.timeout);
            }
            return p.then(({data}) => {
                if (!data || !self.stillCurrentSearch(reqId)) {
                    return;
                }
                // Some providers echo a stale id; accept if this search is still current.
                if (undefined!=data.id && data.id!=0 && String(data.id)!==String(reqId)) {
                    return;
                }
                let resp = parseBrowseResp(data, command.parseParent, {isSearch:true});
                searchStashGo(resp.items);
                if (SEARCH_OTHER_CAT==command.cat) {
                    let items = resp.items;
                    resp.items = [];
                    for (let i=0, len=items.length; i<len; ++i) {
                        let icon = searchOtherIconForTitle(items[i].title);
                        if (undefined!=icon) {
                            items[i].icon = icon.icon;
                            items[i].svg = icon.svg;
                            resp.items.push(items[i]);
                        }
                    }
                }
                if (resp.items && resp.items.length>0) {
                    self.results.push({command:command, params:command.params, resp:resp, source:command.source});
                    self.scheduleSearchEmit();
                }
            }).catch(function() { /* timeout or error: skip this provider */ });
        },
        fetchSearchEpisodes(player, reqId) {
            let self = this;
            let shows = [];
            for (let i=0, len=this.results.length; i<len; ++i) {
                let r = this.results[i];
                if (!r || !r.resp || !r.resp.items) {
                    continue;
                }
                let cat = r.command && r.command.cat;
                if (cat!=SEARCH_PODCASTS_CAT && cat!=SEARCH_RADIOS_CAT) {
                    continue;
                }
                for (let j=0, jlen=r.resp.items.length; j<jlen; ++j) {
                    let it = r.resp.items[j];
                    if (searchIsJunkItem(it) || searchClassifyRadioItem(it)==SEARCH_RADIOS_CAT || it.searchEpisode) {
                        continue;
                    }
                    let go = searchShowGo(it);
                    if (!go || !go.cmd) {
                        continue;
                    }
                    shows.push({item:it, go:go, score:searchScoreShow(it, self.str)});
                }
            }
            shows.sort(function(a, b) { return b.score-a.score; });
            var strong = shows.filter(function(s) { return s.score>=20; });
            shows = (strong.length>0 ? strong : shows).slice(0, SEARCH_EPISODE_SHOWS);
            if (shows.length<1) {
                return Promise.resolve();
            }
            let tasks = shows.map(function(show) {
                let params = searchParamsToList(show.go.params);
                let p = lmsList(player || "", show.go.cmd, params, 0, SEARCH_EPISODE_LIMIT, false, reqId);
                p = searchWithTimeout(p, SEARCH_EPISODE_TIMEOUT);
                return p.then(({data}) => {
                    if (!data || !self.stillCurrentSearch(reqId)) {
                        return;
                    }
                    let resp = parseBrowseResp(data, show.item, {isSearch:true});
                    let episodes = [];
                    let base = (data.result && data.result.base && data.result.base.actions) || (resp && resp.baseActions);
                    for (let i=0, loop=resp.items||[], len=loop.length; i<len; ++i) {
                        let ep = loop[i];
                        if (searchIsJunkItem(ep) || !searchLooksLikeEpisode(ep) && ep.type && ep.type!='audio') {
                            continue;
                        }
                        // Only keep playable episodes / segments, not nested folders
                        if (!searchLooksLikeEpisode(ep) && !ep.params && !searchItemUrl(ep)) {
                            continue;
                        }
                        ep.searchEpisode = true;
                        if (show.item.title && !ep.subtitle) {
                            ep.subtitle = show.item.title;
                        }
                        searchAttachPlayActions(ep, base);
                        if (!ep.svg && !ep.icon && !ep.image && show.item.image) {
                            ep.image = show.item.image;
                        }
                        if (typeof SECTION_PODCASTS!=='undefined') {
                            ep.section = SECTION_PODCASTS;
                        }
                        episodes.push(ep);
                    }
                    if (episodes.length>0) {
                        self.results.push({command:{cat:SEARCH_EPISODES_CAT}, params:[], resp:{items:episodes}, source:'episodes'});
                        self.scheduleSearchEmit();
                    }
                }).catch(function() { });
            });
            return Promise.all(tasks);
        },
        doSearch() {
            if (!this.searching) {
                return;
            }
            let self = this;
            let reqId = seachReqId;
            let commands = this.commands.slice();
            this.commands = [];
            let libCmds = [];
            let onlineCmds = [];
            for (let i=0, len=commands.length; i<len; ++i) {
                if (commands[i].online) {
                    onlineCmds.push(commands[i]);
                } else {
                    libCmds.push(commands[i]);
                }
            }
            let player = this.$store.state.player ? this.$store.state.player.id : "";

            let libDone = Promise.all(libCmds.map(function(cmd) { return self.runSearchCommand(cmd, reqId); })).then(function() {
                if (self.stillCurrentSearch(reqId)) {
                    self.emitSearchResults(false);
                }
            });
            let onlineDone = Promise.all(onlineCmds.map(function(cmd) { return self.runSearchCommand(cmd, reqId); }));

            Promise.all([libDone, onlineDone]).then(function() {
                if (!self.stillCurrentSearch(reqId)) {
                    return;
                }
                self.emitSearchResults(false);
                return self.fetchSearchEpisodes(player, reqId);
            }).then(function() {
                if (!self.stillCurrentSearch(reqId)) {
                    return;
                }
                if (0==self.results.length) {
                    bus.$emit('showMessage', i18n('No results found'));
                } else {
                    self.emitSearchResults(true);
                }
                self.finishSearch();
            }).catch(function() {
                if (self.stillCurrentSearch(reqId)) {
                    if (self.results.length>0) {
                        self.emitSearchResults(true);
                    }
                    self.finishSearch();
                }
            });
        },
        syncSearchEmpty() {
            bus.$emit('search-empty-sync', {term: this.term || '', history: this.history || []});
            bus.$emit('search-term', this.term || '');
            bus.$emit('search-history-updated', this.history || []);
        },
        i18n(str) {
            return i18n(str);
        },
        showHistory() {
            let items = [];
            for (let i=0, len=this.history.length; i<len; ++i) {
                items.push({id:i, title:this.history[i], canremove:1});
            }
            let numItems = items.length;
            choose("Select previous search term", items).then(resp => {
                if (undefined!=resp) {
                    if (numItems!=resp.items.length) {
                        let history = [];
                        for (let i=0, len=resp.items.length; i<len; ++i) {
                            history.push(resp.items[i].title);
                        }
                        this.history = history;
                        setLocalStorageVal('searchHistory', JSON.stringify(this.history));
                        this.syncSearchEmpty();
                    }
                    if (undefined!=resp.item) {
                        this.setTerm(resp.item.title);
                        this.searchNow();
                    }
                }
            });
        }
    },
    beforeDestroy() {
        this.cancel();
        if (this._onSearchFor) { bus.$off('search-for', this._onSearchFor); }
        if (this._onSearchInitial) { bus.$off('search-initial', this._onSearchInitial); }
        if (this._onSearchFocus) { bus.$off('search-focus', this._onSearchFocus); }
        if (this._onSearchDismiss) { bus.$off('lib-search-dismiss', this._onSearchDismiss); }
        if (this._onSearchHistoryCleared) { bus.$off('search-history-cleared', this._onSearchHistoryCleared); }
    }
})

