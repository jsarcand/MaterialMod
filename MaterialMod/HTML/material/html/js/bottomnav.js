/**
 * LMS-Material
 *
 * Copyright (c) 2018-2026 Craig Drummond <craig.p.drummond@gmail.com>
 * MIT license.
 */
'use strict';

/* One timing for every shortcut-strip / miniplayer / fade move (scroll hide,
   dock snap). Linear; shared by bottomnav.js and nowplaying-page.js. */
var MSK_CHROME_MS = 260;
var MSK_CHROME_EASE = 'transform 0.26s linear';
/* Strip only: visibility rides the same clock. visible<->hidden interpolates as
   "visible" until the end, so it shows at once and hides only once off-screen.
   On iOS the area below the layout viewport (under the home indicator / Safari
   bar) is still painted, so translating alone left the icons visible there. */
var MSK_STRIP_EASE = MSK_CHROME_EASE + ', visibility 0.26s linear';

/* A home-screen web app is resumed, not reloaded, so it can keep running the
   old CSS/JS for hours after a deploy. On resume, compare the server revision
   and reload when it changed. */
(function() {
    if (typeof document==='undefined' || typeof fetch!=='function') {
        return;
    }
    let hiddenAt = 0;
    let checking = false;
    let check = function() {
        if (checking || typeof LMS_MATERIAL_REVISION==='undefined') {
            return;
        }
        checking = true;
        let url = location.href.split('#')[0];
        url += (url.indexOf('?')<0 ? '?' : '&') + '_rc=' + Date.now();
        fetch(url, {cache:'no-store', credentials:'same-origin'}).then(function(r) {
            return r.ok ? r.text() : '';
        }).then(function(t) {
            let m = /LMS_MATERIAL_REVISION="([^"]+)"/.exec(t || '');
            let a = document.activeElement;
            let typing = a && (a.tagName==='INPUT' || a.tagName==='TEXTAREA' || a.isContentEditable);
            if (m && m[1] && m[1]!==LMS_MATERIAL_REVISION && !typing) {
                location.reload();
            }
        }).catch(function() {}).then(function() { checking = false; });
    };
    document.addEventListener('visibilitychange', function() {
        if (document.hidden) {
            hiddenAt = Date.now();
        } else if (hiddenAt && (Date.now() - hiddenAt) > 20000) {
            check();
        }
    });
    window.addEventListener('pageshow', function(ev) {
        if (ev && ev.persisted) {
            check();
        }
    });
})();

Vue.component('lms-bottomnav', {
    template: `
<v-footer class="lms-footer" v-bind:class="{'trans-footer':useTransparentFooter, 'nav-text':nowPlayingFull&&!coloredToolbars, 'nav-shortcut-footer':useShortcutNav}" id="nav-bar">
 <!-- One/dual-line miniplayer modes: fixed browse/queue + search, then scrollable shortcuts -->
 <div v-if="useShortcutNav" class="nav-shortcut-bar" v-bind:class="{'nav-shortcuts-overflow':shortcutOverflow, 'nav-shortcuts-drop':shortcutDropHover}" @dragover.prevent="onShortcutDragOver" @dragenter.prevent="onShortcutDragEnter" @dragleave="onShortcutDragLeave" @drop.prevent="onShortcutDrop">
  <div class="nav-shortcut-fixed">
   <v-btn flat icon class="nav-page-toggle" v-bind:class="{'nav-shortcut-active':pageToggleActive}" @click="toggleBrowseQueue" :title="pageToggleTitle">
    <v-icon v-if="pageToggleActive" class="nav-shortcut-icon">{{pageToggleActiveIcon}}</v-icon>
    <img v-else class="nav-svg-img nav-shortcut-icon" :src="pageToggleInactiveSvg | svgIcon(darkUi|(coloredToolbars&&!useTransparentFooter))" oncontextmenu="return false;"></img>
   </v-btn>
   <label for="browse-search-input" class="v-btn v-btn--flat v-btn--icon nav-search-fixed" v-bind:class="{'nav-shortcut-active':searchShortcutActive}" @click.stop="openSearch" :title="searchTitle" v-if="showSearchBtn">
    <img class="nav-svg-img nav-shortcut-icon" :src="searchSvg | svgIcon(darkUi|(coloredToolbars&&!useTransparentFooter))" oncontextmenu="return false;"></img>
   </label>
  </div>
  <div class="nav-shortcut-sep" aria-hidden="true"></div>
  <div class="nav-shortcuts-wrap" v-bind:class="{'nav-shortcuts-overflow':shortcutOverflow, 'nav-shortcuts-can-left':shortcutCanLeft, 'nav-shortcuts-can-right':shortcutCanRight}">
   <div class="nav-shortcuts-fade" aria-hidden="true"></div>
   <div class="nav-shortcuts-scroll" ref="shortcutScroll" @scroll.passive="updateShortcutOverflow" @touchstart.passive="shortcutTouchStart" @touchmove.passive="shortcutTouchMove" @touchend.passive="shortcutTouchEnd" @touchcancel.passive="shortcutTouchEnd">
    <v-btn flat icon class="nav-shortcut-btn" v-for="(item, index) in scrollShortcuts" :key="'ns-'+item.id+'-'+index"
     @click="openShortcut(item, $event)" :title="item.title"
     :draggable="canUnpinShortcut(item)"
     @dragstart="shortcutHtmlDragStart(item, $event)"
     @dragend="shortcutHtmlDragEnd(item, $event)"
     @touchstart="shortcutBtnTouchStart(item, $event)"
     @touchmove="shortcutBtnTouchMove(item, $event)"
     @touchend="shortcutBtnTouchEnd(item, $event)"
     @touchcancel="shortcutBtnTouchEnd(item, $event)"
     v-bind:class="{'nav-shortcut-active':isShortcutActive(item), 'nav-shortcut-player-prefs':item.id==PLAYER_PREFS_SHORTCUT, 'nav-shortcut-dragging':shortcutGhost && shortcutGhost.id==item.id}">
     <v-icon v-if="undefined!=item.icon" class="nav-shortcut-icon">{{item.icon}}</v-icon>
     <img v-else-if="item.svg" class="nav-svg-img nav-shortcut-icon" :src="item.svg | svgIcon(darkUi|(coloredToolbars&&!useTransparentFooter))" oncontextmenu="return false;"></img>
    </v-btn>
   </div>
   <div class="nav-shortcuts-fade-right" aria-hidden="true"></div>
  </div>
 </div>
 <!-- Classic three-tab nav -->
 <v-bottom-nav v-else class="lms-bottom-nav" :active="activeBtn">
  <template v-for="(item, index) in items">
   <v-btn flat class="lms-bottom-nav-button" @click="btnPressed(index)" v-bind:class="{'active-nav': activeBtn==index, 'inactive-nav': activeBtn!=index}">
    <span>{{item.text}}</span>
    <div class="pill-bg" v-if="activeBtn==index && item.page=='now-playing' && pillPalette"></div>
    <div class="pill" v-bind:class="{'pill-ct':coloredToolbars}" v-if="activeBtn==index" v-longpress:nomove="icnPressed" :id="'navbtn-'+index"></div>
    <v-icon v-if="activeBtn==index">{{item.active}}</v-icon>
    <img v-else class="nav-svg-img" :src="item.inactive | svgIcon(darkUi|(coloredToolbars&&!useTransparentFooter))" oncontextmenu="return false;"></img>
   </v-btn>
  </template>
 </v-bottom-nav>
</v-footer>
`,
    props: [],
    data() {
        return {
            items: [],
            infoOpen: false,
            pillPalette: false,
            shortcuts: [],
            activeShortcutId: HOME_SHORTCUT,
            shortcutOverflow: false,
            shortcutCanLeft: false,
            shortcutCanRight: false,
            shortcutTouchActive: false,
            shortcutsCollapsed: false,
            shortcutDropHover: false,
            shortcutGhost: null,
            npPlayerPrefsAvailable: false,
            npPlayerPrefsTitle: ''
        }
    },
    created() {
        bus.$on('currentCover', function(url) {
            this.pillPalette = undefined!=url && !url.includes(DEFAULT_COVER) && !url.includes(LMS_BLANK_COVER) && !url.includes(DEFAULT_RADIO_COVER);
        }.bind(this));
        bus.$emit('getCurrentCover');
        bus.$on('langChanged', function() {
            this.initItems();
            if (!this.npPlayerPrefsTitle) {
                this.npPlayerPrefsTitle = i18n('Player options');
            }
        }.bind(this));
        this.initItems();
        this.npPlayerPrefsTitle = i18n('Player options');
        bus.$on('infoDialog', function(val) {
            this.infoOpen = val;
        }.bind(this));
        bus.$on('homeScreenItems', function(view) {
            this.updateShortcuts(view);
        }.bind(this));
        // Show player prefs/presets in shortcut strip when the current player supports it
        bus.$on('npPlayerPrefsAvailable', function(available, title) {
            this.npPlayerPrefsAvailable = !!available;
            if (title) {
                this.npPlayerPrefsTitle = title;
            }
            this.$nextTick(function() {
                this.updateShortcutOverflow();
            }.bind(this));
        }.bind(this));
        // Highlight currently activated space (top-level browse root / home)
        bus.$on('browseShortcutActive', function(id) {
            if (undefined!=id) {
                this.activeShortcutId = id;
            }
        }.bind(this));
        bus.$on('shortcutPinDrag', function(msg) {
            this.onBrowsePinDrag(msg);
        }.bind(this));
        bus.$on('shortcutSizeChanged', function() {
            this.$nextTick(function() {
                this.updateShortcutOverflow();
            }.bind(this));
        }.bind(this));
        bus.$on('browse-shortcut', function(id) {
            if (undefined!=id) {
                this.activeShortcutId = id;
            }
        }.bind(this));
        // Auto-collapse shortcuts while browsing / queue scrolling (mobile pref)
        bus.$on('mobileContentScroll', function(scrollTop) {
            this.onContentScroll(scrollTop);
        }.bind(this));
        if (!IS_MOBILE) {
            bindKey('f1');
            bindKey('f2');
            bindKey('f3');
            bus.$on('keyboard', function(key, modifier) {
                if (!this.$store.state.keyboardControl || undefined!=modifier || this.$store.state.openDialogs.length>0 || this.$store.state.visibleMenus.size>0) {
                    return;
                }
                if (2==key.length && 'f'==key[0]) {
                    let idx = parseInt(key[1])-1;
                    if (idx>=0 && idx<this.items.length) {
                        if (this.$store.state.page!=this.items[idx].page) {
                            this.tabPressed(this.items[idx].page, false);
                            return;
                        }
                    }
                }
            }.bind(this));
        }
        this._shortcutResize = function() {
            this.updateShortcutOverflow();
        }.bind(this);
        window.addEventListener('resize', this._shortcutResize, PASSIVE_SUPPORTED ? { passive: true } : false);
    },
    mounted() {
        // Component is v-if="!desktopLayout" — created only when switching to mobile.
        // homeScreenItems was already emitted while on desktop; re-request the strip.
        this.$nextTick(function() {
            bus.$emit('getHomeScreenItems');
            bus.$emit('requestNpPlayerPrefsAvailable');
            this.updateShortcutOverflow();
            this.observeShortcutScroll();
            this.bindShortcutPinch();
        }.bind(this));
    },
    beforeDestroy() {
        if (this._scGhostEl && this._scGhostEl.parentNode) {
            this._scGhostEl.parentNode.removeChild(this._scGhostEl);
            this._scGhostEl = undefined;
        }
        if (this._shortcutResize) {
            window.removeEventListener('resize', this._shortcutResize);
        }
        if (this._shortcutOverflowTimer) {
            clearTimeout(this._shortcutOverflowTimer);
        }
        if (this._shortcutResizeObserver) {
            this._shortcutResizeObserver.disconnect();
            this._shortcutResizeObserver = undefined;
        }
        if (this._shortcutTouchTimer) {
            clearTimeout(this._shortcutTouchTimer);
        }
        if (this._shortcutExpandTimer) {
            clearTimeout(this._shortcutExpandTimer);
        }
        this.setShortcutsCollapsed(false);
        bus.$emit('shortcutScrollTouch', false);
    },
    methods: {
        initItems() {
            this.items = [
                          { text: i18n('Browse'),  page: 'browse',      active:'library_music', inactive:'library-music-outline'},
                          { text: i18n('Playing'), page: 'now-playing', active:'music_note',    inactive:'music-note-outline' },
                          { text: i18n('Queue'),   page: 'queue',       active:'queue_music',   inactive:'queue_music_outline' },
                         ];
        },
        updateShortcuts(view) {
            this.shortcuts = [];
            if (undefined!=view && undefined!=view.top) {
                for (let i=0, items=view.top, len=items.length; i<len; ++i) {
                    let item = items[i];
                    if ((undefined==item.menu || item.menu.length<1 || item.menu[0]!=PLAY_ACTION) && item.stdItem!=STD_ITEM_RANDOM_MIX && !view.hidden.has(item.id) && item.id!=START_RANDOM_MIX_ID && (item.id!=TOP_RADIO_ID || !lmsOptions.combineAppsAndRadio)) {
                        this.shortcuts.push({id:item.id, icon:item.icon, svg:item.svg, title:item.title, isPinned:!!item.isPinned});
                    }
                }
                // Home first in the scrollable strip (search is fixed separately)
                if (this.shortcuts.length>0) {
                    this.shortcuts.unshift({id:HOME_SHORTCUT, icon:'home', title:i18n('Home')});
                } else {
                    this.shortcuts.push({id:HOME_SHORTCUT, icon:'home', title:i18n('Home')});
                }
            }
            this.$nextTick(function() {
                this.updateShortcutOverflow();
                this.observeShortcutScroll();
            }.bind(this));
        },
        observeShortcutScroll() {
            if (undefined==window.ResizeObserver) {
                return;
            }
            let el = this.$refs.shortcutScroll;
            if (!el) {
                return;
            }
            if (this._shortcutResizeObserver) {
                this._shortcutResizeObserver.disconnect();
            }
            this._shortcutResizeObserver = new ResizeObserver(function() {
                this.updateShortcutOverflow();
            }.bind(this));
            this._shortcutResizeObserver.observe(el);
        },
        setShortcutScrollTouch(active) {
            this.shortcutTouchActive = active;
            bus.$emit('shortcutScrollTouch', active);
        },
        canUnpinShortcut(item) {
            return !!(item && item.isPinned && item.id!=HOME_SHORTCUT && item.id!=PLAYER_PREFS_SHORTCUT);
        },
        shortcutBarRect() {
            let el = this.$el && this.$el.querySelector ? this.$el.querySelector('.nav-shortcut-bar') : null;
            return el ? el.getBoundingClientRect() : null;
        },
        pointInShortcutBar(x, y) {
            let r = this.shortcutBarRect();
            if (!r) { return false; }
            return x>=r.left && x<=r.right && y>=r.top && y<=r.bottom;
        },
        setShortcutGhost(item, x, y) {
            if (!item) {
                this.shortcutGhost = null;
                if (this._scGhostEl) {
                    this._scGhostEl.style.display = 'none';
                }
                return;
            }
            this.shortcutGhost = { id: item.id, icon: item.icon, svg: item.svg };
            let el = this._scGhostEl;
            if (!el) {
                el = document.createElement('div');
                el.className = 'nav-shortcut-ghost';
                document.body.appendChild(el);
                this._scGhostEl = el;
            }
            el.innerHTML = '';
            if (item.icon) {
                let ic = document.createElement('i');
                ic.className = 'v-icon material-icons nav-shortcut-icon';
                ic.textContent = item.icon;
                el.appendChild(ic);
            }
            el.style.display = 'flex';
            el.style.left = x + 'px';
            el.style.top = y + 'px';
        },
        unpinShortcut(item) {
            if (!this.canUnpinShortcut(item)) {
                return;
            }
            bus.$emit('unpinShortcutId', item.id);
        },
        onShortcutDragEnter() {
            if (undefined!=window.mskBrowseDrag || window.mskShortcutDrag) {
                this.shortcutDropHover = true;
            }
        },
        onShortcutDragOver() {
            if (undefined!=window.mskBrowseDrag || window.mskShortcutDrag) {
                this.shortcutDropHover = true;
            }
        },
        onShortcutDragLeave() {
            this.shortcutDropHover = false;
        },
        onShortcutDrop() {
            this.shortcutDropHover = false;
            if (window.mskShortcutDrag) {
                this._scDroppedOnBar = true;
                return;
            }
            let idx = window.mskBrowseDrag;
            if (undefined==idx) {
                return;
            }
            bus.$emit('pinBrowseDragItem', idx);
        },
        shortcutHtmlDragStart(item, ev) {
            if (!this.canUnpinShortcut(item)) {
                try { ev.preventDefault(); } catch (e) {}
                return;
            }
            this._scDroppedOnBar = false;
            window.mskShortcutDrag = item.id;
            this._scHtmlDragItem = item;
            try {
                ev.dataTransfer.effectAllowed = 'move';
                ev.dataTransfer.setData('text/plain', item.title || '');
            } catch (e2) {}
        },
        shortcutHtmlDragEnd(item) {
            let stay = !!this._scDroppedOnBar;
            this._scDroppedOnBar = false;
            window.mskShortcutDrag = undefined;
            this._scHtmlDragItem = undefined;
            this.shortcutDropHover = false;
            if (!stay) {
                this.unpinShortcut(item);
            }
        },
        shortcutBtnTouchStart(item, ev) {
            if (!ev || !ev.touches || !ev.touches[0]) {
                return;
            }
            if (!this.canUnpinShortcut(item)) {
                this._scDrag = undefined;
                return;
            }
            let t = ev.touches[0];
            this._scDrag = { item: item, x: t.clientX, y: t.clientY, started: false };
        },
        shortcutBtnTouchMove(item, ev) {
            let d = this._scDrag;
            if (!d || !ev.touches || !ev.touches[0]) {
                return;
            }
            let t = ev.touches[0];
            let dx = t.clientX - d.x;
            let dy = t.clientY - d.y;
            if (!d.started) {
                if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.15) {
                    this._scDrag = undefined;
                    return;
                }
                if (Math.abs(dy) > 16 || Math.abs(dx) > 22) {
                    d.started = true;
                    this._scDragSkipClick = true;
                    this.setShortcutScrollTouch(true);
                    try { ev.preventDefault(); } catch (e) {}
                    this.setShortcutGhost(d.item, t.clientX, t.clientY);
                }
                return;
            }
            try { ev.preventDefault(); } catch (e2) {}
            this.setShortcutGhost(d.item, t.clientX, t.clientY);
            this.shortcutDropHover = this.pointInShortcutBar(t.clientX, t.clientY);
        },
        shortcutBtnTouchEnd(item, ev) {
            let d = this._scDrag;
            this._scDrag = undefined;
            if (!d || !d.started) {
                this.setShortcutGhost(null);
                this.shortcutDropHover = false;
                return;
            }
            let t = (ev && ev.changedTouches && ev.changedTouches[0]) ? ev.changedTouches[0] : null;
            let x = t ? t.clientX : 0;
            let y = t ? t.clientY : 0;
            let onBar = this.pointInShortcutBar(x, y);
            this.setShortcutGhost(null);
            this.shortcutDropHover = false;
            this._scDragSkipClick = true;
            setTimeout(function() { this._scDragSkipClick = false; }.bind(this), 400);
            if (!onBar) {
                this.unpinShortcut(d.item);
            }
        },
        onBrowsePinDrag(msg) {
            if (!msg || !msg.phase) {
                return;
            }
            if (msg.phase==='start' || msg.phase==='move') {
                this.setShortcutGhost({ id: 'pin-drag', icon: msg.icon, svg: msg.svg }, msg.x, msg.y);
                this.shortcutDropHover = this.pointInShortcutBar(msg.x, msg.y);
                return;
            }
            if (msg.phase==='end') {
                let onBar = this.pointInShortcutBar(msg.x, msg.y);
                this.setShortcutGhost(null);
                this.shortcutDropHover = false;
                if (onBar && undefined!=msg.index) {
                    bus.$emit('pinBrowseDragItem', msg.index);
                }
            }
        },
        bindShortcutPinch() {
            let el = this.$el && this.$el.querySelector ? this.$el.querySelector('.nav-shortcut-bar') : null;
            if (!el || el._scPinchBound) {
                return;
            }
            el._scPinchBound = true;
            let self = this;
            let opts = { passive: false };
            el.addEventListener('gesturestart', function(ev) {
                try { ev.preventDefault(); } catch (e) {}
                self._scPinchBase = clampShortcutSize(self.$store.state.shortcutSize);
                self._scPinchLive = self._scPinchBase;
            }, opts);
            el.addEventListener('gesturechange', function(ev) {
                try { ev.preventDefault(); } catch (e) {}
                let scale = ev.scale || 1;
                let delta = Math.round((scale - 1) / 0.14);
                let next = clampShortcutSize((self._scPinchBase || 3) + delta);
                if (next !== self._scPinchLive) {
                    self._scPinchLive = next;
                    applyShortcutSize(next);
                }
            }, opts);
            el.addEventListener('gestureend', function(ev) {
                try { ev.preventDefault(); } catch (e) {}
                let n = clampShortcutSize(self._scPinchLive || self._scPinchBase || self.$store.state.shortcutSize);
                self.$store.commit('setUiSettings', { shortcutSize: n });
            }, opts);
        },
        shortcutTouchStart() {
            this.setShortcutScrollTouch(true);
        },
        shortcutTouchMove() {
            this.setShortcutScrollTouch(true);
        },
        shortcutTouchEnd() {
            if (this._shortcutTouchTimer) {
                clearTimeout(this._shortcutTouchTimer);
            }
            this._shortcutTouchTimer = setTimeout(function() {
                this._shortcutTouchTimer = undefined;
                this.setShortcutScrollTouch(false);
            }.bind(this), 120);
        },
        updateShortcutOverflow() {
            if (this._shortcutOverflowTimer) {
                clearTimeout(this._shortcutOverflowTimer);
            }
            this._shortcutOverflowTimer = setTimeout(function() {
                let el = this.$refs.shortcutScroll;
                if (!el) {
                    this.shortcutOverflow = false;
                    this.shortcutCanLeft = false;
                    this.shortcutCanRight = false;
                    return;
                }
                let maxScroll = el.scrollWidth - el.clientWidth;
                this.shortcutOverflow = maxScroll > 2;
                this.shortcutCanLeft = el.scrollLeft > 2;
                this.shortcutCanRight = maxScroll - el.scrollLeft > 2;
            }.bind(this), 30);
        },
        isShortcutActive(item) {
            if (!item) {
                return false;
            }
            // Player prefs is an action, not a browse destination
            if (item.id==PLAYER_PREFS_SHORTCUT) {
                return false;
            }
            // Queue uses the page toggle. Now Playing has no browse highlight.
            if (this.$store.state.page!='browse') {
                return false;
            }
            return item.id==this.activeShortcutId;
        },
        openShortcut(item, ev) {
            if (this._scDragSkipClick) {
                this._scDragSkipClick = false;
                return;
            }
            if (item && item.id==PLAYER_PREFS_SHORTCUT) {
                // Always open/toggle the player options bottom drawer (presets/input/DSP)
                if (ev) {
                    try { ev.stopPropagation(); } catch (e) {}
                    try { ev.preventDefault(); } catch (e2) {}
                }
                bus.$emit('toggleNpPlayerPrefs', ev);
                return;
            }
            if (this.$store.state.visibleMenus.size>0) {
                return;
            }
            this.activeShortcutId = item.id;
            bus.$emit('browse-shortcut', item.id, {title: item.title, isPinned: !!item.isPinned});
        },
        openSearch() {
            window._mskLibSearchArm = true;
            if (typeof focusBrowseSearchInput==='function') {
                focusBrowseSearchInput();
            }
            bus.$emit('browse-shortcut', SEARCH_SHORTCUT);
        },
        toggleBrowseQueue() {
            if (this.$store.state.visibleMenus.size>0) {
                return;
            }
            let page = this.$store.state.page;
            if ('queue'==page) {
                this.$store.commit('setPage', 'browse');
            } else if ('browse'==page) {
                this.$store.commit('setPage', 'queue');
            } else {
                this.$store.commit('setPage', 'browse');
            }
        },
        btnPressed(idx) {
            if (this.$store.state.visibleMenus.size>0) {
                return;
            }
            this.tabPressed(this.items[idx].page, false)
        },
        icnPressed(longPress, el, ev) {
            if (this.$store.state.visibleMenus.size>0) {
                return;
            }
            let idx = parseInt(el.id.split("-")[1]);
            if (idx<0 || idx>this.items.length) {
                return;
            }
            try { ev.preventDefault(); } catch(e) { }
            try { ev.stopPropagation();} catch(e) { }
            this.tabPressed(this.items[idx].page, longPress);
        },
        tabPressed(page, longPress) {
            if (page!=this.$store.state.page) {
                this.$store.commit('setPage', page);
            } else {
                bus.$emit('nav', page, longPress);
            }
        },
        expandShortcutsBar() {
            if (this._shortcutExpandTimer) {
                clearTimeout(this._shortcutExpandTimer);
                this._shortcutExpandTimer = undefined;
            }
            this.setShortcutsCollapsed(false);
            this._lastContentScrollTop = undefined;
        },
        scheduleExpandShortcutsBar() {
            if (this._shortcutExpandTimer) {
                clearTimeout(this._shortcutExpandTimer);
            }
            // Reappear after idle when user stops scrolling down
            this._shortcutExpandTimer = setTimeout(function() {
                this._shortcutExpandTimer = undefined;
                if (this.autoCollapseEnabled) {
                    this.setShortcutsCollapsed(false);
                }
            }.bind(this), 1600);
        },
        setShortcutsCollapsed(collapsed) {
            collapsed = !!collapsed;
            if (this.shortcutsCollapsed === collapsed) {
                // Still ensure DOM class matches (e.g. after dock/undock)
                this.applyShortcutsCollapsedClass(collapsed);
                return;
            }
            this.shortcutsCollapsed = collapsed;
            this._shortcutToggleAt = Date.now();
            this._shortcutScrollAcc = 0;
            this.applyShortcutsCollapsedClass(collapsed);
        },
        /* Single 0.26s linear transform on the strip, the miniplayer and the fade.
           Opacity used to run on a shorter 0.18s clock, and the strip travelled
           100% (full height) while the miniplayer travelled lift-homeRest — a
           second move that jumped, overshot and showed the chrome underneath.
           Do not clear the stamped transition:none here. That none has to stay
           in force until syncShortcutChrome replaces it in the same turn as the
           pixel target. Clearing it first lets the stylesheet transform start
           one slide, then the inline slide starts another. iOS composites both,
           holds past the rest, and the timer below drops the extra delta. */
        armShortcutCollapseMotion() {
            let reduced = false;
            try {
                reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
            } catch (e) {}
            let app = document.querySelector('.lms-app');
            if (app && !reduced) {
                app.classList.add('nav-shortcut-collapse-motion');
            }
            if (this._shortcutMotionTimer) {
                clearTimeout(this._shortcutMotionTimer);
            }
            if (reduced) {
                return;
            }
            this._shortcutMotionGen = (this._shortcutMotionGen || 0) + 1;
            let gen = this._shortcutMotionGen;
            this._shortcutMotionTimer = setTimeout(function() {
                this._shortcutMotionTimer = undefined;
                if (gen !== this._shortcutMotionGen) {
                    return;
                }
                if (app) {
                    app.classList.remove('nav-shortcut-collapse-motion');
                }
                let bar = document.getElementById('np-bar');
                if (bar && bar.classList.contains('np-bar-dock-dragging')) {
                    return;
                }
                // Drop only the inline timing. Keep the pixel translates — iOS
                // does not paint a CSS-var transform until the next scroll.
                let nodes2 = [document.getElementById('nav-bar'), document.getElementById('np-bar'), document.querySelector('.msk-bottom-fade')];
                for (let i=0; i<nodes2.length; ++i) {
                    let el = nodes2[i];
                    if (!el) { continue; }
                    el.style.transition = '';
                    el.style.webkitTransition = '';
                }
            }.bind(this), MSK_CHROME_MS + 80);
        },
        /* Used px. getPropertyValue of calc() / min() is the specified text, and parseFloat is NaN. */
        shortcutCssPx(name) {
            let raw = '';
            try {
                raw = getComputedStyle(document.documentElement).getPropertyValue(name);
            } catch (e) {}
            let n = parseFloat(raw);
            if (!isNaN(n) && /px\s*$/.test(String(raw))) {
                return n;
            }
            let probe = document.createElement('div');
            probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;width:0;height:var(' + name + ')';
            document.documentElement.appendChild(probe);
            let h = probe.offsetHeight || 0;
            if (probe.parentNode) {
                probe.parentNode.removeChild(probe);
            }
            return h;
        },
        usedTranslateY(el) {
            if (!el) { return 0; }
            let tf = '';
            try { tf = getComputedStyle(el).transform; } catch (e) { return 0; }
            if (!tf || tf==='none') { return 0; }
            if (tf.indexOf('matrix3d(')===0) {
                let p = tf.slice(9, -1).split(',');
                let y = parseFloat(p[13]);
                return isNaN(y) ? 0 : y;
            }
            if (tf.indexOf('matrix(')===0) {
                let p = tf.slice(7, -1).split(',');
                let y = parseFloat(p[5]);
                return isNaN(y) ? 0 : y;
            }
            return 0;
        },
        shortcutReducedMotion() {
            try {
                return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
            } catch (e) {
                return false;
            }
        },
        /* Shared travel: lift - homeRest. The strip, the miniplayer and the fade
           must all move this many pixels so they stay flush (no chrome gap). */
        shortcutChromeTravel() {
            let lift = this.shortcutCssPx('--np-bar-dock-lift');
            if (!(lift > 0)) {
                let footer = document.getElementById('nav-bar');
                lift = footer && footer.offsetHeight ? footer.offsetHeight : 0;
            }
            let rest = this.shortcutCssPx('--np-home-rest');
            if (!(rest > 0) || rest >= lift) {
                rest = 0;
            }
            return { lift: lift, rest: rest, travel: Math.max(0, Math.round(lift - rest)) };
        },
        shortcutChromeTargets(collapsed) {
            let m = this.shortcutChromeTravel();
            if (!collapsed) {
                return { footerY: 0, fadeY: 0, barY: -m.lift, travel: 0, lift: m.lift, rest: m.rest };
            }
            // Strip goes its full height (fully off-screen); bar and fade go lift - rest.
            return { footerY: Math.round(m.lift), fadeY: m.travel, barY: -m.rest, travel: m.travel, lift: m.lift, rest: m.rest };
        },
        stampShortcutChromeInline() {
            let footer = document.getElementById('nav-bar');
            let bar = document.getElementById('np-bar');
            let fade = document.querySelector('.msk-bottom-fade');
            let nodes = [
                { el: footer, y: this.usedTranslateY(footer) },
                { el: fade, y: this.usedTranslateY(fade) }
            ];
            if (bar && bar.classList.contains('np-bar-dockable') && !bar.classList.contains('np-bar-dock-dragging')) {
                nodes.push({ el: bar, y: this.usedTranslateY(bar) });
            }
            for (let i=0; i<nodes.length; ++i) {
                let el = nodes[i].el;
                if (!el || el.classList.contains('nav-shortcut-drag')) { continue; }
                el.style.setProperty('transition', 'none', 'important');
                el.style.setProperty('-webkit-transition', 'none', 'important');
                let t = 'translate3d(0,' + nodes[i].y + 'px,0)';
                el.style.setProperty('transform', t, 'important');
                el.style.setProperty('-webkit-transform', t, 'important');
            }
            if (footer) {
                footer.style.opacity = '';
                // Hold the current visibility. The collapsed class sets
                // visibility:hidden, and transition:none would apply that
                // immediately — the icons would vanish, then the bar would slide.
                let vis = 'visible';
                try { vis = getComputedStyle(footer).visibility || vis; } catch (eVis) {}
                footer.style.visibility = vis==='hidden' ? 'hidden' : 'visible';
                void footer.offsetHeight;
            }
        },
        syncShortcutChrome(collapsed, opts) {
            opts = opts || {};
            let ease = opts.ease;
            if (undefined===ease) {
                ease = this.shortcutReducedMotion() ? 'none' : MSK_CHROME_EASE;
            }
            let targets = this.shortcutChromeTargets(!!collapsed);
            let footer = document.getElementById('nav-bar');
            let bar = document.getElementById('np-bar');
            let fade = document.querySelector('.msk-bottom-fade');
            let keepEase = !!opts.keepEase;
            /* Stamp leaves transition:none !important. Remove it and install one
               timing in this same turn as the transform write. A reflow between
               the two would start the stylesheet slide as well. keepEase (every
               scroll, and the deferred paint) must not restart a running slide. */
            let writeEase = function(el, timing) {
                if (!el || el.classList.contains('nav-shortcut-drag') || el.classList.contains('np-bar-dock-dragging')) {
                    return;
                }
                if (keepEase) {
                    let cur = (el.style.getPropertyValue('transition') || '').trim();
                    let pri = el.style.getPropertyPriority('transition');
                    if (cur && cur!=='none' && pri!=='important') {
                        return;
                    }
                }
                el.style.removeProperty('transition');
                el.style.removeProperty('-webkit-transition');
                el.style.setProperty('transition', timing);
                el.style.setProperty('-webkit-transition', timing);
            };
            let writeY = function(el, y) {
                if (!el || el.classList.contains('nav-shortcut-drag') || el.classList.contains('np-bar-dock-dragging')) {
                    return;
                }
                let t = 'translate3d(0,' + y + 'px,0)';
                let cur = el.style.getPropertyValue('transform') || '';
                let m = /translate3d\(\s*[^,]+,\s*(-?[\d.]+)px/i.exec(cur);
                if (m && Math.abs(parseFloat(m[1]) - y) < 0.5) {
                    return;
                }
                el.style.setProperty('transform', t, 'important');
                el.style.setProperty('-webkit-transform', t, 'important');
            };
            if (footer && !footer.classList.contains('nav-shortcut-drag')) {
                let stripEase = 'none'===ease ? 'none' : MSK_STRIP_EASE;
                writeEase(footer, stripEase);
                writeY(footer, targets.footerY);
                footer.style.opacity = '';
                footer.style.visibility = collapsed ? 'hidden' : '';
            }
            writeEase(fade, ease);
            writeY(fade, targets.fadeY);
            if (bar && bar.classList.contains('np-bar-dockable')) {
                writeEase(bar, ease);
                writeY(bar, targets.barY);
            }
            this._shortcutFadeHold = !!collapsed;
        },
        /* Raised rest is 0. Docked or auto-collapsed drops by the shortcut strip, minus the home-indicator lift. */
        shortcutFadeRestY() {
            let app = document.querySelector('.lms-app');
            if (app && app.classList.contains('np-sheet-open')) {
                return 0;
            }
            let bar = document.getElementById('np-bar');
            let parked = !!(app && (app.classList.contains('np-bar-docked') || app.classList.contains('nav-shortcuts-auto-collapsed'))) ||
                !!(bar && bar.classList.contains('np-bar-docked'));
            if (!parked) {
                return 0;
            }
            let lift = this.shortcutCssPx('--np-bar-dock-lift');
            if (!(lift > 0)) {
                let footer = document.getElementById('nav-bar');
                lift = footer && footer.offsetHeight ? footer.offsetHeight : 0;
            }
            let rest = this.shortcutCssPx('--np-home-rest');
            if (!(rest > 0) || rest >= lift) {
                rest = 0;
            }
            return Math.max(0, Math.round(lift - rest));
        },
        applyShortcutFadeRest(fade) {
            fade = fade || document.querySelector('.msk-bottom-fade');
            if (!fade) {
                return;
            }
            let t = 'translate3d(0,' + this.shortcutFadeRestY() + 'px,0)';
            fade.style.transform = t;
            fade.style.webkitTransform = t;
        },
        /* Pixel translate. A CSS var inside transform often waits for the next scroll on iOS. */
        syncShortcutFade(collapsed) {
            this.syncShortcutChrome(collapsed);
        },
        clearShortcutChromeInline() {
            this._shortcutFadeHold = false;
            let footer = document.getElementById('nav-bar');
            let bar = document.getElementById('np-bar');
            let fade = document.querySelector('.msk-bottom-fade');
            let nodes = [footer, bar, fade];
            for (let i=0; i<nodes.length; ++i) {
                let el = nodes[i];
                if (!el) { continue; }
                el.style.transition = '';
                el.style.webkitTransition = '';
            }
            // Hand the strip and miniplayer back to dock/sheet CSS. Keep the fade
            // on used pixels — iOS does not paint a CSS-var transform until scroll.
            if (footer) {
                footer.style.transform = '';
                footer.style.webkitTransform = '';
                footer.style.opacity = '';
                footer.style.visibility = '';
            }
            if (bar && !bar.classList.contains('np-bar-dock-dragging')) {
                bar.style.transform = '';
                bar.style.webkitTransform = '';
            }
            this.applyShortcutFadeRest(fade);
        },
        clearShortcutFadeInline() {
            this.clearShortcutChromeInline();
        },
        applyShortcutsCollapsedClass(collapsed) {
            try {
                let app = document.querySelector('.lms-app');
                if (!app) {
                    return;
                }
                // When already docked, shortcuts are hidden by dock CSS — don't stack states
                if (app.classList.contains('np-bar-docked') || app.classList.contains('np-sheet-open')) {
                    app.classList.remove('nav-shortcuts-auto-collapsed');
                    this.clearShortcutFadeInline();
                    return;
                }
                let want = !!(collapsed && this.autoCollapseEnabled);
                if (app.classList.contains('nav-shortcuts-auto-collapsed')===want) {
                    // Class already matches; still stamp the pixel rest (Vue may have wiped it).
                    // Keep the running transition: this path fires on every scroll event
                    // during momentum, and writing transition:none cancelled the slide
                    // mid-flight (it jumped to the end).
                    this.syncShortcutChrome(want, {keepEase: true});
                    return;
                }
                // Pin the used pixels under transition:none, toggle the class
                // while that none is still in force, reflow, then start one
                // inline slide. Re-assert pixels after Vue patches .lms-app
                // without restarting the clock.
                try { this.stampShortcutChromeInline(); } catch (eStamp) {}
                if (want) {
                    app.classList.add('nav-shortcuts-auto-collapsed');
                } else {
                    app.classList.remove('nav-shortcuts-auto-collapsed');
                }
                try { void (document.getElementById('nav-bar') || app).offsetHeight; } catch (eReflow) {}
                this.armShortcutCollapseMotion();
                this.syncShortcutChrome(want);
                let self = this;
                this._shortcutPaintGen = (this._shortcutPaintGen || 0) + 1;
                let paintGen = this._shortcutPaintGen;
                // Re-stamp after Vue patches .lms-app, but only if no newer toggle
                // happened meanwhile (a stale paint sent the bar back the other way).
                let paint = function() {
                    if (paintGen !== self._shortcutPaintGen || self.shortcutsCollapsed !== want) { return; }
                    self.syncShortcutChrome(want, {keepEase: true});
                };
                if (this.$nextTick) {
                    this.$nextTick(function() {
                        requestAnimationFrame(function() { requestAnimationFrame(paint); });
                    });
                } else {
                    requestAnimationFrame(function() { requestAnimationFrame(paint); });
                }
            } catch (e) {}
        },
        onContentScroll(scrollTop) {
            if (!this.autoCollapseEnabled) {
                if (this.shortcutsCollapsed) {
                    this.expandShortcutsBar();
                }
                return;
            }
            if (this.shortcutTouchActive) {
                return;
            }
            try {
                let app = document.querySelector('.lms-app');
                if (app && app.classList.contains('np-bar-docked')) {
                    this._lastContentScrollTop = scrollTop;
                    return;
                }
            } catch (e) {}
            let top = (undefined==scrollTop || isNaN(scrollTop)) ? 0 : scrollTop;
            let prev = this._lastContentScrollTop;
            this._lastContentScrollTop = top;
            if (undefined===prev) {
                return;
            }
            let dy = top - prev;
            // Near top of list: always show
            if (top < 12) {
                this.expandShortcutsBar();
                return;
            }
            // Accumulate travel in one direction. iOS momentum + rubber-band
            // emits small reverse deltas that used to flip the bar back up
            // mid-slide (read as overshoot + rebound).
            let acc = this._shortcutScrollAcc || 0;
            if ((dy > 0 && acc < 0) || (dy < 0 && acc > 0)) {
                acc = 0;
            }
            acc += dy;
            this._shortcutScrollAcc = acc;
            // Never reverse a slide that is still running.
            let busy = this._shortcutToggleAt && (Date.now() - this._shortcutToggleAt) < (MSK_CHROME_MS + 80);
            if (acc > 10) {
                // Scrolling down → collapse; restart idle re-show timer
                if (!busy || this.shortcutsCollapsed) {
                    this.setShortcutsCollapsed(true);
                }
                this.scheduleExpandShortcutsBar();
            } else if (acc < -32) {
                // Deliberate reverse scroll → show
                if (!busy) {
                    this.expandShortcutsBar();
                    this._lastContentScrollTop = top;
                } else {
                    this.scheduleExpandShortcutsBar();
                }
            } else if (this.shortcutsCollapsed) {
                // Small jitter while collapsed: keep delaying re-show
                this.scheduleExpandShortcutsBar();
            }
        }
    },
    computed: {
        darkUi () {
            return this.$store.state.darkUi
        },
        activeBtn() {
            for (let i=0; i<this.items.length; ++i) {
                if (this.items[i].page==this.$store.state.page) {
                    return i;
                }
            }
            return 0;
        },
        coloredToolbars() {
            return this.$store.state.coloredToolbars
        },
        useTransparentFooter() {
            let npActive = MBAR_NONE==this.$store.state.mobileBar ? this.$store.state.page=='now-playing' : this.$store.state.npSheetOpen;
            return this.$store.state.nowPlayingFull && this.$store.state.nowPlayingBackdrop && npActive && !this.infoOpen
        },
        nowPlayingFull() {
            return this.$store.state.nowPlayingFull
        },
        useShortcutNav() {
            // All miniplayer modes (thin, thick 2-line, replace-nav) keep the shortcut
            // strip so the dock gesture can pull the bar up to reveal it.
            let m = this.$store.state.mobileBar;
            return !this.$store.state.desktopLayout && MBAR_NONE!=m;
        },
        autoCollapseEnabled() {
            return !!(this.$store.state.autoCollapseShortcuts) &&
                this.useShortcutNav &&
                !this.$store.state.desktopLayout &&
                !this.$store.state.npSheetOpen;
        },
        pageToggleTitle() {
            return 'queue'==this.$store.state.page ? i18n('Browse') : i18n('Queue');
        },
        pageToggleActive() {
            return 'queue'==this.$store.state.page;
        },
        searchShortcutActive() {
            return 'browse'==this.$store.state.page && this.activeShortcutId==SEARCH_SHORTCUT;
        },
        pageToggleActiveIcon() {
            return 'library_music';
        },
        pageToggleInactiveSvg() {
            return 'queue_music_outline';
        },
        showSearchBtn() {
            return true;
        },
        searchTitle() {
            return (ACTIONS[SEARCH_LIB_ACTION] && ACTIONS[SEARCH_LIB_ACTION].title) ? ACTIONS[SEARCH_LIB_ACTION].title : i18n('Search');
        },
        searchSvg() {
            return (ACTIONS[SEARCH_LIB_ACTION] && ACTIONS[SEARCH_LIB_ACTION].svg) ? ACTIONS[SEARCH_LIB_ACTION].svg : 'search-library';
        },
        /* Scrollable strip: home + pinned items. Search is fixed.
           Player options stay in the pull-to-refresh menu, not this bar. */
        scrollShortcuts() {
            return this.shortcuts.filter(function(s) {
                return s.id!=SEARCH_SHORTCUT && s.id!=PLAYER_PREFS_SHORTCUT;
            });
        }
    },
    watch: {
        useShortcutNav(val) {
            if (val) {
                this.$nextTick(function() {
                    // Miniplayer mode toggled on: ensure strip is populated
                    if (!this.shortcuts || this.shortcuts.length<1) {
                        bus.$emit('getHomeScreenItems');
                    }
                    this.updateShortcutOverflow();
                    this.observeShortcutScroll();
                }.bind(this));
            } else {
                this.expandShortcutsBar();
            }
        },
        '$store.state.autoCollapseShortcuts'(val) {
            if (!val) {
                this.expandShortcutsBar();
            }
        },
        '$store.state.npSheetOpen'(val) {
            if (val) {
                this.expandShortcutsBar();
            }
        },
        '$store.state.page'() {
            this.expandShortcutsBar();
        }
    }
})
