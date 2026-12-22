/**
 * LMS-Material — Bluetooth registry.
 * Lists devices. Headphones and speakers become their own player.
 * Inputs, remotes, and subs are linked to a player. Drift is stored for those links.
 * It does not connect to a subwoofer or write its settings.
 */
'use strict';

Vue.component('lms-bluetooth', {
    template: `
<v-dialog v-model="show" v-if="show" persistent no-click-animation scrollable fullscreen>
 <v-card class="presets-editor-card bluetooth-dialog">
  <v-card-title class="settings-title">
   <v-toolbar app-data class="dialog-toolbar presets-editor-inset" @mousedown="mouseDown">
    <lms-windowcontrols v-if="queryParams.nativeTitlebar && queryParams.tbarBtnsPos=='l'"></lms-windowcontrols>
    <div class="drag-area-left"></div>
    <v-btn flat icon @click="back" :title="i18n('Go back')"><v-icon>{{BACK_ICON}}</v-icon></v-btn>
    <v-toolbar-title>{{title}}</v-toolbar-title>
    <v-spacer class="drag-area"></v-spacer>
    <v-btn v-if="mode=='list'" flat icon @click.stop="search" :disabled="scanning" :title="i18n('Search again')" :class="{'bluetooth-scan-spin':scanning}"><v-icon>refresh</v-icon></v-btn>
    <!-- Manual add-by-name is hidden: it minted a slug id, not a real address. Keep startAdd / mode=='add' / saveAdd below so they can be removed cleanly later. addFound (tap a nearby device) stays. -->
    <v-btn v-if="false && mode=='list'" flat icon @click.stop="startAdd" :title="i18n('Add')"><v-icon>add</v-icon></v-btn>
    <div class="drag-area-right"></div>
    <lms-windowcontrols v-if="queryParams.nativeTitlebar && queryParams.tbarBtnsPos=='r'"></lms-windowcontrols>
   </v-toolbar>
  </v-card-title>
  <v-card-text class="presets-editor-body">
   <div v-if="unavailable" class="presets-editor-hint subtext">{{i18n('The Bluetooth plugin is not installed on this server.')}}</div>
   <div v-else-if="mode=='list'" class="msk-inset-page">
    <section class="msk-inset-section">
     <div class="msk-inset-header">{{i18n('My devices')}}</div>
     <v-list two-line class="msk-inset-group scenes-section-list">
      <v-list-tile v-for="card in cards" :key="card.id" @click="openCard(card)">
       <v-list-tile-avatar class="msk-inset-icon" v-bind:class="'msk-inset-icon--'+(card.role||'output')">
        <v-icon v-if="card.role=='input'">tv</v-icon>
        <v-icon v-else-if="card.role=='remote'">settings_remote</v-icon>
        <v-icon v-else-if="card.kind=='headphone'">headset</v-icon>
        <v-icon v-else>speaker</v-icon>
       </v-list-tile-avatar>
       <v-list-tile-content>
        <v-list-tile-title class="ellipsis">{{card.name}}</v-list-tile-title>
        <v-list-tile-sub-title class="ellipsis subtext">{{line(card)}}</v-list-tile-sub-title>
       </v-list-tile-content>
       <v-list-tile-action><v-icon class="msk-inset-chevron">chevron_right</v-icon></v-list-tile-action>
      </v-list-tile>
      <v-list-tile v-if="!cards.length" class="msk-inset-empty">
       <v-list-tile-title class="subtext">{{i18n('No devices yet.')}}</v-list-tile-title>
      </v-list-tile>
     </v-list>
     <div class="msk-inset-footer">{{i18n('Headphones and speakers become their own player. The player is here only while the device is on.')}}</div>
    </section>
    <section class="msk-inset-section">
     <div class="msk-inset-header bluetooth-nearby-header">
      <span>{{i18n('Nearby')}}</span>
      <span v-if="scanning" class="bluetooth-scanning-label">
       <v-progress-circular indeterminate size="14" width="2" class="bluetooth-scanning-spinner"></v-progress-circular>
       {{i18n('Searching…')}}
      </span>
     </div>
     <v-list two-line class="msk-inset-group scenes-section-list">
      <v-list-tile v-for="item in found" :key="'near-'+item.id" @click="addFound(item)">
       <v-list-tile-avatar class="msk-inset-icon" v-bind:class="'msk-inset-icon--'+(item.role||'output')">
        <v-icon>add</v-icon>
       </v-list-tile-avatar>
       <v-list-tile-content>
        <v-list-tile-title class="ellipsis">{{item.name}}</v-list-tile-title>
        <v-list-tile-sub-title class="ellipsis subtext">{{roleLabel(item.role)}}</v-list-tile-sub-title>
       </v-list-tile-content>
       <v-list-tile-action><v-icon class="msk-inset-chevron">chevron_right</v-icon></v-list-tile-action>
      </v-list-tile>
      <v-list-tile v-if="!found.length && !scanning" class="msk-inset-empty">
       <v-list-tile-title class="subtext">{{i18n('Nothing nearby.')}}</v-list-tile-title>
      </v-list-tile>
     </v-list>
    </section>
   </div>
   <div v-else-if="mode=='device' && current && current.role=='output'" class="msk-inset-page">
    <section class="msk-inset-section">
     <div class="msk-inset-header">{{outputLabel(current)}}</div>
     <div class="msk-inset-footer">{{outputHint(current)}}</div>
     <v-list two-line class="msk-inset-group scenes-section-list">
      <v-list-tile v-if="current.endpoint && current.kind=='speaker'" @click="toggleWake">
       <v-list-tile-avatar><v-icon>{{current.wake=='always' ? 'radio_button_checked' : 'radio_button_unchecked'}}</v-icon></v-list-tile-avatar>
       <v-list-tile-content>
        <v-list-tile-title>{{i18n('Wakes with the player')}}</v-list-tile-title>
        <v-list-tile-sub-title class="subtext">{{i18n('The player stays available. Turning it on opens the speaker.')}}</v-list-tile-sub-title>
       </v-list-tile-content>
      </v-list-tile>
      <v-list-tile v-if="current.endpoint" @click="closeEndpoint">
       <v-list-tile-avatar><v-icon>link_off</v-icon></v-list-tile-avatar>
       <v-list-tile-title>{{i18n('Unlink')}}</v-list-tile-title>
      </v-list-tile>
      <v-list-tile v-else @click="openEndpoint">
       <v-list-tile-avatar><v-icon>headset</v-icon></v-list-tile-avatar>
       <v-list-tile-title>{{i18n('Create the player')}}</v-list-tile-title>
      </v-list-tile>
      <v-list-tile @click="removeCard">
       <v-list-tile-avatar class="msk-inset-icon msk-inset-icon--danger"><v-icon>delete</v-icon></v-list-tile-avatar>
       <v-list-tile-title>{{i18n('Remove device')}}</v-list-tile-title>
      </v-list-tile>
     </v-list>
    </section>
   </div>
   <div v-else-if="mode=='device' && current" class="msk-inset-page">
    <section class="msk-inset-section">
    <div class="msk-inset-header">{{roleLabel(current.role)}}</div>
    <v-list two-line class="msk-inset-group scenes-section-list">
     <v-list-tile v-for="row in (current.rows || [])" :key="row.player_id">
      <v-list-tile-content>
       <v-list-tile-title class="ellipsis">{{row.player_name || i18n('Not linked')}}</v-list-tile-title>
       <v-list-tile-sub-title class="ellipsis subtext">{{driftLine(row)}}</v-list-tile-sub-title>
      </v-list-tile-content>
      <v-list-tile-action>
       <v-btn flat small @click.stop="unlink(row)">{{i18n('Unlink')}}</v-btn>
      </v-list-tile-action>
     </v-list-tile>
     <v-list-tile v-if="!(current.rows || []).length" class="msk-inset-empty">
      <v-list-tile-title class="subtext">{{i18n('Not linked')}}</v-list-tile-title>
     </v-list-tile>
     <v-list-tile @click="mode='players'">
      <v-list-tile-avatar><v-icon>link</v-icon></v-list-tile-avatar>
      <v-list-tile-title>{{i18n('Link to a player')}}</v-list-tile-title>
     </v-list-tile>
     <v-list-tile v-if="showDrift" @click="mode='drift'">
      <v-list-tile-avatar><v-icon>schedule</v-icon></v-list-tile-avatar>
      <v-list-tile-content>
       <v-list-tile-title>{{i18n('Offset')}}</v-list-tile-title>
       <v-list-tile-sub-title class="subtext">{{driftLine(driftRow)}}</v-list-tile-sub-title>
      </v-list-tile-content>
     </v-list-tile>
     <v-list-tile @click="removeCard">
      <v-list-tile-avatar class="msk-inset-icon msk-inset-icon--danger"><v-icon>delete</v-icon></v-list-tile-avatar>
      <v-list-tile-title>{{i18n('Remove device')}}</v-list-tile-title>
     </v-list-tile>
    </v-list>
    </section>
   </div>
   <div v-else-if="mode=='players'" class="msk-inset-page">
    <section class="msk-inset-section">
    <div class="msk-inset-header">{{i18n('Choose a player')}}</div>
    <v-list class="msk-inset-group scenes-section-list">
     <v-list-tile v-for="player in players" :key="player.id" @click="link(player)">
      <v-list-tile-title class="ellipsis">{{player.name}}</v-list-tile-title>
     </v-list-tile>
     <v-list-tile v-if="!players.length" class="msk-inset-empty">
      <v-list-tile-title class="subtext">{{i18n('Not linked')}}</v-list-tile-title>
     </v-list-tile>
    </v-list>
    </section>
   </div>
   <div v-else-if="mode=='drift'">
    <div class="presets-editor-hint subtext">{{i18n('Offset')}}</div>
    <input class="bluetooth-field" type="number" step="10" v-model="driftValue" @click.stop>
    <v-list>
     <v-list-tile @click="saveDrift">
      <v-list-tile-avatar><v-icon>check</v-icon></v-list-tile-avatar>
      <v-list-tile-title>{{i18n('Save')}}</v-list-tile-title>
     </v-list-tile>
    </v-list>
   </div>
   <div v-else-if="mode=='add'">
    <div class="presets-editor-hint subtext">{{i18n('Name')}}</div>
    <input class="bluetooth-field" type="text" v-model="draft.name" @click.stop>
    <v-list subheader>
     <v-subheader class="dialog-section-header">{{i18n('Role')}}</v-subheader>
     <v-list-tile v-for="role in roles" :key="role" @click="draft.role=role">
      <v-list-tile-avatar><v-icon>{{draft.role==role ? 'radio_button_checked' : 'radio_button_unchecked'}}</v-icon></v-list-tile-avatar>
      <v-list-tile-title>{{roleLabel(role)}}</v-list-tile-title>
     </v-list-tile>
     <v-list-tile @click="saveAdd">
      <v-list-tile-avatar><v-icon>add</v-icon></v-list-tile-avatar>
      <v-list-tile-title>{{i18n('Add')}}</v-list-tile-title>
     </v-list-tile>
    </v-list>
   </div>
  </v-card-text>
 </v-card>
</v-dialog>
`,
    data() {
        return {
            show: false,
            mode: 'list',
            cards: [],
            found: [],
            players: [],
            current: null,
            driftValue: '0',
            draft: { name: '', role: 'output' },
            roles: ['input', 'output', 'remote', 'subwoofer'],
            unavailable: false,
            timer: undefined,
            scanning: false,
            _scanReloadTimer: undefined,
            _scanSafetyTimer: undefined
        };
    },
    computed: {
        title() {
            if (this.mode == 'device' && this.current) {
                return this.current.name;
            }
            if (this.mode == 'players') {
                return this.i18n('Choose a player');
            }
            if (this.mode == 'drift') {
                return this.i18n('Offset');
            }
            if (this.mode == 'add') {
                return this.i18n('Add');
            }
            return this.i18n('Bluetooth');
        },
        driftRow() {
            var rows = (this.current && this.current.rows) || [];
            for (var i = 0; i < rows.length; i++) {
                if (rows[i].timing == 'lip-sync') {
                    return rows[i];
                }
            }
            return rows[0];
        },
        showDrift() {
            return this.current && (this.current.role == 'input' || this.current.role == 'output') && this.driftRow;
        }
    },
    mounted() {
        bus.$on('bluetooth.open', function(playerId) {
            this.playerId = playerId || '';
            this.mode = 'list';
            this.current = null;
            this.unavailable = false;
            this.show = true;
            this.scanning = false;
            this.load();
            this.arm();
            this.search();
        }.bind(this));
        bus.$on('bluetooth.close', function() {
            this.show = false;
        }.bind(this));
    },
    methods: {
        i18n(str, val) {
            return typeof i18n === 'function' ? i18n(str, val) : str;
        },
        mouseDown(ev) {
            if (typeof toolbarMouseDown === 'function') {
                toolbarMouseDown(ev);
            }
        },
        back() {
            if (this.mode == 'drift' || this.mode == 'players') {
                this.mode = 'device';
                return;
            }
            if (this.mode != 'list') {
                this.mode = 'list';
                this.current = null;
                return;
            }
            this.show = false;
        },
        arm() {
            this.disarm();
            this.timer = setInterval(function() {
                if (this.show && (this.mode == 'list' || this.mode == 'device')) {
                    this.load();
                }
            }.bind(this), 8000);
        },
        disarm() {
            if (this.timer) {
                clearInterval(this.timer);
                this.timer = undefined;
            }
        },
        _clearScanTimers() {
            if (this._scanReloadTimer) {
                clearTimeout(this._scanReloadTimer);
                this._scanReloadTimer = undefined;
            }
            if (this._scanSafetyTimer) {
                clearTimeout(this._scanSafetyTimer);
                this._scanSafetyTimer = undefined;
            }
        },
        load() {
            var self = this;
            lmsCommand('', ['bluetooth', 'page']).then(function(resp) {
                var result = resp && resp.data && resp.data.result;
                if (!result || !result.ok || !result.page) {
                    self.unavailable = true;
                    return;
                }
                var page;
                try {
                    page = JSON.parse(result.page);
                } catch (e) {
                    self.unavailable = true;
                    return;
                }
                self.unavailable = false;
                self.cards = page.cards || [];
                self.found = page.found || [];
                self.players = page.players || [];
                if (self.current) {
                    var fresh = null;
                    for (var i = 0; i < self.cards.length; i++) {
                        if (self.cards[i].id == self.current.id) {
                            fresh = self.cards[i];
                        }
                    }
                    self.current = fresh;
                    if (!fresh && self.mode == 'device') {
                        self.mode = 'list';
                    }
                }
            }).catch(function() {
                self.unavailable = true;
            });
        },
        roleLabel(role) {
            if (role == 'input') { return this.i18n('Input'); }
            if (role == 'output') { return this.i18n('Output'); }
            if (role == 'remote') { return this.i18n('Remote control'); }
            if (role == 'subwoofer') { return this.i18n('Subwoofer'); }
            return this.i18n('Unclassified');
        },
        driftLine(row) {
            if (!row) { return ''; }
            if (row.timing != 'lip-sync') { return ''; }
            var amount = Math.abs(row.drift_ms || 0);
            var text;
            if (!row.drift_ms) { text = this.i18n('In time'); }
            else if (row.drift_ms > 0) { text = this.i18n('%1 ms later', amount); }
            else { text = this.i18n('%1 ms earlier', amount); }
            if (row.apart) { text += ' · ' + this.i18n('Apart'); }
            return text;
        },
        outputLabel(card) {
            if (card && card.kind == 'headphone') { return this.i18n('Headphones'); }
            if (card && card.kind == 'speaker') { return this.i18n('Speaker'); }
            return this.i18n('Output');
        },
        outputHint(card) {
            if (!card || !card.endpoint) { return this.i18n('Not linked'); }
            if (card.wake == 'always') {
                return this.i18n('The player stays available. Turning it on opens the speaker.');
            }
            if (card.connected) { return this.i18n('Device is on. The player is available.'); }
            return this.i18n('The player appears when the device is on.');
        },
        line(card) {
            if (card.role == 'output') {
                var out = [this.outputLabel(card)];
                if (!card.endpoint) {
                    out.push(this.i18n('Not linked'));
                } else if (card.wake == 'always') {
                    out.push(this.i18n('Player stays available'));
                } else if (card.connected) {
                    out.push(this.i18n('Device is on'));
                } else {
                    out.push(this.i18n('Device is off'));
                }
                return out.join(' · ');
            }
            var parts = [this.roleLabel(card.role)];
            var rows = card.rows || [];
            if (!rows.length) {
                parts.push(this.i18n('Not linked'));
                return parts.join(' · ');
            }
            parts.push(rows[0].player_name || this.i18n('Not linked'));
            var drift = this.driftLine(rows[0]);
            if (drift) { parts.push(drift); }
            if (rows.length > 1) { parts.push('+' + (rows.length - 1)); }
            return parts.join(' · ');
        },
        openCard(card) {
            this.current = card;
            var row = null;
            var rows = card.rows || [];
            for (var i = 0; i < rows.length; i++) {
                if (rows[i].timing == 'lip-sync') { row = rows[i]; }
            }
            this.driftValue = String(row ? (row.drift_ms || 0) : 0);
            this.mode = 'device';
        },
        startAdd() {
            this.draft = { name: '', role: 'output' };
            this.mode = 'add';
        },
        fail(resp) {
            var code = resp && resp.data && resp.data.result && resp.data.result.error;
            var text = this.i18n('Failed to save');
            if (code == 'duplicate_device') { text = this.i18n('This device is already listed.'); }
            if (code == 'endpoint') { text = this.i18n('This output is already its own player.'); }
            bus.$emit('showError', undefined, text);
        },
        command(args, done) {
            var self = this;
            lmsCommand('', args).then(function(resp) {
                var result = resp && resp.data && resp.data.result;
                if (!result || !result.ok) {
                    self.fail(resp);
                    return;
                }
                self.load();
                if (done) { done(); }
            }).catch(function() {
                self.fail();
            });
        },
        addFound(item) {
            if (!item || !item.name) { return; }
            this.command(['bluetooth', 'device', 'add', item.id, item.name, item.role || 'output']);
        },
        slug(name) {
            var text = String(name || '').trim().toLowerCase();
            try { text = text.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {}
            text = text.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
            return text || 'appareil';
        },
        saveAdd() {
            var name = String(this.draft.name || '').trim();
            if (!name) { return; }
            var self = this;
            this.command(['bluetooth', 'device', 'add', this.slug(name), name, this.draft.role || 'output'], function() {
                self.mode = 'list';
            });
        },
        link(player) {
            if (!this.current || !player) { return; }
            var self = this;
            this.command(['bluetooth', 'attach', this.current.id, player.id, '0'], function() {
                self.mode = 'device';
            });
        },
        unlink(row) {
            if (!this.current || !row) { return; }
            this.command(['bluetooth', 'detach', this.current.id, row.player_id]);
        },
        openEndpoint() {
            if (!this.current) { return; }
            this.command(['bluetooth', 'endpoint', 'open', this.current.id]);
        },
        closeEndpoint() {
            if (!this.current) { return; }
            this.command(['bluetooth', 'endpoint', 'close', this.current.id]);
        },
        toggleWake() {
            if (!this.current || this.current.kind != 'speaker' || !this.current.endpoint) { return; }
            var wake = this.current.wake == 'always' ? 'follow' : 'always';
            this.command(['bluetooth', 'endpoint', 'wake', this.current.id, wake]);
        },
        saveDrift() {
            if (!this.current || !this.driftRow) { return; }
            var self = this;
            var value = parseInt(this.driftValue, 10);
            if (isNaN(value)) { value = 0; }
            this.command(['bluetooth', 'drift', this.current.id, this.driftRow.player_id, String(value)], function() {
                self.mode = 'device';
            });
        },
        removeCard() {
            if (!this.current) { return; }
            var self = this;
            this.command(['bluetooth', 'device', 'remove', this.current.id], function() {
                self.current = null;
                self.mode = 'list';
            });
        },
        search() {
            if (this.scanning) { return; }
            var self = this;
            this.scanning = true;
            this._clearScanTimers();
            lmsCommand('', ['bluetooth', 'scan']).then(function() {
                self.load();
                self._scanReloadTimer = setTimeout(function() {
                    self._scanReloadTimer = undefined;
                    self.load();
                    self.scanning = false;
                    self._clearScanTimers();
                }, 9000);
                self._scanSafetyTimer = setTimeout(function() {
                    self._scanSafetyTimer = undefined;
                    if (self.scanning) {
                        self.scanning = false;
                        self.load();
                    }
                }, 10000);
            }).catch(function() {
                self.scanning = false;
                self._clearScanTimers();
                self.fail();
            });
        }
    },
    watch: {
        show(val) {
            this.$store.commit('dialogOpen', { name: 'bluetooth', shown: val });
            if (!val) {
                this.disarm();
                this._clearScanTimers();
                this.scanning = false;
            }
        }
    }
});
