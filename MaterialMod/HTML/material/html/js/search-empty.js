/**
 * LMS-Material
 *
 * Empty-state for the library search page: recent searches, moods,
 * styles (library genres), and a short Discover row.
 * Shown only while the search query is empty.
 *
 * Copyright (c) 2018-2026 Craig Drummond <craig.p.drummond@gmail.com>
 * MIT license.
 */
'use strict';

const SEARCH_EMPTY_EXCLUDE_GENRES = new Set([
    'pas de genre', 'no genre', 'unknown', 'unknown genre', 'other', 'autres',
    'spotify', 'qobuz', 'tidal', 'deezer', 'youtube', 'youtube music', 'wimp'
]);

const SEARCH_EMPTY_STREAM_CMDS = new Set([
    'spotty', 'spoton', 'qobuz', 'tidal', 'deezer', 'youtube', 'youtubemusic'
]);

const SEARCH_EMPTY_MOODS = [
    {key:'relax', title:'Relax', search:'chill', icon:'spa',
     match:['easy listening','new age','ambient','chill','chillout','downtempo','lounge','relax','meditation','acoustic']},
    {key:'energy', title:'Energy', search:'rock', icon:'flash_on',
     match:['rock','metal','punk','alternative','alternative & punk','indie rock','progressive rock','electronic','dance','edm','techno','house']},
    {key:'focus', title:'Focus', search:'classical', icon:'visibility',
     match:['classical','classique','instrumental','piano','ambient','minimal','soundtrack','score','neo-classical','new age']},
    {key:'evening', title:'Evening', search:'soul', icon:'local_bar',
     match:['dance','disco','house','funk','soul','r&b','rnb','pop','electronic','club']},
    {key:'sundayjazz', title:'Sunday jazz', search:'jazz', icon:'music_note',
     match:['jazz','smooth jazz','vocal jazz','swing','bebop','fusion']},
    {key:'bedtime', title:'Bedtime', search:'ambient', icon:'hotel',
     match:['ambient','new age','drone','sleep','meditation','classical','piano','easy listening']},
    {key:'workout', title:'Workout', search:'workout', icon:'directions_run',
     match:['electronic','dance','rock','hip-hop','hip hop','rap','edm','house','metal','workout','techno','punk','alternative']},
    {key:'romantic', title:'Romantic', search:'soul', icon:'favorite_border',
     match:['soul','r&b','rnb','jazz','vocal','love','ballad','bossa','slow','romance','easy listening']},
    {key:'nostalgia', title:'Nostalgia', search:'oldies', icon:'history',
     match:['oldies','classic rock','soul','motown','disco','chanson','traditional','pop','rock']},
    {key:'classical', title:'Classical music', search:'classical', icon:'music_note',
     match:['classical','classique','opera','opéra','baroque','symphony','orchestral','chamber']},
    {key:'indie', title:'Indie', search:'indie', icon:'album',
     match:['indie','alternative','indie rock','indie pop','folk','singer-songwriter']},
    {key:'hiphop', title:'Hip-Hop', search:'hip-hop', icon:'mic',
     match:['hip-hop','hip hop','rap','trap','r&b','rnb']},
    {key:'electronic', title:'Electronic music', search:'electronic', icon:'equalizer',
     match:['electronic','electronica','electro','techno','house','idm','synth','synthwave','edm']},
    {key:'world', title:'World music', search:'world', icon:'public',
     match:['world','african','latin','reggae','afrobeat','celtic','brasil','brazilian','international','traditional','folk']},
    {key:'folk', title:'Folk', search:'folk', icon:'terrain',
     match:['folk','americana','country','bluegrass','singer-songwriter','acoustic','traditional']}
];

var SEARCH_EMPTY_CACHE = {genres:null, apps:null, discover:null, ts:0};

function searchEmptyNorm(s) {
    s = (s||'').toString().toLowerCase();
    try {
        s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    } catch (e) {}
    s = s.replace(/&/g, ' and ').replace(/[^a-z0-9+]+/g, ' ').replace(/\s+/g, ' ').trim();
    s = s.replace(/\br and b\b/g, 'rnb');
    return s;
}

function searchEmptyLibId(view) {
    if (view && view.$store && view.$store.state && view.$store.state.library) {
        return view.$store.state.library;
    }
    return typeof LMS_DEFAULT_LIBRARY!=='undefined' ? LMS_DEFAULT_LIBRARY : undefined;
}

function searchEmptyGenreItem(g) {
    return {
        id: 'genre_id:'+g.id,
        title: g.title,
        stdItem: typeof STD_ITEM_GENRE!=='undefined' ? STD_ITEM_GENRE : 0,
        type: 'group',
        svg: 'genre',
        params: ['genre_id:'+g.id]
    };
}

function searchEmptyMoodMatches(mood, genres) {
    let keys = mood.match.map(searchEmptyNorm);
    let hits = [];
    for (let i=0, len=genres.length; i<len; ++i) {
        let g = genres[i];
        let n = g.norm;
        for (let k=0; k<keys.length; ++k) {
            let key = keys[k];
            if (!key) { continue; }
            if (n===key || n.indexOf(key)>=0 || key.indexOf(n)>=0) {
                hits.push(g);
                break;
            }
        }
    }
    return hits;
}

Vue.component('lms-search-empty', {
    template: `
<div v-show="visible" class="search-empty" :class="{'search-empty-visible':visible, 'search-empty-mobile':!desktopLayout}">
 <section class="search-empty-section" v-if="history.length>0">
  <header class="search-empty-head">
   <h3 class="search-empty-title">{{i18n('Recent searches')}}</h3>
   <button type="button" class="search-empty-clear" @click.stop="clearHistory">{{i18n('Clear')}}</button>
  </header>
  <div class="search-empty-chips">
   <button type="button" class="search-empty-chip" v-for="(h, idx) in history" :key="'h-'+idx+'-'+h" @click.stop="runHistory(h)">{{h}}</button>
  </div>
 </section>

 <section class="search-empty-section" v-if="moods.length>0">
  <header class="search-empty-head">
   <h3 class="search-empty-title">{{i18n('Moods')}}</h3>
  </header>
  <div class="search-empty-moods">
   <button type="button" class="search-empty-mood" v-for="m in moods" :key="m.key" @click.stop="runMood(m)">
    <v-icon class="search-empty-mood-icon">{{m.icon}}</v-icon>
    <span class="search-empty-mood-label">{{i18n(m.title)}}</span>
    <span class="search-empty-mood-sub" v-if="m.streamOnly && m.streamLabel">{{m.streamLabel}}</span>
    <span class="search-empty-mood-sub" v-else-if="m.genres && m.genres.length===1">{{m.genres[0].title}}</span>
   </button>
  </div>
 </section>

 <section class="search-empty-section" v-if="styles.length>0">
  <header class="search-empty-head">
   <h3 class="search-empty-title">{{i18n('Styles')}}</h3>
  </header>
  <div class="search-empty-chips">
   <button type="button" class="search-empty-chip search-empty-style" v-for="s in styles" :key="'s-'+s.id" @click.stop="openGenre(s)">{{s.title}}</button>
  </div>
 </section>

 <section class="search-empty-section" v-if="discover.length>0">
  <header class="search-empty-head">
   <h3 class="search-empty-title">{{i18n('Discover')}}</h3>
  </header>
  <div class="search-empty-discover">
   <button type="button" class="search-empty-album" v-for="a in discover" :key="a.id || a.title" @click.stop="openAlbum(a)">
    <img class="search-empty-cover" :src="a.image" :alt="a.title" loading="lazy" @error="coverError">
    <span class="search-empty-album-title ellipsis">{{a.title}}</span>
    <span class="search-empty-album-sub ellipsis" v-if="a.subtitle">{{a.subtitle}}</span>
   </button>
  </div>
 </section>
</div>
`,
    props: {
        view: {
            type: Object,
            required: true
        }
    },
    data() {
        return {
            term: '',
            history: [],
            moods: [],
            styles: [],
            discover: [],
            streamApps: [],
            loaded: false
        }
    },
    computed: {
        desktopLayout() {
            return this.view && this.view.$store ? this.view.$store.state.desktopLayout : true;
        },
        darkUi() {
            return this.view && this.view.$store ? this.view.$store.state.darkUi : true;
        },
        visible() {
            let t = (this.term||'').trim();
            return t.length===0 && !(this.view && this.view.browseSearching);
        }
    },
    mounted() {
        this._onSync = function(payload) {
            if (!payload) { return; }
            if (undefined!=payload.term) { this.term = payload.term; }
            if (undefined!=payload.history) { this.history = payload.history.slice(); }
        }.bind(this);
        this._onHistClear = function() {
            this.history = [];
        }.bind(this);
        this._onTerm = function(term) {
            this.term = undefined==term ? '' : ''+term;
        }.bind(this);
        this._onHist = function(history) {
            this.history = Array.isArray(history) ? history.slice() : [];
        }.bind(this);
        bus.$on('search-empty-sync', this._onSync);
        bus.$on('search-history-cleared', this._onHistClear);
        bus.$on('search-term', this._onTerm);
        bus.$on('search-history-updated', this._onHist);
        this.readCurrentSearch();
        this.loadSuggestions();
        this.resetListScroll();
        this.$watch('visible', function(val) {
            if (val) { this.resetListScroll(); }
        });
        this._onResize = function() {
            if (this.visible) { this.layoutEmpty(); }
        }.bind(this);
        window.addEventListener('resize', this._onResize);
        if (window.bus) { bus.$on('windowWidthChanged', this._onResize); bus.$on('splitterChanged', this._onResize); }
    },
    methods: {
        i18n(str, a, b) {
            return i18n(str, a, b);
        },
        resetListScroll() {
            this.$nextTick(function() {
                let list = document.getElementById('browse-list');
                if (list) {
                    list.scrollTop = 0;
                    list.scrollLeft = 0;
                }
                this.layoutEmpty();
            }.bind(this));
        },
        layoutEmpty() {
            if (!this.visible || !this.$el) { return; }
            let el = this.$el;
            let list = document.getElementById('browse-list') || el.parentElement;
            if (!list) { return; }
            let listBox = list.getBoundingClientRect();
            let padL = 20, padR = 20, padT = 12;
            if (this.desktopLayout) {
                let home = document.querySelector('#browse-view .browse-home-pane');
                if (home) {
                    let b = home.getBoundingClientRect();
                    if (b.width>40) {
                        padL = Math.max(20, Math.round(b.right - listBox.left) + 16);
                    }
                }
                let queue = document.getElementById('queue-view');
                if (queue) {
                    let b = queue.getBoundingClientRect();
                    if (b.width>40 && b.left<listBox.right) {
                        padR = Math.max(20, Math.round(listBox.right - b.left) + 16);
                    }
                }
            }
            let header = document.querySelector('.browse-lib-search-host.active') ||
                         document.querySelector('#browse-view .browse-subheader-wrap');
            if (header) {
                let b = header.getBoundingClientRect();
                if (b.height>0) {
                    padT = Math.max(12, Math.round(b.bottom - listBox.top) + 10);
                }
            }
            el.style.paddingLeft = padL+'px';
            el.style.paddingRight = padR+'px';
            el.style.paddingTop = padT+'px';
        },
        readCurrentSearch() {
            try {
                let el = document.getElementById('browse-search-input');
                if (el && undefined!=el.value) {
                    this.term = el.value;
                }
            } catch (e) {}
            try {
                this.history = JSON.parse(getLocalStorageVal('searchHistory', '[]'));
                if (!Array.isArray(this.history)) { this.history = []; }
            } catch (e2) {
                this.history = [];
            }
        },
        libParams() {
            let extra = [];
            let libId = searchEmptyLibId(this.view);
            if (libId) { extra.push('library_id:'+libId); }
            return extra;
        },
        loadSuggestions() {
            let now = Date.now();
            let fresh = SEARCH_EMPTY_CACHE.ts && (now-SEARCH_EMPTY_CACHE.ts)<5*60*1000;
            let tasks = [];
            if (!fresh || !SEARCH_EMPTY_CACHE.genres) {
                tasks.push(this.fetchGenres());
            } else {
                this.applyGenres(SEARCH_EMPTY_CACHE.genres, SEARCH_EMPTY_CACHE.apps || []);
            }
            if (!fresh || !SEARCH_EMPTY_CACHE.apps) {
                tasks.push(this.fetchApps());
            }
            if (!fresh || !SEARCH_EMPTY_CACHE.discover) {
                tasks.push(this.fetchDiscover());
            } else {
                this.discover = SEARCH_EMPTY_CACHE.discover;
            }
            if (tasks.length) {
                Promise.all(tasks).then(function() {
                    this.loaded = true;
                    SEARCH_EMPTY_CACHE.ts = Date.now();
                    this.applyGenres(SEARCH_EMPTY_CACHE.genres || [], SEARCH_EMPTY_CACHE.apps || []);
                    if (SEARCH_EMPTY_CACHE.discover) {
                        this.discover = SEARCH_EMPTY_CACHE.discover;
                    }
                }.bind(this)).catch(function() {
                    this.loaded = true;
                    this.applyGenres(SEARCH_EMPTY_CACHE.genres || [], SEARCH_EMPTY_CACHE.apps || []);
                }.bind(this));
            } else {
                this.loaded = true;
            }
        },
        fetchGenres() {
            let params = this.libParams();
            return lmsList('', ['genres'], params, 0, 999, false).then(({data}) => {
                let loop = (data && data.result && data.result.genres_loop) ? data.result.genres_loop : [];
                let genres = [];
                for (let i=0, len=loop.length; i<len; ++i) {
                    let name = loop[i].genre || loop[i].name || '';
                    if (!name) { continue; }
                    let norm = searchEmptyNorm(name);
                    if (SEARCH_EMPTY_EXCLUDE_GENRES.has(norm)) { continue; }
                    genres.push({id:loop[i].id, title:name, norm:norm, albums:0});
                }
                let counts = genres.map(function(g) {
                    let p = ['genre_id:'+g.id].concat(params);
                    return lmsCommand('', ['albums','0','0'].concat(p)).then(({data}) => {
                        g.albums = (data && data.result && undefined!=data.result.count) ? parseInt(data.result.count, 10) : 0;
                        if (isNaN(g.albums)) { g.albums = 0; }
                    }).catch(function() { g.albums = 0; });
                });
                return Promise.all(counts).then(function() {
                    SEARCH_EMPTY_CACHE.genres = genres;
                    return genres;
                });
            });
        },
        fetchApps() {
            return lmsList('', ['apps'], [], 0, 200, false).then(({data}) => {
                let res = data && data.result ? data.result : {};
                let loop = res.appss_loop || res.apps_loop || res.app_loop || [];
                let apps = [];
                for (let i=0, len=loop.length; i<len; ++i) {
                    let cmd = (loop[i].cmd || loop[i].type || '').toString().toLowerCase();
                    let name = loop[i].name || loop[i].title || cmd;
                    if (SEARCH_EMPTY_STREAM_CMDS.has(cmd)) {
                        apps.push({cmd:cmd, name:name});
                    }
                }
                SEARCH_EMPTY_CACHE.apps = apps;
                this.streamApps = apps;
                return apps;
            }).catch(function() {
                SEARCH_EMPTY_CACHE.apps = [];
                return [];
            }.bind(this));
        },
        albumImage(a) {
            if (!a) { return undefined; }
            if (a.artwork_url && typeof resolveImageUrl==='function') {
                return resolveImageUrl(a.artwork_url, typeof LMS_LIST_IMAGE_SIZE!=='undefined' ? LMS_LIST_IMAGE_SIZE : '_300x300_f');
            }
            let cover = a.artwork_track_id || a.coverid || a.artwork;
            if (cover) {
                return '/music/' + cover + '/cover' + (typeof LMS_LIST_IMAGE_SIZE!=='undefined' ? LMS_LIST_IMAGE_SIZE : '_300x300_f');
            }
            return undefined;
        },
        albumsFromResp(data) {
            let items = [];
            try {
                if (typeof parseBrowseResp==='function') {
                    let resp = parseBrowseResp(data, undefined, {});
                    if (resp && resp.items && resp.items.length) {
                        items = resp.items.filter(function(it){ return it && !it.header; });
                    }
                }
            } catch (e) {}
            if (items.length) { return items.slice(0, 12); }
            let loop = data && data.result && data.result.albums_loop ? data.result.albums_loop : [];
            for (let i=0; i<loop.length && items.length<12; ++i) {
                let a = loop[i];
                let title = a.album || a.title || '';
                if (!title) { continue; }
                let year = a.year && parseInt(a.year,10)>0 ? ' ('+a.year+')' : '';
                items.push({
                    id: 'album_id:'+a.id,
                    title: title + year,
                    subtitle: a.artist || '',
                    image: this.albumImage(a),
                    stdItem: typeof STD_ITEM_ALBUM!=='undefined' ? STD_ITEM_ALBUM : 1,
                    type: 'group',
                    artist_id: a.artist_id,
                    artist_name: a.artist
                });
            }
            return items;
        },
        fetchDiscover() {
            let params = ['sort:random', 'tags:ajlqswyKS24'];
            params = params.concat(this.libParams());
            return lmsCommand('', ['albums','0','12'].concat(params)).then(({data}) => {
                let items = this.albumsFromResp(data);
                SEARCH_EMPTY_CACHE.discover = items;
                this.discover = items;
                return items;
            }).catch(function() {
                SEARCH_EMPTY_CACHE.discover = [];
                this.discover = [];
                return [];
            }.bind(this));
        },
        streamLabel(apps) {
            if (!apps || !apps.length) { return ''; }
            let names = [];
            let seen = {};
            for (let i=0; i<apps.length; ++i) {
                let n = apps[i].cmd==='spotty' || apps[i].cmd==='spoton' ? 'Spotify'
                      : apps[i].cmd==='youtubemusic' ? 'YouTube Music'
                      : (apps[i].name || apps[i].cmd);
                if (!seen[n]) { seen[n]=1; names.push(n); }
            }
            return names.slice(0, 2).join(' · ');
        },
        applyGenres(genres, apps) {
            this.streamApps = apps || [];
            let usable = (genres||[]).slice();
            usable.sort(function(a,b) { return (b.albums||0)-(a.albums||0) || a.title.localeCompare(b.title); });
            this.styles = usable.filter(function(g) { return (g.albums||0)>0; }).slice(0, 16);

            let hasStream = this.streamApps.length>0;
            let moods = [];
            for (let i=0; i<SEARCH_EMPTY_MOODS.length; ++i) {
                let def = SEARCH_EMPTY_MOODS[i];
                let hits = searchEmptyMoodMatches(def, usable).filter(function(g) { return (g.albums||0)>0; });
                if (hits.length>0) {
                    moods.push({key:def.key, title:def.title, icon:def.icon, search:def.search, genres:hits, streamOnly:false});
                } else if (hasStream) {
                    moods.push({key:def.key, title:def.title, icon:def.icon, search:def.search, genres:[], streamOnly:true, streamLabel:this.streamLabel(this.streamApps)});
                }
            }
            this.moods = moods;
        },
        clearHistory() {
            this.history = [];
            setLocalStorageVal('searchHistory', JSON.stringify([]));
            bus.$emit('search-history-updated', []);
            bus.$emit('search-history-cleared');
        },
        runHistory(term) {
            if (!term) { return; }
            bus.$emit('search-for', term);
        },
        openGenre(g) {
            if (!this.view || !g) { return; }
            let item = searchEmptyGenreItem(g);
            if (typeof browseAddCategories==='function') {
                browseAddCategories(this.view, item, true);
                if (typeof browseCheckExpand==='function') {
                    browseCheckExpand(this.view);
                }
            } else if (typeof this.view.click==='function') {
                this.view.click(item, 0);
            }
        },
        runMood(mood) {
            if (!mood) { return; }
            if (mood.streamOnly || !mood.genres || mood.genres.length===0) {
                bus.$emit('search-for', mood.search);
                return;
            }
            if (mood.genres.length===1) {
                this.openGenre(mood.genres[0]);
                return;
            }
            if (!this.view || typeof this.view.fetchItems!=='function') {
                this.openGenre(mood.genres[0]);
                return;
            }
            let ids = mood.genres.map(function(g) { return g.id; }).join(',');
            let params = ['genre_id:'+ids];
            if (typeof ALBUM_TAGS_ALL_ARTISTS!=='undefined') {
                params.push(ALBUM_TAGS_ALL_ARTISTS);
            } else if (typeof ALBUM_TAGS!=='undefined') {
                params.push(ALBUM_TAGS);
            }
            params = params.concat(this.libParams());
            let item = {
                id: 'search_mood_'+mood.key,
                title: i18n(mood.title),
                type: 'group',
                svg: 'genre',
                cancache: false
            };
            this.view.fetchItems({command:['albums'], params:params}, item);
        },
        openAlbum(album) {
            if (!album || !this.view || typeof this.view.click!=='function') { return; }
            this.view.click(album, 0);
        },
        coverError(ev) {
            if (ev && ev.target) {
                ev.target.style.visibility = 'hidden';
            }
        }
    },
    beforeDestroy() {
        if (this._onSync) { bus.$off('search-empty-sync', this._onSync); }
        if (this._onHistClear) { bus.$off('search-history-cleared', this._onHistClear); }
        if (this._onTerm) { bus.$off('search-term', this._onTerm); }
        if (this._onHist) { bus.$off('search-history-updated', this._onHist); }
        if (this._onResize) {
            window.removeEventListener('resize', this._onResize);
            if (window.bus) { bus.$off('windowWidthChanged', this._onResize); bus.$off('splitterChanged', this._onResize); }
        }
    }
})
