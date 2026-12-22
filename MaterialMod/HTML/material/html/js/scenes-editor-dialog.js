/**
 * LMS-Material — Scenes editor.
 * A scene is a name and an ordered list of modules.
 * Choices use the same context menu / bottom drawer as the presets editor.
 * An "if" or "toggle" step has one level of then / else. Triggers are doors, like clocks.
 */
'use strict';

var scenesDrag = null;

Vue.component('lms-scenes-step-list', {
    props: {
        steps: { type: Array, default: function() { return []; } },
        depth: { type: Number, default: 0 },
        prefix: { type: String, default: '' },
        sceneId: { type: String, default: '' },
        toggles: { type: Object, default: function() { return {}; } },
        modules: { type: Array, default: function() { return []; } },
        players: { type: Array, default: function() { return []; } },
        favorites: { type: Array, default: function() { return []; } },
        lists: { type: Array, default: function() { return []; } },
        subs: { type: Array, default: function() { return []; } }
    },
    template: `
<div class="scenes-step-list msk-sortable-host" ref="list">
 <div v-if="!steps.length && depth>0" class="scenes-branch-empty">{{i18n('Drag a step here, or add one.')}}</div>
 <div v-for="(step, index) in steps" :key="step._uid" class="presets-editor-sort-row" :data-msk-index="index">
  <div class="scenes-step">
   <v-icon :class="depth ? 'scenes-branch-handle' : 'presets-editor-drag-handle'" :title="i18n('Drag to reorder')">drag_indicator</v-icon>
   <div class="presets-editor-pill" aria-hidden="true">{{stepNumber(index)}}</div>
   <div class="scenes-step-main">
    <div class="scenes-step-title-row">
     <div class="scenes-step-title">{{moduleTitle(step.module)}}</div>
     <div v-if="step.module=='toggle'" class="scenes-next-badge">{{nextLabel(step)}}</div>
     <v-btn v-if="step.module=='toggle'" flat small class="scenes-reset-btn" @click.stop="resetToggle(step)">{{i18n('Reset to A')}}</v-btn>
    </div>
    <div v-if="moduleDesc(step.module)" class="scenes-step-desc subtext">{{moduleDesc(step.module)}}</div>
    <v-list v-if="step.module!='if'" two-line class="scenes-step-fields">
     <div v-for="field in fieldsFor(step.module)" :key="step._uid+'-'+field.id" class="scenes-field">
      <v-list-tile v-if="isChoiceField(field)" @click.stop="openField($event, step, field)">
       <v-list-tile-content>
        <v-list-tile-title>{{field.label}}</v-list-tile-title>
        <v-list-tile-sub-title class="ellipsis">{{fieldValue(step, field)}}</v-list-tile-sub-title>
       </v-list-tile-content>
       <v-list-tile-action><v-icon>arrow_drop_down</v-icon></v-list-tile-action>
      </v-list-tile>
      <v-textarea v-else-if="step.params && field.id=='body'" :label="field.label" auto-grow rows="2" hide-details class="lms-search"
                  v-model="step.params[field.id]" @change="touch"></v-textarea>
      <v-text-field v-else-if="step.params" :label="field.label" hide-details class="lms-search"
                    :type="field.type=='number' ? 'number' : 'text'"
                    v-model="step.params[field.id]" @change="touch"></v-text-field>
     </div>
    </v-list>
    <div v-if="step.module=='if'" class="scenes-rules">
     <v-list-tile @click.stop="openStepChoice($event, step, 'join', joinOptions(), (step.params.join||'and'))">
      <v-list-tile-content>
       <v-list-tile-title>{{i18n('Combination')}}</v-list-tile-title>
       <v-list-tile-sub-title class="ellipsis">{{joinLabel(step)}}</v-list-tile-sub-title>
      </v-list-tile-content>
      <v-list-tile-action><v-icon>arrow_drop_down</v-icon></v-list-tile-action>
     </v-list-tile>
     <div v-for="(rule, ri) in rulesOf(step)" :key="step._uid+'-r-'+ri" class="scenes-rule">
      <v-list-tile @click.stop="openRuleChoice($event, step, ri, 'cond', condOptions(), rule.cond)">
       <v-list-tile-content>
        <v-list-tile-title>{{i18n('Condition')}} {{ri+1}}</v-list-tile-title>
        <v-list-tile-sub-title class="ellipsis">{{condLabel(rule.cond)}}</v-list-tile-sub-title>
       </v-list-tile-content>
       <v-list-tile-action>
        <v-btn icon flat small @click.stop="removeRule(step, ri)" :title="i18n('Remove')"><v-icon small>close</v-icon></v-btn>
       </v-list-tile-action>
      </v-list-tile>
      <div class="scenes-rule-fields">
       <template v-if="rule.cond=='time.range'">
        <v-text-field :label="i18n('From')" hide-details class="lms-search scenes-time"
                      v-model="rule.from" @change="touch" placeholder="22:00"></v-text-field>
        <v-text-field :label="i18n('To')" hide-details class="lms-search scenes-time"
                      v-model="rule.to" @change="touch" placeholder="07:00"></v-text-field>
       </template>
       <div v-if="rule.cond=='day'" class="scenes-days">
        <button v-for="d in dayOptions" :key="d.id" type="button"
                class="scenes-day" :class="{'scenes-day-on': dayOn(rule, d.id)}"
                @click.stop="toggleDay(step, rule, d.id)">{{d.short}}</button>
       </div>
       <v-list-tile v-if="rule.cond=='play.state'" @click.stop="openRuleChoice($event, step, ri, 'state', playStateOptions(), rule.state)">
        <v-list-tile-content>
         <v-list-tile-title>{{i18n('Playback')}}</v-list-tile-title>
         <v-list-tile-sub-title>{{playStateLabel(rule.state)}}</v-list-tile-sub-title>
        </v-list-tile-content>
        <v-list-tile-action><v-icon>arrow_drop_down</v-icon></v-list-tile-action>
       </v-list-tile>
       <v-list-tile v-if="rule.cond=='power'" @click.stop="openRuleChoice($event, step, ri, 'state', powerOptions(), rule.state)">
        <v-list-tile-content>
         <v-list-tile-title>{{i18n('Power')}}</v-list-tile-title>
         <v-list-tile-sub-title>{{powerLabel(rule.state)}}</v-list-tile-sub-title>
        </v-list-tile-content>
        <v-list-tile-action><v-icon>arrow_drop_down</v-icon></v-list-tile-action>
       </v-list-tile>
       <template v-if="rule.cond=='volume'">
        <v-list-tile @click.stop="openRuleChoice($event, step, ri, 'cmp', cmpOptions(), rule.cmp)">
         <v-list-tile-content>
          <v-list-tile-title>{{i18n('Compare')}}</v-list-tile-title>
          <v-list-tile-sub-title>{{cmpLabel(rule.cmp)}}</v-list-tile-sub-title>
         </v-list-tile-content>
         <v-list-tile-action><v-icon>arrow_drop_down</v-icon></v-list-tile-action>
        </v-list-tile>
        <v-text-field :label="i18n('Value')" type="number" min="0" max="100" hide-details class="lms-search"
                      v-model="rule.value" @change="touch"></v-text-field>
       </template>
       <template v-if="rule.cond=='track.contains'">
        <v-list-tile @click.stop="openRuleChoice($event, step, ri, 'field', trackFieldOptions(), rule.field)">
         <v-list-tile-content>
          <v-list-tile-title>{{i18n('Field')}}</v-list-tile-title>
          <v-list-tile-sub-title>{{trackFieldLabel(rule.field)}}</v-list-tile-sub-title>
         </v-list-tile-content>
         <v-list-tile-action><v-icon>arrow_drop_down</v-icon></v-list-tile-action>
        </v-list-tile>
        <v-text-field :label="i18n('Contains')" hide-details class="lms-search" v-model="rule.text" @change="touch"></v-text-field>
       </template>
       <v-list-tile v-if="rule.cond=='source'" @click.stop="openRuleChoice($event, step, ri, 'source', sourceOptions(), rule.source)">
        <v-list-tile-content>
         <v-list-tile-title>{{i18n('Source')}}</v-list-tile-title>
         <v-list-tile-sub-title>{{sourceLabel(rule.source)}}</v-list-tile-sub-title>
        </v-list-tile-content>
        <v-list-tile-action><v-icon>arrow_drop_down</v-icon></v-list-tile-action>
       </v-list-tile>
       <v-list-tile v-if="rule.cond=='sync.with'" @click.stop="openRuleChoice($event, step, ri, 'other', playerOptions(), rule.other)">
        <v-list-tile-content>
         <v-list-tile-title>{{i18n('Other player')}}</v-list-tile-title>
         <v-list-tile-sub-title>{{playerNameOf(rule.other)}}</v-list-tile-sub-title>
        </v-list-tile-content>
        <v-list-tile-action><v-icon>arrow_drop_down</v-icon></v-list-tile-action>
       </v-list-tile>
       <template v-if="rule.cond=='toggle.state'">
        <v-text-field :label="i18n('Toggle name')" hide-details class="lms-search" v-model="rule.key" @change="touch"></v-text-field>
        <v-list-tile @click.stop="openRuleChoice($event, step, ri, 'state', toggleStateOptions(), rule.state)">
         <v-list-tile-content>
          <v-list-tile-title>{{i18n('State')}}</v-list-tile-title>
          <v-list-tile-sub-title>{{rule.state=='B' ? i18n('State B') : i18n('State A')}}</v-list-tile-sub-title>
         </v-list-tile-content>
         <v-list-tile-action><v-icon>arrow_drop_down</v-icon></v-list-tile-action>
        </v-list-tile>
       </template>
       <template v-if="rule.cond=='sub.mode'">
        <v-list-tile @click.stop="openRuleChoice($event, step, ri, 'device', subOptions(), rule.device)">
         <v-list-tile-content>
          <v-list-tile-title>{{i18n('Subwoofer')}}</v-list-tile-title>
          <v-list-tile-sub-title>{{subNameOf(rule.device)}}</v-list-tile-sub-title>
         </v-list-tile-content>
         <v-list-tile-action><v-icon>arrow_drop_down</v-icon></v-list-tile-action>
        </v-list-tile>
        <v-list-tile @click.stop="openRuleChoice($event, step, ri, 'mode', subModeOptions(), rule.mode)">
         <v-list-tile-content>
          <v-list-tile-title>{{i18n('Mode')}}</v-list-tile-title>
          <v-list-tile-sub-title>{{subModeLabel(rule.mode)}}</v-list-tile-sub-title>
         </v-list-tile-content>
         <v-list-tile-action><v-icon>arrow_drop_down</v-icon></v-list-tile-action>
        </v-list-tile>
       </template>
       <v-list-tile v-if="ruleNeedsPlayer(rule.cond)" @click.stop="openRuleChoice($event, step, ri, 'player', playerOptions(true), rule.player)">
        <v-list-tile-content>
         <v-list-tile-title>{{i18n('Player')}}</v-list-tile-title>
         <v-list-tile-sub-title>{{rule.player ? playerNameOf(rule.player) : i18n('This player')}}</v-list-tile-sub-title>
        </v-list-tile-content>
        <v-list-tile-action><v-icon>arrow_drop_down</v-icon></v-list-tile-action>
       </v-list-tile>
       <v-checkbox class="scenes-rule-not" hide-details :label="i18n('Not')"
                   :input-value="rule.not==='1'" @change="setRuleNot(step, rule, $event)"></v-checkbox>
      </div>
     </div>
     <v-btn flat small class="scenes-add-btn" @click.stop="addRule(step)"><v-icon class="btn-icon">add</v-icon>{{i18n('Add a condition')}}</v-btn>
     <div class="presets-editor-hint subtext scenes-cond-help">{{conditionHelp(step)}}</div>
    </div>
    <div v-if="isBranch(step) && depth==0" class="scenes-branches">
     <div v-for="br in branchDefs(step)" :key="step._uid+'-'+br.id" class="scenes-branch">
      <div class="dialog-section-header scenes-branch-title">{{br.label}}</div>
      <lms-scenes-step-list :steps="step[br.id] || []" :depth="1" :prefix="branchPrefix(index, br)"
                            :scene-id="sceneId" :toggles="toggles"
                            :modules="modules" :players="players" :favorites="favorites" :lists="lists" :subs="subs"
                            @dirty="$emit('dirty')" @add="$emit('add', $event)" @field="$emit('field', $event)"
                            @reset-toggle="$emit('reset-toggle', $event)"
                            @reorder="setBranch(step, br.id, $event)"></lms-scenes-step-list>
      <v-btn flat small class="scenes-add-btn" @click.stop="emitAdd(step, br.id, $event)"><v-icon class="btn-icon">add</v-icon>{{i18n('Add')}}</v-btn>
     </div>
    </div>
   </div>
   <v-btn icon flat small @click.stop="removeAt(index)" :title="i18n('Remove')"><v-icon small>close</v-icon></v-btn>
  </div>
 </div>
</div>
    `,
    data() {
        return { _sortable: undefined };
    },
    computed: {
        dayOptions() {
            return [
                { id: '1', short: this.i18n('Mo') },
                { id: '2', short: this.i18n('Tu') },
                { id: '3', short: this.i18n('We') },
                { id: '4', short: this.i18n('Th') },
                { id: '5', short: this.i18n('Fr') },
                { id: '6', short: this.i18n('Sa') },
                { id: '7', short: this.i18n('Su') }
            ];
        }
    },
    mounted() {
        this.ensureSteps();
        this.bindList();
        this.$nextTick(this.initSortable);
    },
    beforeDestroy() {
        this.destroySortable();
        if (this.$refs.list) { this.$refs.list.__scenesList = null; }
    },
    watch: {
        'steps.length': function() {
            this.ensureSteps();
            this.$nextTick(this.initSortable);
        }
    },
    methods: {
        i18n() {
            return (typeof i18n === 'function') ? i18n.apply(null, arguments) : (arguments[0] || '');
        },
        bindList() {
            if (this.$refs.list) { this.$refs.list.__scenesList = this; }
        },
        isBranch(step) {
            if (!step) { return false; }
            let defs = this.branchDefs(step);
            return !!(defs && defs.length);
        },
        branchDefs(step) {
            let mid = step && step.module;
            let m = this.moduleById(mid);
            if (m && m.branches && m.branches.length) { return m.branches; }
            if (mid === 'if') {
                return [
                    { id: 'then', label: this.i18n('If true'), key: 'V' },
                    { id: 'else', label: this.i18n('Otherwise'), key: 'S' }
                ];
            }
            if (mid === 'toggle') {
                return [
                    { id: 'then', label: this.i18n('State A'), key: 'A' },
                    { id: 'else', label: this.i18n('State B'), key: 'B' }
                ];
            }
            return [];
        },
        stepNumber(index) {
            let n = String(index + 1);
            return this.prefix ? (this.prefix + '.' + n) : n;
        },
        branchPrefix(index, br) {
            let base = this.stepNumber(index);
            return base + '.' + (br && br.key ? br.key : 'X');
        },
        toggleKeyOf(step) {
            let key = step && step.params && step.params.key;
            key = (key || '').trim();
            return key || this.sceneId || 'default';
        },
        nextLabel(step) {
            let key = this.toggleKeyOf(step);
            let state = (this.toggles && this.toggles[key]) || 'A';
            state = state === 'B' ? 'B' : 'A';
            return this.i18n('Next: %1', state);
        },
        resetToggle(step) {
            this.$emit('reset-toggle', this.toggleKeyOf(step));
        },
        touch() { this.$emit('dirty'); },
        ensureSteps() {
            let steps = this.steps || [];
            for (let i = 0; i < steps.length; i++) {
                let step = steps[i];
                if (!step) { continue; }
                if (!step.params) { this.$set(step, 'params', {}); }
                if (this.isBranch(step) && this.depth === 0) {
                    let defs = this.branchDefs(step);
                    for (let b = 0; b < defs.length; b++) {
                        if (!step[defs[b].id]) { this.$set(step, defs[b].id, []); }
                    }
                }
                if (step.module === 'if') { this.ensureRules(step); }
            }
        },
        ensureRules(step) {
            if (!step.params) { this.$set(step, 'params', {}); }
            if (!step.params.join) { this.$set(step.params, 'join', 'and'); }
            if (!Array.isArray(step.params.rules) || !step.params.rules.length) {
                let cond = step.params.cond || 'sun.down';
                this.$set(step.params, 'rules', [this.blankRule(cond)]);
            }
        },
        blankRule(cond) {
            return { cond: cond || 'sun.down', not: '0', from: '22:00', to: '07:00', days: '', state: 'play', cmp: 'above', value: '20', field: 'title', text: '', source: 'spotify', other: '', key: '', device: '', mode: 'music', player: '' };
        },
        rulesOf(step) {
            this.ensureRules(step);
            return step.params.rules;
        },
        addRule(step) {
            this.ensureRules(step);
            step.params.rules.push(this.blankRule('sun.down'));
            this.touch();
        },
        removeRule(step, index) {
            if (!step.params || !step.params.rules) { return; }
            if (step.params.rules.length <= 1) {
                this.$set(step.params.rules, 0, this.blankRule('sun.down'));
            } else {
                step.params.rules.splice(index, 1);
            }
            this.touch();
        },
        setRuleNot(step, rule, on) {
            this.$set(rule, 'not', on ? '1' : '0');
            this.touch();
        },
        dayOn(rule, id) {
            let days = (rule.days || '').split(',');
            return days.indexOf(id) >= 0;
        },
        toggleDay(step, rule, id) {
            let days = (rule.days || '').split(',').filter(function(x) { return !!x; });
            let i = days.indexOf(id);
            if (i >= 0) { days.splice(i, 1); } else { days.push(id); }
            days.sort();
            this.$set(rule, 'days', days.join(','));
            this.touch();
        },
        ruleNeedsPlayer(cond) {
            return cond === 'connected' || cond === 'synced' || cond === 'play.state' || cond === 'power' || cond === 'volume' || cond === 'track.contains' || cond === 'source' || cond === 'sync.with';
        },
        condOptions() {
            let field = this.fieldById('if', 'cond');
            return (field && field.values) ? field.values : [];
        },
        condLabel(id) {
            let opts = this.condOptions();
            for (let i = 0; i < opts.length; i++) {
                if (opts[i].id === id) { return opts[i].label; }
            }
            return id || '—';
        },
        joinOptions() {
            return [
                { id: 'and', label: this.i18n('All (AND)') },
                { id: 'or', label: this.i18n('Any (OR)') }
            ];
        },
        joinLabel(step) {
            let j = (step.params && step.params.join) || 'and';
            return j === 'or' ? this.i18n('Any (OR)') : this.i18n('All (AND)');
        },
        playStateOptions() {
            return [
                { id: 'play', label: this.i18n('Playing') },
                { id: 'pause', label: this.i18n('Paused') },
                { id: 'stop', label: this.i18n('Stopped') }
            ];
        },
        playStateLabel(id) {
            let opts = this.playStateOptions();
            for (let i = 0; i < opts.length; i++) { if (opts[i].id === id) { return opts[i].label; } }
            return this.i18n('Playing');
        },
        powerOptions() {
            return [ { id: 'on', label: this.i18n('On') }, { id: 'off', label: this.i18n('Off') } ];
        },
        powerLabel(id) { return id === 'off' ? this.i18n('Off') : this.i18n('On'); },
        cmpOptions() {
            return [ { id: 'above', label: this.i18n('Above') }, { id: 'below', label: this.i18n('Below') } ];
        },
        cmpLabel(id) { return id === 'below' ? this.i18n('Below') : this.i18n('Above'); },
        trackFieldOptions() {
            return [
                { id: 'title', label: this.i18n('Title') },
                { id: 'artist', label: this.i18n('Artist') },
                { id: 'genre', label: this.i18n('Genre') },
                { id: 'playlist', label: this.i18n('Current playlist') }
            ];
        },
        trackFieldLabel(id) {
            let opts = this.trackFieldOptions();
            for (let i = 0; i < opts.length; i++) { if (opts[i].id === id) { return opts[i].label; } }
            return this.i18n('Title');
        },
        sourceOptions() {
            return [
                { id: 'spotify', label: 'Spotify' },
                { id: 'radio', label: this.i18n('Radio') },
                { id: 'bluetooth', label: 'Bluetooth' },
                { id: 'airplay', label: 'AirPlay' },
                { id: 'tidal', label: 'Tidal' },
                { id: 'qobuz', label: 'Qobuz' },
                { id: 'deezer', label: 'Deezer' },
                { id: 'youtube', label: 'YouTube' },
                { id: 'file', label: this.i18n('Library file') },
                { id: 'other', label: this.i18n('Other') }
            ];
        },
        sourceLabel(id) {
            let opts = this.sourceOptions();
            for (let i = 0; i < opts.length; i++) { if (opts[i].id === id) { return opts[i].label; } }
            return id || '—';
        },
        toggleStateOptions() {
            return [ { id: 'A', label: this.i18n('State A') }, { id: 'B', label: this.i18n('State B') } ];
        },
        subOptions() {
            return (this.subs || []).map(function(s) { return { id: s.id, label: s.name }; });
        },
        subNameOf(id) {
            if (!id) { return '—'; }
            let opts = this.subOptions();
            for (let i = 0; i < opts.length; i++) { if (opts[i].id === id) { return opts[i].label; } }
            return id;
        },
        subModeOptions() {
            return [
                { id: 'music', label: this.i18n('Music') },
                { id: 'movie', label: this.i18n('Movie') },
                { id: 'night', label: this.i18n('Night') }
            ];
        },
        subModeLabel(id) {
            let opts = this.subModeOptions();
            for (let i = 0; i < opts.length; i++) { if (opts[i].id === id) { return opts[i].label; } }
            return id || '—';
        },
        playerOptions(includeThis) {
            let items = (this.players || []).map(function(p) { return { id: p.id, label: p.name }; });
            if (includeThis) { items = [{ id: '', label: this.i18n('This player') }].concat(items); }
            return items;
        },
        fieldById(moduleId, fieldId) {
            let m = this.moduleById(moduleId);
            let params = (m && m.params) || [];
            for (let i = 0; i < params.length; i++) {
                if (params[i].id === fieldId) { return params[i]; }
            }
            return null;
        },
        conditionHelp(step) {
            let rules = this.rulesOf(step);
            if (!rules.length) { return ''; }
            if (rules.length === 1) { return this.helpForRule(rules[0]); }
            let join = ((step.params && step.params.join) || 'and') === 'or'
                ? this.i18n('Any of these conditions is enough.')
                : this.i18n('All of these conditions must be true.');
            return join + ' ' + this.helpForRule(rules[0]);
        },
        helpForRule(rule) {
            let c = rule && rule.cond;
            let notp = rule && rule.not === '1' ? this.i18n('Inverted: the branch runs when this is not true.') + ' ' : '';
            let map = {
                'sun.down': this.i18n('True after sunset, using the position set in Automations. Without a position, the other branch is used.'),
                'synced': this.i18n('True when this player, or the chosen player, is in a group.'),
                'time.range': this.i18n('True between the two times. If the start is later than the end, the range crosses midnight.'),
                'day': this.i18n('True on the selected days of the week.'),
                'play.state': this.i18n('True when the player is playing, paused or stopped, as chosen.'),
                'power': this.i18n('True when the player is powered on or off, as chosen.'),
                'volume': this.i18n('True when the player volume is above or below the given level.'),
                'track.contains': this.i18n('True when the current title, artist, genre or playlist contains the given text.'),
                'source': this.i18n('True when the current stream comes from the chosen source, such as Spotify, radio or Bluetooth.'),
                'sync.with': this.i18n('True when this player, or the chosen player, is synced with the other player or group.'),
                'toggle.state': this.i18n('True when the named A/B toggle is in the chosen state. An empty name uses the default toggle of this automation.'),
                'sub.mode': this.i18n('True when the chosen subwoofer is in Music, Movie or Night mode, as stored on the server.'),
                'connected': this.i18n('True when the chosen player is connected to the server.')
            };
            return notp + (map[c] || this.i18n('One branch runs when the condition is true. The other branch runs otherwise.'));
        },
        openStepChoice(ev, step, fieldId, items, selected) {
            this.$emit('field', { ev: ev, step: step, field: { id: fieldId, type: 'enum', values: items }, items: items, selected: selected });
        },
        openRuleChoice(ev, step, ruleIndex, fieldId, items, selected) {
            this.$emit('field', { ev: ev, step: step, ruleIndex: ruleIndex, field: { id: fieldId, type: 'enum', values: items }, items: items, selected: selected });
        },
        setBranch(step, which, steps) {
            if (!step) { return; }
            this.$set(step, which, steps);
            this.$emit('dirty');
        },
        emitAdd(step, which, ev) {
            if (!step[which]) { this.$set(step, which, []); }
            this.$emit('add', { list: step[which], depth: 1, ev: ev });
        },
        removeAt(index) {
            this.steps.splice(index, 1);
            this.$emit('dirty');
        },
        openField(ev, step, field) {
            this.$emit('field', { ev: ev, step: step, field: field });
        },
        moduleById(id) {
            for (let i = 0; i < this.modules.length; i++) {
                if (this.modules[i].id === id) { return this.modules[i]; }
            }
            return null;
        },
        moduleTitle(id) {
            let m = this.moduleById(id);
            return m ? m.title : id;
        },
        moduleDesc(id) {
            let m = this.moduleById(id);
            return m ? (m.desc || '') : '';
        },
        fieldsFor(id) {
            let m = this.moduleById(id);
            return m ? (m.params || []) : [];
        },
        isChoiceField(field) {
            return !!field && (field.type === 'enum' || field.type === 'favorite' || field.type === 'player' || field.type === 'list' || field.type === 'sub');
        },
        optionsFor(field) {
            if (!field) { return []; }
            if (field.type === 'favorite') {
                return (this.favorites || []).map(function(f) { return { id: f.id, label: f.name }; });
            }
            if (field.type === 'list') {
                return (this.lists || []).map(function(row) { return { id: row.id, label: row.name }; });
            }
            if (field.type === 'sub') {
                return (this.subs || []).map(function(row) { return { id: row.id, label: row.name }; });
            }
            if (field.type === 'player') {
                return (this.players || []).map(function(p) { return { id: p.id, label: p.name }; });
            }
            return field.values || [];
        },
        playerNameOf(id) {
            if (!id) { return '—'; }
            for (let i = 0; i < this.players.length; i++) {
                if (this.players[i].id === id) { return this.players[i].name; }
            }
            return id;
        },
        fieldValue(step, field) {
            let params = step && step.params ? step.params : {};
            let v = params[field.id];
            if (field.type === 'player') { return this.playerNameOf(v); }
            if (v === undefined || v === null || v === '') { return '—'; }
            let opts = this.optionsFor(field);
            for (let i = 0; i < opts.length; i++) {
                if (String(opts[i].id) === String(v)) { return opts[i].label; }
            }
            return String(v);
        },
        destroySortable() {
            if (typeof mskSortableDestroy === 'function') {
                mskSortableDestroy(this._sortable);
            }
            this._sortable = undefined;
        },
        initSortable() {
            this.destroySortable();
            this.bindList();
            let list = this.$refs.list;
            if (!list || typeof mskSortableCreate !== 'function') { return; }
            this._sortable = mskSortableCreate(list, {
                draggable: '> .presets-editor-sort-row',
                handle: '.presets-editor-drag-handle, .scenes-branch-handle',
                group: { name: 'scenes-steps', pull: true, put: true },
                forceFallback: true,
                emptyInsertThreshold: 24,
                onStart: function(evt) {
                    if (!evt || evt.oldIndex == null) { return; }
                    scenesDrag = { step: this.steps[evt.oldIndex], from: this };
                }.bind(this),
                onEnd: function(evt) {
                    this.handleSortEnd(evt);
                }.bind(this)
            });
        },
        handleSortEnd(evt) {
            let drag = scenesDrag;
            scenesDrag = null;
            if (!evt || evt.oldIndex == null || evt.newIndex == null) { return; }
            if (evt.from === evt.to) {
                if (evt.oldIndex === evt.newIndex) { return; }
                let steps = this.steps.slice();
                let moved = steps.splice(evt.oldIndex, 1)[0];
                steps.splice(evt.newIndex, 0, moved);
                this.$emit('reorder', steps);
                this.$emit('dirty');
                return;
            }
            let dest = evt.to && evt.to.__scenesList;
            let item = drag && drag.step;
            if (!item || !dest) { return; }
            if (evt.item && evt.item.parentNode === evt.to) {
                try { evt.from.insertBefore(evt.item, evt.from.children[evt.oldIndex] || null); } catch (ex) {}
            }
            if (dest.depth && this.isBranch(item)) { return; }
            let fromSteps = this.steps.slice();
            if (fromSteps[evt.oldIndex] !== item) {
                let found = fromSteps.indexOf(item);
                if (found < 0) { return; }
                fromSteps.splice(found, 1);
            } else {
                fromSteps.splice(evt.oldIndex, 1);
            }
            let toSteps = dest.steps.slice();
            let ni = evt.newIndex;
            if (ni < 0) { ni = toSteps.length; }
            if (ni > toSteps.length) { ni = toSteps.length; }
            toSteps.splice(ni, 0, item);
            this.$emit('reorder', fromSteps);
            dest.$emit('reorder', toSteps);
            this.$emit('dirty');
            dest.$emit('dirty');
        }
    }
});

Vue.component('lms-scenes-editor', {
    template: `
<div>
 <v-dialog v-model="show" v-if="show" persistent no-click-animation scrollable fullscreen>
  <v-card class="presets-editor-card">
   <v-card-title class="settings-title">
    <v-toolbar app-data class="dialog-toolbar presets-editor-inset" @mousedown="mouseDown" id="scenes-editor-toolbar">
     <lms-windowcontrols v-if="queryParams.nativeTitlebar && queryParams.tbarBtnsPos=='l'"></lms-windowcontrols>
     <div class="drag-area-left"></div>
     <v-btn flat icon @click="back" :title="ttShortcutStr(i18n('Go back'), 'esc')"><v-icon>{{BACK_ICON}}</v-icon></v-btn>
     <v-toolbar-title>{{title}}</v-toolbar-title>
     <v-spacer class="drag-area"></v-spacer>
     <v-btn v-if="mode=='edit'" flat icon @click.stop="tryScene" :title="i18n('Try')"><v-icon>play_arrow</v-icon></v-btn>
     <v-btn v-if="mode=='list'" flat icon @click.stop="openSunMenu" :title="i18n('Settings')"><v-icon>tune</v-icon></v-btn>
     <v-btn v-if="mode=='list'" flat icon @click.stop="openCreateMenu" :title="i18n('Add')"><v-icon>add</v-icon></v-btn>
     <div class="drag-area-right"></div>
     <lms-windowcontrols v-if="queryParams.nativeTitlebar && queryParams.tbarBtnsPos=='r'"></lms-windowcontrols>
    </v-toolbar>
   </v-card-title>
   <v-card-text class="presets-editor-body scenes-editor-body">
    <div v-if="unavailable" class="presets-editor-hint subtext">{{i18n('The Scenes plugin is not installed on this server.')}}</div>
    <div v-else-if="mode=='list'">
     <v-list two-line subheader class="scenes-section-list">
      <v-subheader class="dialog-section-header">{{i18n('Automations')}}</v-subheader>
      <div class="presets-editor-hint subtext">{{i18n('An automation is a list of actions. A preset, the Extras menu, or a trigger can run it.')}}</div>
      <template v-for="(s, si) in scenes">
       <v-divider v-if="si>0" :key="'scene-sep-'+s.id"></v-divider>
       <v-list-tile :key="s.id" @click="editScene(s)">
        <v-list-tile-content>
         <v-list-tile-title class="ellipsis">{{s.name}}</v-list-tile-title>
         <v-list-tile-sub-title class="ellipsis subtext">{{entryLine(s)}}</v-list-tile-sub-title>
        </v-list-tile-content>
        <v-list-tile-action class="presets-editor-actions" @click.stop>
         <v-btn icon flat small @click.stop="tryId(s.id)" :title="i18n('Try')"><v-icon small>play_arrow</v-icon></v-btn>
         <v-btn icon flat small :title="i18n('Menu')" @click.stop="openSceneMenu(s, $event)">
          <v-icon small>more_vert</v-icon>
         </v-btn>
        </v-list-tile-action>
       </v-list-tile>
      </template>
      <div v-if="!scenes.length" class="presets-editor-hint subtext">{{i18n('No scenes yet.')}}</div>
      <v-list-tile class="scenes-section-add" @click.stop="createScene">
       <v-list-tile-avatar><v-icon>add</v-icon></v-list-tile-avatar>
       <v-list-tile-title>{{i18n('Add')}}</v-list-tile-title>
      </v-list-tile>
     </v-list>
     <v-divider class="scenes-editor-sep"></v-divider>
     <v-list two-line subheader class="scenes-section-list">
      <v-subheader class="dialog-section-header">{{i18n('Lists')}}</v-subheader>
      <div class="presets-editor-hint subtext">{{i18n('A list is an ordered set of favorites. Several automations can move through it.')}}</div>
      <template v-for="(row, li) in pickLists">
       <v-divider v-if="li>0" :key="'list-sep-'+row.id"></v-divider>
       <v-list-tile :key="row.id" @click="editPick(row)">
        <v-list-tile-content>
         <v-list-tile-title class="ellipsis">{{row.name}}</v-list-tile-title>
         <v-list-tile-sub-title class="ellipsis subtext">{{listLine(row)}}</v-list-tile-sub-title>
        </v-list-tile-content>
        <v-list-tile-action class="presets-editor-actions" @click.stop>
         <v-btn icon flat small :title="i18n('Menu')" @click.stop="openListMenu(row, $event)">
          <v-icon small>more_vert</v-icon>
         </v-btn>
        </v-list-tile-action>
       </v-list-tile>
      </template>
      <div v-if="!pickLists.length" class="presets-editor-hint subtext">{{i18n('No lists yet.')}}</div>
      <v-list-tile class="scenes-section-add" @click.stop="createPick">
       <v-list-tile-avatar><v-icon>add</v-icon></v-list-tile-avatar>
       <v-list-tile-title>{{i18n('Add')}}</v-list-tile-title>
      </v-list-tile>
     </v-list>
     <v-divider class="scenes-editor-sep"></v-divider>
     <v-list two-line subheader class="scenes-section-list">
      <v-subheader class="dialog-section-header">{{i18n('Triggers')}}</v-subheader>
      <div class="presets-editor-hint subtext">{{i18n('A trigger runs its scene when that happens on the chosen player.')}}</div>
      <div v-for="(d, di) in doors" :key="d._uid" class="scenes-door">
       <v-list-tile @click.stop="openDoorTypeMenu($event, d)">
        <v-list-tile-content>
         <v-list-tile-title>{{i18n('When')}}</v-list-tile-title>
         <v-list-tile-sub-title class="ellipsis">{{doorWhenLabel(d)}}</v-list-tile-sub-title>
        </v-list-tile-content>
        <v-list-tile-action>
         <v-btn icon flat small @click.stop="removeDoor(di)" :title="i18n('Remove')"><v-icon small>close</v-icon></v-btn>
        </v-list-tile-action>
       </v-list-tile>
       <div v-if="d.type=='time'" class="scenes-clock-time">
        <v-text-field :label="i18n('Hour')" type="number" min="0" max="23" hide-details class="lms-search"
                      v-model="d.hour" @change="saveDoors"></v-text-field>
        <v-text-field :label="i18n('Minute')" type="number" min="0" max="59" hide-details class="lms-search"
                      v-model="d.minute" @change="saveDoors"></v-text-field>
       </div>
       <template v-if="d.type=='track'">
        <v-list-tile @click.stop="openDoorFieldMenu($event, d)">
         <v-list-tile-content>
          <v-list-tile-title>{{i18n('Field')}}</v-list-tile-title>
          <v-list-tile-sub-title class="ellipsis">{{trackFieldLabel(d.field)}}</v-list-tile-sub-title>
         </v-list-tile-content>
         <v-list-tile-action><v-icon>arrow_drop_down</v-icon></v-list-tile-action>
        </v-list-tile>
        <div class="scenes-clock-time">
         <v-text-field :label="i18n('Contains')" hide-details autocorrect="off" class="lms-search"
                       v-model="d.text" @change="saveDoors"></v-text-field>
        </div>
       </template>
       <v-list-tile @click.stop="openDoorSceneMenu($event, d)">
        <v-list-tile-content>
         <v-list-tile-title>{{i18n('Automation')}}</v-list-tile-title>
         <v-list-tile-sub-title class="ellipsis">{{sceneNameOf(d.scene)}}</v-list-tile-sub-title>
        </v-list-tile-content>
        <v-list-tile-action><v-icon>arrow_drop_down</v-icon></v-list-tile-action>
       </v-list-tile>
       <v-list-tile @click.stop="openDoorPlayerMenu($event, d)">
        <v-list-tile-content>
         <v-list-tile-title>{{i18n('Player')}}</v-list-tile-title>
         <v-list-tile-sub-title class="ellipsis">{{playerNameOf(d.player)}}</v-list-tile-sub-title>
        </v-list-tile-content>
        <v-list-tile-action><v-icon>arrow_drop_down</v-icon></v-list-tile-action>
       </v-list-tile>
       <v-divider></v-divider>
      </div>
      <v-list-tile class="scenes-section-add" @click.stop="addDoor">
       <v-list-tile-avatar><v-icon>add</v-icon></v-list-tile-avatar>
       <v-list-tile-title>{{i18n('Add')}}</v-list-tile-title>
      </v-list-tile>
     </v-list>
    </div>
    <div v-else-if="mode=='edit'" class="scenes-edit">
     <div class="scenes-name-row">
      <v-text-field :label="i18n('Name')" hide-details autocorrect="off" class="lms-search scenes-name"
                    v-model="edit.name" @change="saveEdit"></v-text-field>
      <v-btn v-if="edit.id" icon flat @click.stop="removeEdit" :title="i18n('Delete scene')"><v-icon>delete</v-icon></v-btn>
     </div>
     <div class="scenes-name-row">
      <v-text-field :label="i18n('Description')" hide-details autocorrect="off" class="lms-search"
                    v-model="edit.desc" @change="saveEdit"></v-text-field>
     </div>
     <lms-scenes-step-list :steps="edit.steps" :depth="0" :prefix="''" :scene-id="edit.id" :toggles="toggles"
                           :modules="modules" :players="players" :favorites="favorites" :lists="pickLists" :subs="subs"
                           @dirty="saveEdit" @add="openAdd" @field="onField" @reorder="reorderTop" @reset-toggle="resetToggle"></lms-scenes-step-list>
     <v-btn flat class="scenes-add-btn" @click.stop="openAdd({ list: edit.steps, depth: 0, ev: $event })"><v-icon class="btn-icon">add</v-icon>{{i18n('Add')}}</v-btn>
     <div v-if="hasIf" class="presets-editor-hint subtext">{{i18n('Each condition can be inverted or combined with AND / OR. The If true branch runs when the result is true.')}}</div>
     <div v-if="hasToggle" class="presets-editor-hint subtext">{{i18n('Each run plays one state, then switches to the other. The current state is kept after a restart. An optional name shares that state between automations.')}}</div>
     <div v-if="hasCall" class="presets-editor-hint subtext">{{i18n('Call is an http address: a webhook, or the command that turns an amplifier on. The chain continues after it. Wait holds the next step. {player}, {title}, {artist} and {album} are replaced in the address and the body.')}}</div>
    </div>
    <div v-else-if="mode=='pick'" class="scenes-edit">
     <div class="scenes-name-row">
      <v-text-field :label="i18n('Name')" hide-details autocorrect="off" class="lms-search scenes-name"
                    v-model="pick.name" @change="savePick"></v-text-field>
      <v-btn v-if="pick.id" icon flat @click.stop="removePick" :title="i18n('Delete')"><v-icon>delete</v-icon></v-btn>
     </div>
     <div class="scenes-name-row">
      <v-text-field :label="i18n('Reset after (min)')" type="number" min="0" max="10080" hide-details class="lms-search"
                    v-model="pick.reset" @change="savePick"></v-text-field>
     </div>
     <div class="presets-editor-hint subtext">{{i18n('0 keeps the place. A delay forgets it after that many minutes without a press.')}}</div>
     <div class="scenes-pick-items" ref="pickItems">
      <div v-for="(it, index) in pick.items" :key="it._uid" class="presets-editor-sort-row" :data-msk-index="index">
       <div class="scenes-step">
        <v-icon class="presets-editor-drag-handle scenes-pick-handle" :title="i18n('Drag to reorder')">drag_indicator</v-icon>
        <div class="presets-editor-pill" aria-hidden="true">{{index + 1}}</div>
        <div class="scenes-step-main">
         <div class="scenes-step-title ellipsis">{{favoriteName(it.id)}}</div>
        </div>
        <v-btn icon flat small @click.stop="removePickItem(index)" :title="i18n('Remove')"><v-icon small>close</v-icon></v-btn>
       </div>
      </div>
     </div>
     <v-btn flat class="scenes-add-btn" @click.stop="openPickAdd($event)"><v-icon class="btn-icon">add</v-icon>{{i18n('Add')}}</v-btn>
    </div>
   </v-card-text>
  </v-card>
 </v-dialog>
 <div v-if="menu.show && useContextSheet" class="msk-context-scrim scenes-editor-ctx-scrim" @click="ctxSheetClose()" @touchmove.prevent=""></div>
 <v-menu v-model="menu.show" :key="useContextSheet ? 'ctx-sheet' : 'ctx-pop'" :position-x="menu.x" :position-y="menu.y"
         absolute :close-on-content-click="false" :close-on-click="!useContextSheet"
         :content-class="menuContentClass">
  <div class="msk-ctx-chrome" v-if="useContextSheet && menu.show"
       @touchstart.passive="ctxSheetTouchStart"
       @pointerdown="ctxSheetTouchStart"
       @mousedown="ctxSheetTouchStart">
   <div class="msk-ctx-handle" aria-hidden="true"></div>
   <div class="msk-ctx-header">
    <div class="msk-ctx-meta">
     <div class="msk-ctx-title">{{menu.title}}</div>
    </div>
   </div>
  </div>
  <div :class="{'msk-ctx-body': useContextSheet}"
       @scroll.passive="ctxSheetOnBodyScroll"
       @touchstart.passive="ctxSheetBodyTouchStart"
       @touchmove="ctxSheetBodyTouchMove"
       @touchend="ctxSheetBodyTouchEnd"
       @touchcancel="ctxSheetBodyTouchEnd">
   <div v-if="menu.kind=='place'" class="scenes-place" @click.stop>
    <div class="presets-editor-hint subtext">{{i18n('The sun uses this position. An empty position takes the other branch.')}}</div>
    <v-text-field :label="i18n('Latitude')" hide-details class="lms-search" autocorrect="off"
                  v-model="sunLat" @change="saveDoors"></v-text-field>
    <v-text-field :label="i18n('Longitude')" hide-details class="lms-search" autocorrect="off"
                  v-model="sunLon" @change="saveDoors"></v-text-field>
   </div>
   <v-list v-else class="scenes-editor-menu-list" :two-line="menu.kind=='modules'">
    <template v-if="menu.kind=='modules'">
     <template v-for="(g, gi) in addGroups">
      <v-divider v-if="gi>0" :key="'mod-d-'+g.key"></v-divider>
      <v-subheader :key="'mod-h-'+g.key">{{g.name}}</v-subheader>
      <v-list-tile v-for="m in g.items" :key="m.id" @click.stop="appendModule(m)">
       <v-list-tile-content>
        <v-list-tile-title>{{m.title}}</v-list-tile-title>
        <v-list-tile-sub-title v-if="m.desc">{{m.desc}}</v-list-tile-sub-title>
       </v-list-tile-content>
      </v-list-tile>
     </template>
     <v-list-tile v-if="!addGroups.length" disabled>
      <v-list-tile-title>{{i18n('No options')}}</v-list-tile-title>
     </v-list-tile>
    </template>
    <template v-else-if="menu.kind=='create'">
     <v-list-tile @click.stop="createFromMenu('automation')">
      <v-list-tile-avatar><v-icon>account_tree</v-icon></v-list-tile-avatar>
      <v-list-tile-title>{{i18n('Automation')}}</v-list-tile-title>
     </v-list-tile>
     <v-list-tile @click.stop="createFromMenu('trigger')">
      <v-list-tile-avatar><v-icon>schedule</v-icon></v-list-tile-avatar>
      <v-list-tile-title>{{i18n('Trigger')}}</v-list-tile-title>
     </v-list-tile>
     <v-list-tile @click.stop="createFromMenu('list')">
      <v-list-tile-avatar><v-icon>queue_music</v-icon></v-list-tile-avatar>
      <v-list-tile-title>{{i18n('List')}}</v-list-tile-title>
     </v-list-tile>
    </template>
    <template v-else-if="menu.kind=='listActions'">
     <v-list-tile @click.stop="editListFromMenu">
      <v-list-tile-avatar><v-icon>edit</v-icon></v-list-tile-avatar>
      <v-list-tile-title>{{i18n('Edit')}}</v-list-tile-title>
     </v-list-tile>
     <v-list-tile @click.stop="renameListFromMenu">
      <v-list-tile-avatar><v-icon>text_fields</v-icon></v-list-tile-avatar>
      <v-list-tile-title>{{i18n('Rename')}}</v-list-tile-title>
     </v-list-tile>
     <v-list-tile @click.stop="deleteListFromMenu">
      <v-list-tile-avatar><v-icon>delete</v-icon></v-list-tile-avatar>
      <v-list-tile-title>{{i18n('Delete')}}</v-list-tile-title>
     </v-list-tile>
    </template>
    <template v-else-if="menu.kind=='actions'">
     <v-list-tile @click.stop="editFromMenu">
      <v-list-tile-avatar><v-icon>edit</v-icon></v-list-tile-avatar>
      <v-list-tile-title>{{i18n('Edit')}}</v-list-tile-title>
     </v-list-tile>
     <v-list-tile @click.stop="renameFromMenu">
      <v-list-tile-avatar><v-icon>text_fields</v-icon></v-list-tile-avatar>
      <v-list-tile-title>{{i18n('Rename')}}</v-list-tile-title>
     </v-list-tile>
     <v-list-tile @click.stop="deleteFromMenu">
      <v-list-tile-avatar><v-icon>delete</v-icon></v-list-tile-avatar>
      <v-list-tile-title>{{i18n('Delete')}}</v-list-tile-title>
     </v-list-tile>
    </template>
    <template v-else-if="menu.kind=='player'">
     <v-subheader>{{i18n('Players')}}</v-subheader>
     <v-list-tile v-for="p in realPlayers" :key="'pl-'+p.id" @click.stop="applyChoice(p.id)">
      <v-list-tile-content><v-list-tile-title>{{p.name}}</v-list-tile-title></v-list-tile-content>
      <v-list-tile-action v-if="isSelected(p.id)"><v-icon>check</v-icon></v-list-tile-action>
     </v-list-tile>
     <template v-if="menu.allowGroups && groupPlayers.length">
      <v-divider></v-divider>
      <v-subheader>{{i18n('Group Players')}}</v-subheader>
      <v-list-tile v-for="p in groupPlayers" :key="'pg-'+p.id" @click.stop="applyChoice(p.id)">
       <v-list-tile-content><v-list-tile-title>{{p.name}}</v-list-tile-title></v-list-tile-content>
       <v-list-tile-action v-if="isSelected(p.id)"><v-icon>check</v-icon></v-list-tile-action>
      </v-list-tile>
     </template>
     <v-list-tile v-if="!realPlayers.length && !(menu.allowGroups && groupPlayers.length)" disabled>
      <v-list-tile-title>{{i18n('No options')}}</v-list-tile-title>
     </v-list-tile>
    </template>
    <template v-else>
     <v-list-tile v-for="it in (menu.items || [])" :key="'opt-'+it.id" @click.stop="applyChoice(it.id)">
      <v-list-tile-content><v-list-tile-title>{{it.label}}</v-list-tile-title></v-list-tile-content>
      <v-list-tile-action v-if="isSelected(it.id)"><v-icon>check</v-icon></v-list-tile-action>
     </v-list-tile>
     <v-list-tile v-if="!(menu.items && menu.items.length)" disabled>
      <v-list-tile-title>{{i18n('No options')}}</v-list-tile-title>
     </v-list-tile>
    </template>
   </v-list>
  </div>
 </v-menu>
</div>
    `,
    data() {
        return {
            show: false,
            mode: 'list',
            unavailable: false,
            playerId: '',
            playerName: '',
            scenes: [],
            modules: [],
            players: [],
            favorites: [],
            subs: [],
            pickLists: [],
            toggles: {},
            pick: { id: '', name: '', reset: 0, items: [] },
            doors: [],
            sunLat: '',
            sunLon: '',
            edit: { id: '', name: '', desc: '', steps: [] },
            addTarget: null,
            menu: {
                show: false, x: 0, y: 0, kind: '', title: '', items: [],
                stepUid: '', fieldId: '', doorUid: '', sceneId: '', listId: '', ruleIndex: null, selected: '', allowGroups: false
            },
            _saveTimer: undefined,
            _pickSortable: undefined,
            _pickSave: null,
            _pickSaveAgain: false
        };
    },
    beforeDestroy() {
        this.destroyPickSortable();
    },
    watch: {
        'pick.items.length': function() {
            if (this.mode == 'pick') { this.$nextTick(this.initPickSortable); }
        }
    },
    computed: {
        desktopLayout() {
            return !!(this.$store && this.$store.state && this.$store.state.desktopLayout);
        },
        useContextSheet() {
            // Touch store deps so the Item menus pref applies immediately
            // (no reload) once contextMenuUseSheet is available, and still
            // honours the pref if the helper has not loaded yet.
            var desktop = this.$store && this.$store.state.desktopLayout;
            var style = this.$store && this.$store.state.mobileContextStyle;
            if (typeof contextMenuUseSheet==='function') {
                return contextMenuUseSheet(this);
            }
            if (desktop) { return false; }
            return style!=='menu';
        },
        realPlayers() {
            return this.players.filter(function(p) { return !p.group; });
        },
        groupPlayers() {
            return this.players.filter(function(p) { return p.group; });
        },
        doorTypes() {
            return [
                { id: 'play', label: this.i18n('Player starts') },
                { id: 'stop', label: this.i18n('Player stops') },
                { id: 'off', label: this.i18n('Player powers off') },
                { id: 'join', label: this.i18n('Player joins a group') },
                { id: 'leave', label: this.i18n('Player leaves a group') },
                { id: 'track', label: this.i18n('Current track matches') },
                { id: 'time', label: this.i18n('At a set time') }
            ];
        },
        menuContentClass() {
            let cls = this.useContextSheet
                ? 'msk-context-sheet scenes-editor-menu scenes-editor-menu-sheet'
                : 'msk-context-popover scenes-editor-menu';
            if (this.menu && this.menu.kind === 'modules') { cls += ' scenes-modules-menu'; }
            return cls;
        },
        title() {
            let t = this.i18n('Automations');
            if (this.mode == 'edit') {
                t = this.edit.name || this.i18n('Automation');
            } else if (this.mode == 'pick') {
                t = this.pick.name || this.i18n('List');
            }
            return this.playerName ? (t + (typeof SEPARATOR !== 'undefined' ? SEPARATOR : ' — ') + this.playerName) : t;
        },
        addGroups() {
            let order = ['Enchaînement', 'Lecture', 'Platine', 'Synchroniser', 'Transférer', 'Caisson', 'Autres'];
            let labels = {
                'Enchaînement': this.i18n('Flow'),
                'Lecture': this.i18n('Playback'),
                'Platine': this.i18n('Player'),
                'Synchroniser': this.i18n('Synchronize'),
                'Transférer': this.i18n('Transfer'),
                'Autres': this.i18n('Others')
            };
            let buckets = {};
            let nested = this.addTarget && this.addTarget.depth > 0;
            for (let i = 0; i < this.modules.length; i++) {
                let m = this.modules[i];
                if (nested && (m.id === 'if' || m.id === 'toggle' || (m.branches && m.branches.length))) { continue; }
                let g = m.group || 'Autres';
                if (!buckets[g]) { buckets[g] = []; }
                buckets[g].push(m);
            }
            let keys = order.filter(function(k) { return buckets[k] && buckets[k].length; });
            Object.keys(buckets).forEach(function(k) {
                if (keys.indexOf(k) < 0) { keys.push(k); }
            });
            return keys.map(function(k) {
                return { key: k, name: labels[k] || k, items: buckets[k] };
            });
        },
        hasCall() {
            return this._hasModule(this.edit && this.edit.steps, 'net.call');
        },
        hasIf() {
            return this._hasModule(this.edit && this.edit.steps, 'if');
        },
        hasToggle() {
            return this._hasModule(this.edit && this.edit.steps, 'toggle');
        }
    },
    mounted() {
        bus.$on('sceneseditor.open', function(playerId, playerName) {
            this.open(playerId, playerName);
        }.bind(this));
        bus.$on('closeDialog', function(dlg) {
            if (dlg === 'sceneseditor' && this.show) {
                this.close();
            }
        }.bind(this));
        bus.$on('esc', function() {
            if (!this.show) { return; }
            if (this.menu.show) {
                this.closeMenu(false);
                return;
            }
            this.back();
        }.bind(this));
    },
    methods: Object.assign({
        i18n(s) {
            return (typeof i18n === 'function') ? i18n(s) : s;
        },
        mouseDown(ev) {
            if (typeof toolbarMouseDown === 'function') {
                toolbarMouseDown(ev);
            }
        },
        open(playerId, playerName) {
            this.playerId = playerId || (this.$store.state.player && this.$store.state.player.id) || '';
            this.playerName = playerName || (this.$store.state.player && this.$store.state.player.name) || '';
            this.mode = 'list';
            this.addTarget = null;
            this.unavailable = false;
            this.show = true;
            this.reload();
        },
        close() {
            this.closeMenu(false);
            this.show = false;
        },
        back() {
            if (this.menu.show) {
                this.closeMenu(false);
                return;
            }
            if (this.mode == 'edit') {
                this.saveEditNow();
                this.mode = 'list';
                this.addTarget = null;
                this.reload();
                return;
            }
            if (this.mode == 'pick') {
                let self = this;
                this.savePickNow().then(function() {
                    self.destroyPickSortable();
                    self.mode = 'list';
                    self.reload();
                });
                return;
            }
            this.close();
        },
        _cmd(args) {
            return lmsCommand('', args).catch(function() { return null; });
        },
        // Sub names for the picker. No scan. The scene list does not wait for this.
        _loadBluetoothSubs() {
            var self = this;
            var nowMs = Date.now();
            if (self._btSubsAt && (nowMs - self._btSubsAt) < 60000 && self._btSubs) {
                self.subs = self._btSubs;
                return;
            }
            if (self._btSubsFlight) { return; }
            self._btSubsFlight = true;
            var req = (typeof lmsCommand === 'function')
                ? lmsCommand('', ['bluetooth', 'page', 'noscan:1'], 0, 3000)
                : Promise.resolve(null);
            req.then(function(resp) {
                self._btSubsFlight = false;
                var bt = resp && resp.data && resp.data.result;
                if (!bt || !bt.page) { return; }
                var page = null;
                try { page = JSON.parse(bt.page); } catch (e) { return; }
                var cards = (page && page.cards) || [];
                var subs = cards.filter(function(card) {
                    return card && card.role === 'subwoofer' && card.id;
                }).map(function(card) {
                    return { id: card.id, name: card.name || card.id };
                });
                self._btSubs = subs;
                self._btSubsAt = Date.now();
                self.subs = subs;
            }).catch(function() {
                self._btSubsFlight = false;
            });
        },
        reload() {
            let self = this;
            Promise.all([
                this._cmd(['scenes', 'items', 0, 100]),
                this._cmd(['scenes', 'modules', 0, 100]),
                this._cmd(['scenes', 'players', 0, 100]),
                this._cmd(['scenes', 'favorites', 0, 500]),
                this._cmd(['scenes', 'doors']),
                this._cmd(['scenes', 'clocks']),
                this._cmd(['scenes', 'lists', 0, 100]),
                this._cmd(['scenes', 'toggles', 0, 100])
            ]).then(function(all) {
                if (!all[0]) {
                    self.unavailable = true;
                    self.scenes = [];
                    return;
                }
                self.unavailable = false;
                self.scenes = self._loop(all[0]).map(function(row) {
                    let scene = { id: row.id, name: row.name, steps: [] };
                    if (row.payload) {
                        try { scene = JSON.parse(row.payload); } catch (e) {}
                    }
                    return scene;
                });
                self.modules = all[1] ? self._loop(all[1]).map(function(row) {
                    let params = [];
                    try { params = JSON.parse(row.params || '[]'); } catch (e) {}
                    let branches = [];
                    try { branches = JSON.parse(row.branches || '[]'); } catch (eBr) {}
                    return { id: row.id, title: row.title, group: row.group, desc: row.desc || '', params: params, branches: branches };
                }) : [];
                self.players = all[2] ? self._loop(all[2]).map(function(row) {
                    let g = row.group;
                    return { id: row.id, name: row.name, group: g === 1 || g === '1' || g === true };
                }) : [];
                self.favorites = all[3] ? self._loop(all[3]).map(function(row) {
                    return { id: row.id, name: row.name };
                }) : [];
                self._loadBluetoothSubs();
                self.pickLists = all[6] ? self._loop(all[6]).map(function(row) {
                    let list = { id: row.id, name: row.name || '', reset: parseInt(row.reset, 10) || 0, items: [] };
                    if (row.payload) {
                        try { list = JSON.parse(row.payload); } catch (e) {}
                    }
                    list.reset = parseInt(list.reset, 10) || 0;
                    list.items = list.items || [];
                    return list;
                }) : [];
                self._loadDoors(all[4], all[5]);
                self._loadToggles(all[7]);
            }).catch(function() {
                self.unavailable = true;
                self.scenes = [];
            });
        },
        _loadDoors(doorsRes, clocksRes) {
            let result = doorsRes && doorsRes.data && doorsRes.data.result;
            if (result && (result.item_loop || result.loop_loop || result.count === 0 || result.lat != null || result.lon != null)) {
                let rows = (result.item_loop || result.loop_loop) || [];
                this.doors = rows.map(function(row, i) { return this._doorRow(row, i); }.bind(this));
                this.sunLat = result.lat != null ? String(result.lat) : '';
                this.sunLon = result.lon != null ? String(result.lon) : '';
                return;
            }
            let clocks = this._loop(clocksRes);
            this.doors = clocks.map(function(row, i) {
                row.type = 'time';
                return this._doorRow(row, i);
            }.bind(this));
        },
        _doorRow(row, i) {
            return {
                _uid: 'dr-' + (row.id || i) + '-' + (row.type || 'time'),
                id: row.id || '',
                type: row.type || 'time',
                hour: parseInt(row.hour, 10) || 0,
                minute: parseInt(row.minute, 10) || 0,
                scene: row.scene || '',
                player: row.player || '',
                field: row.field || 'title',
                text: row.text || ''
            };
        },
        _loop(res) {
            let r = res && res.data && res.data.result;
            return (r && (r.item_loop || r.loop_loop)) || [];
        },
        _hasModule(steps, id) {
            let list = steps || [];
            for (let i = 0; i < list.length; i++) {
                if (list[i].module === id) { return true; }
                if (this._isBranchModule(list[i].module)) {
                    let defs = this._branchIds(list[i]);
                    for (let b = 0; b < defs.length; b++) {
                        if (this._hasModule(list[i][defs[b]], id)) { return true; }
                    }
                }
            }
            return false;
        },
        moduleById(id) {
            for (let i = 0; i < this.modules.length; i++) {
                if (this.modules[i].id === id) { return this.modules[i]; }
            }
            return null;
        },
        moduleTitle(id) {
            let m = this.moduleById(id);
            return m ? m.title : id;
        },
        playerNameOf(id) {
            if (!id) { return '—'; }
            for (let i = 0; i < this.players.length; i++) {
                if (this.players[i].id === id) { return this.players[i].name; }
            }
            return id;
        },
        sceneById(id) {
            for (let i = 0; i < this.scenes.length; i++) {
                if (this.scenes[i].id === id) { return this.scenes[i]; }
            }
            return null;
        },
        sceneNameOf(id) {
            if (!id) { return '—'; }
            let s = this.sceneById(id);
            return s ? s.name : id;
        },
        doorLabel(type) {
            let types = this.doorTypes;
            for (let i = 0; i < types.length; i++) {
                if (types[i].id === type) { return types[i].label; }
            }
            return type || '—';
        },
        trackFields() {
            return [
                { id: 'title', label: this.i18n('Title') },
                { id: 'artist', label: this.i18n('Artist') },
                { id: 'genre', label: this.i18n('Genre') },
                { id: 'playlist', label: this.i18n('Current playlist') }
            ];
        },
        trackFieldLabel(field) {
            let fields = this.trackFields;
            for (let i = 0; i < fields.length; i++) {
                if (fields[i].id === field) { return fields[i].label; }
            }
            return this.i18n('Title');
        },
        doorWhenLabel(door) {
            if (!door) { return '—'; }
            if (door.type !== 'track') { return this.doorLabel(door.type); }
            let text = (door.text || '').trim();
            if (!text) { return this.i18n('Current track matches'); }
            return this.i18n('%1 contains "%2"', this.trackFieldLabel(door.field), text);
        },
        isSelected(id) {
            return String(id) === String(this.menu && this.menu.selected != null ? this.menu.selected : '');
        },
        menuAnchor(ev) {
            let btn = ev && (ev.currentTarget || ev.target);
            let rect = (btn && btn.getBoundingClientRect) ? btn.getBoundingClientRect() : null;
            if (rect && (rect.width || rect.height)) {
                return { x: Math.round(rect.left), y: Math.round(rect.bottom) };
            }
            if (typeof browseMenuCoords === 'function') { return browseMenuCoords(ev); }
            return { x: (ev && ev.clientX) || 0, y: (ev && ev.clientY) || 0 };
        },
        openContextMenu(ev, spec) {
            spec = spec || {};
            let pos = this.menuAnchor(ev);
            let sheet = !!this.useContextSheet;
            this.menu = {
                show: true,
                x: sheet ? 0 : (pos.x || 0),
                y: sheet ? (window.innerHeight || document.documentElement.clientHeight || 800) : (pos.y || 0),
                kind: spec.kind || 'choice',
                title: spec.title || '',
                items: spec.items || [],
                stepUid: spec.stepUid || '',
                fieldId: spec.fieldId || '',
                doorUid: spec.doorUid || '',
                sceneId: spec.sceneId || '',
                listId: spec.listId || '',
                selected: spec.selected != null ? spec.selected : '',
                ruleIndex: spec.ruleIndex != null ? spec.ruleIndex : null,
                allowGroups: !!spec.allowGroups
            };
            this.$nextTick(function() {
                if (sheet && typeof this.ctxSheetPrepareOpen === 'function') {
                    try { this.ctxSheetPrepareOpen(); } catch (e) {}
                } else if (typeof mskLiftContextMenu === 'function') {
                    mskLiftContextMenu(pos.x, pos.y);
                }
                this.pinScenesMenu();
            }.bind(this));
        },
        pinScenesMenu() {
            let pin = function() {
                let el = document.querySelector('.v-menu__content.scenes-editor-menu.menuable__content__active');
                if (!el) { return; }
                el.style.setProperty('z-index', '2147482200', 'important');
                el.style.setProperty('position', 'fixed', 'important');
            };
            pin();
            setTimeout(pin, 40);
            setTimeout(pin, 140);
        },
        closeMenu(animated) {
            if (animated && this.useContextSheet && this.menu && this.menu.show && typeof this.ctxSheetClose === 'function') {
                this.ctxSheetClose();
                return;
            }
            if (this.menu) { this.menu.show = false; }
            if (typeof this.ctxSheetResetStyles === 'function') {
                try { this.ctxSheetResetStyles(); } catch (e) {}
            }
        },
        openSunMenu(ev) {
            this.openContextMenu(ev, {
                kind: 'place',
                title: this.i18n('Sun position')
            });
        },
        openSceneMenu(scene, ev) {
            if (!scene) { return; }
            this.openContextMenu(ev, {
                kind: 'actions',
                title: scene.name || this.i18n('Automation'),
                sceneId: scene.id
            });
        },
        onField(payload) {
            if (!payload) { return; }
            this.openFieldMenu(payload.ev, payload.step, payload.field, payload.ruleIndex, payload.items, payload.selected);
        },
        _isBranchModule(id) {
            if (id === 'if' || id === 'toggle') { return true; }
            let m = this.moduleById(id);
            return !!(m && m.branches && m.branches.length);
        },
        _branchIds(step) {
            let m = step && this.moduleById(step.module);
            if (m && m.branches && m.branches.length) {
                return m.branches.map(function(b) { return b.id; });
            }
            return ['then', 'else'];
        },
        _loadToggles(res) {
            let map = {};
            this._loop(res).forEach(function(row) {
                if (row && row.key) { map[row.key] = row.state === 'B' ? 'B' : 'A'; }
            });
            this.toggles = map;
        },
        resetToggle(key) {
            let self = this;
            if (!key) { return; }
            lmsCommand('', ['scenes', 'toggle', 'key:' + key, 'reset:1']).then(function() {
                return self._cmd(['scenes', 'toggles', 0, 100]);
            }).then(function(res) {
                self._loadToggles(res);
            }).catch(function() {});
        },
        openFieldMenu(ev, step, field, ruleIndex, choiceItems, selectedHint) {
            if (!step || !field) { return; }
            if (!step.params) { this.$set(step, 'params', {}); }
            let selected = selectedHint != null ? selectedHint : (step.params[field.id] != null ? step.params[field.id] : '');
            if (ruleIndex != null && step.params.rules && step.params.rules[ruleIndex] && selectedHint == null) {
                selected = step.params.rules[ruleIndex][field.id] != null ? step.params.rules[ruleIndex][field.id] : '';
            }
            if (field.type === 'player') {
                this.openContextMenu(ev, {
                    kind: 'player',
                    title: field.label || this.i18n('Player'),
                    stepUid: step._uid,
                    fieldId: field.id,
                    ruleIndex: ruleIndex != null ? ruleIndex : null,
                    selected: selected,
                    allowGroups: step.module === 'transfer.to' || step.module === 'transfer.from' || step.module === 'sync.with' || field.id === 'other'
                });
                return;
            }
            let items = (choiceItems && choiceItems.length) ? choiceItems : this.optionsFor(field).map(function(opt) {
                return { id: opt.id, label: opt.label };
            });
            this.openContextMenu(ev, {
                kind: 'choice',
                title: field.label || '',
                stepUid: step._uid,
                fieldId: field.id,
                ruleIndex: ruleIndex != null ? ruleIndex : null,
                selected: selected,
                items: items
            });
        },
        optionsFor(field) {
            if (!field) { return []; }
            if (field.type === 'favorite') {
                return this.favorites.map(function(f) { return { id: f.id, label: f.name }; });
            }
            if (field.type === 'list') {
                return this.pickLists.map(function(row) { return { id: row.id, label: row.name }; });
            }
            if (field.type === 'sub') {
                return (this.subs || []).map(function(row) { return { id: row.id, label: row.name }; });
            }
            return field.values || [];
        },
        openDoorTypeMenu(ev, door) {
            this.openContextMenu(ev, {
                kind: 'choice',
                title: this.i18n('When'),
                doorUid: door._uid,
                fieldId: 'type',
                selected: door.type || '',
                items: this.doorTypes
            });
        },
        openDoorSceneMenu(ev, door) {
            let items = this.scenes.map(function(s) { return { id: s.id, label: s.name }; });
            this.openContextMenu(ev, {
                kind: 'choice',
                title: this.i18n('Automation'),
                doorUid: door._uid,
                fieldId: 'scene',
                selected: door.scene || '',
                items: items
            });
        },
        openDoorFieldMenu(ev, door) {
            this.openContextMenu(ev, {
                kind: 'choice',
                title: this.i18n('Field'),
                doorUid: door._uid,
                fieldId: 'field',
                selected: door.field || 'title',
                items: this.trackFields
            });
        },
        openDoorPlayerMenu(ev, door) {
            this.openContextMenu(ev, {
                kind: 'player',
                title: this.i18n('Player'),
                doorUid: door._uid,
                fieldId: 'player',
                selected: door.player || '',
                allowGroups: false
            });
        },
        _findStep(steps, uid) {
            let list = steps || [];
            for (let i = 0; i < list.length; i++) {
                if (list[i]._uid === uid) { return list[i]; }
                if (this._isBranchModule(list[i].module)) {
                    let defs = this._branchIds(list[i]);
                    for (let b = 0; b < defs.length; b++) {
                        let hit = this._findStep(list[i][defs[b]], uid);
                        if (hit) { return hit; }
                    }
                }
            }
            return null;
        },
        applyChoice(id) {
            let menu = this.menu || {};
            if (menu.kind === 'pickadd') {
                if (!this.pick.items) { this.$set(this.pick, 'items', []); }
                if (this.pick.items.length >= 40) {
                    this.closeMenu(true);
                    return;
                }
                this.pick.items.push({ _uid: 'pi-' + Date.now() + '-' + this.pick.items.length, id: id });
                this.closeMenu(true);
                this.savePick();
                return;
            }
            let fieldId = menu.fieldId || 'player';
            if (menu.doorUid) {
                for (let i = 0; i < this.doors.length; i++) {
                    if (this.doors[i]._uid === menu.doorUid) {
                        this.$set(this.doors[i], fieldId, id);
                        break;
                    }
                }
                this.closeMenu(true);
                this.saveDoors();
                return;
            }
            let step = this._findStep(this.edit && this.edit.steps, menu.stepUid);
            if (step) {
                if (!step.params) { this.$set(step, 'params', {}); }
                if (menu.ruleIndex != null && Array.isArray(step.params.rules) && step.params.rules[menu.ruleIndex]) {
                    this.$set(step.params.rules[menu.ruleIndex], fieldId, id);
                } else {
                    this.$set(step.params, fieldId, id);
                }
            }
            this.closeMenu(true);
            this.saveEdit();
        },
        editFromMenu() {
            let scene = this.sceneById(this.menu.sceneId);
            this.closeMenu(false);
            if (scene) { this.editScene(scene); }
        },
        renameFromMenu() {
            let scene = this.sceneById(this.menu.sceneId);
            let current = scene ? (scene.name || '') : '';
            this.closeMenu(false);
            if (!scene || typeof promptForText !== 'function') { return; }
            let self = this;
            promptForText(this.i18n('Rename'), this.i18n('Name'), current, this.i18n('Rename')).then(function(resp) {
                if (!resp || !resp.ok) { return; }
                let name = (resp.value || '').trim();
                if (!name) { return; }
                self.saveScenePayload({ id: scene.id, name: name, desc: scene.desc || '', steps: scene.steps || [] });
            });
        },
        deleteFromMenu() {
            let id = this.menu.sceneId;
            this.closeMenu(false);
            if (!id || typeof confirm !== 'function') { return; }
            let self = this;
            confirm(this.i18n('Delete this scene?'), this.i18n('Delete'), this.i18n('Cancel')).then(function(ok) {
                if (!ok) { return; }
                self.deleteScene(id);
            });
        },
        sceneSummary(s) {
            let steps = s.steps || [];
            if (!steps.length) { return ''; }
            let self = this;
            return steps.map(function(step) { return self.moduleTitle(step.module); }).join(' · ');
        },
        entryLine(s) {
            let desc = (s && s.desc) ? String(s.desc).trim() : '';
            if (desc) { return desc; }
            return this.sceneSummary(s);
        },
        openCreateMenu(ev) {
            this.openContextMenu(ev, { kind: 'create', title: this.i18n('Add') });
        },
        createFromMenu(which) {
            this.closeMenu(false);
            if (which === 'trigger') { this.addDoor(); return; }
            if (which === 'list') { this.createPick(); return; }
            this.createScene();
        },
        listById(id) {
            for (let i = 0; i < this.pickLists.length; i++) {
                if (this.pickLists[i].id === id) { return this.pickLists[i]; }
            }
            return null;
        },
        listLine(row) {
            let n = (row && row.items) ? row.items.length : 0;
            let word = this.i18n(n === 1 ? 'List favorite' : 'List favorites');
            let text = n + ' ' + word;
            let reset = parseInt(row && row.reset, 10) || 0;
            if (reset > 0) { text += ' · ' + reset + ' min'; }
            return text;
        },
        favoriteName(id) {
            if (!id) { return '—'; }
            for (let i = 0; i < this.favorites.length; i++) {
                if (String(this.favorites[i].id) === String(id)) { return this.favorites[i].name; }
            }
            return id;
        },
        openListMenu(row, ev) {
            if (!row) { return; }
            this.openContextMenu(ev, {
                kind: 'listActions',
                title: row.name || this.i18n('List'),
                listId: row.id
            });
        },
        editListFromMenu() {
            let row = this.listById(this.menu.listId);
            this.closeMenu(false);
            if (row) { this.editPick(row); }
        },
        renameListFromMenu() {
            let row = this.listById(this.menu.listId);
            let current = row ? (row.name || '') : '';
            this.closeMenu(false);
            if (!row || typeof promptForText !== 'function') { return; }
            let self = this;
            promptForText(this.i18n('Rename'), this.i18n('Name'), current, this.i18n('Rename')).then(function(resp) {
                if (!resp || !resp.ok) { return; }
                let name = (resp.value || '').trim();
                if (!name) { return; }
                self.savePickPayload({ id: row.id, name: name, reset: row.reset || 0, items: row.items || [] });
            });
        },
        deleteListFromMenu() {
            let id = this.menu.listId;
            this.closeMenu(false);
            if (!id || typeof confirm !== 'function') { return; }
            let self = this;
            confirm(this.i18n('Delete this list?'), this.i18n('Delete'), this.i18n('Cancel')).then(function(ok) {
                if (!ok) { return; }
                self.deletePick(id);
            });
        },
        createPick() {
            this.closeMenu(false);
            this.pick = { id: '', name: '', reset: 0, items: [] };
            this.mode = 'pick';
            this.$nextTick(this.initPickSortable);
        },
        editPick(row) {
            if (!row) { return; }
            let items = (row.items || []).map(function(id, i) {
                return { _uid: 'pi-' + row.id + '-' + i, id: id };
            });
            this.pick = { id: row.id || '', name: row.name || '', reset: parseInt(row.reset, 10) || 0, items: items };
            this.mode = 'pick';
            this.$nextTick(this.initPickSortable);
        },
        destroyPickSortable() {
            if (typeof mskSortableDestroy === 'function') {
                mskSortableDestroy(this._pickSortable);
            }
            this._pickSortable = undefined;
        },
        initPickSortable() {
            this.destroyPickSortable();
            if (this.mode != 'pick' || !this.pick.items || this.pick.items.length < 2) { return; }
            let el = this.$refs.pickItems;
            if (!el || typeof mskSortableCreate !== 'function') { return; }
            this._pickSortable = mskSortableCreate(el, {
                draggable: '> .presets-editor-sort-row',
                handle: '.scenes-pick-handle',
                group: { name: 'scenes-pick', pull: false, put: false },
                forceFallback: true,
                onEnd: function(evt) {
                    if (!evt || evt.oldIndex === evt.newIndex || evt.oldIndex == null || evt.newIndex == null) {
                        return;
                    }
                    let items = this.pick.items.slice();
                    let moved = items.splice(evt.oldIndex, 1)[0];
                    items.splice(evt.newIndex, 0, moved);
                    this.pick.items = items;
                    this.savePick();
                    this.$nextTick(this.initPickSortable);
                }.bind(this)
            });
        },
        openPickAdd(ev) {
            this.openContextMenu(ev, {
                kind: 'pickadd',
                title: this.i18n('Favorite'),
                items: this.favorites.map(function(f) { return { id: f.id, label: f.name }; })
            });
        },
        removePickItem(index) {
            this.pick.items.splice(index, 1);
            this.savePick();
        },
        removePick() {
            let id = this.pick && this.pick.id;
            if (!id) {
                this.destroyPickSortable();
                this.mode = 'list';
                return;
            }
            if (typeof confirm !== 'function') {
                this.deletePick(id);
                return;
            }
            let self = this;
            confirm(this.i18n('Delete this list?'), this.i18n('Delete'), this.i18n('Cancel')).then(function(ok) {
                if (ok) { self.deletePick(id); }
            });
        },
        savePick() {
            this.savePickNow();
        },
        savePickNow() {
            if (this._pickSave) {
                this._pickSaveAgain = true;
                return this._pickSave;
            }
            if (this.mode != 'pick') { return Promise.resolve(); }
            let self = this;
            let payload = {
                id: this.pick.id || '',
                name: (this.pick.name || '').trim(),
                reset: parseInt(this.pick.reset, 10) || 0,
                items: (this.pick.items || []).map(function(it) { return it.id; })
            };
            if (!payload.id && !payload.name && !payload.items.length && payload.reset === 0) {
                return Promise.resolve();
            }
            this._pickSave = lmsCommand('', ['scenes', 'lists', 'save', 'payload:' + JSON.stringify(payload)]).then(function(resp) {
                let result = resp && resp.data && resp.data.result;
                if (result && result.id && self.pick) { self.pick.id = result.id; }
            }).then(function() {
                self._pickSave = null;
                if (self._pickSaveAgain) {
                    self._pickSaveAgain = false;
                    return self.savePickNow();
                }
            }, function() {
                self._pickSave = null;
                self._pickSaveAgain = false;
                bus.$emit('showError', undefined, self.i18n('Failed to save'));
            });
            return this._pickSave;
        },
        savePickPayload(row) {
            let self = this;
            lmsCommand('', ['scenes', 'lists', 'save', 'payload:' + JSON.stringify({
                id: row.id || '',
                name: row.name || '',
                reset: parseInt(row.reset, 10) || 0,
                items: row.items || []
            })]).then(function() {
                self.reload();
            }).catch(function() {
                bus.$emit('showError', undefined, self.i18n('Failed to save'));
            });
        },
        deletePick(id) {
            let self = this;
            lmsCommand('', ['scenes', 'lists', 'delete', 'id:' + id]).then(function() {
                if (self.pick && self.pick.id === id) {
                    self.destroyPickSortable();
                    self.mode = 'list';
                }
                self.reload();
            });
        },
        createScene() {
            this.closeMenu(false);
            this.edit = { id: '', name: '', desc: '', steps: [] };
            this.mode = 'edit';
            this.addTarget = null;
        },
        hydrateStep(step, i) {
            let row = {
                _uid: 'st-' + i + '-' + (step.module || 'x') + '-' + Math.random().toString(36).slice(2, 7),
                module: step.module,
                params: Object.assign({}, step.params || {})
            };
            if (this._isBranchModule(step.module)) {
                let self = this;
                let ids = this._branchIds(row);
                ids.forEach(function(bid) {
                    row[bid] = (step[bid] || []).map(function(s, n) { return self.hydrateStep(s, n); });
                });
            }
            return row;
        },
        editScene(s) {
            let self = this;
            let steps = (s.steps || []).map(function(step, i) { return self.hydrateStep(step, i); });
            this.edit = { id: s.id || '', name: s.name || '', desc: s.desc || '', steps: steps };
            this.mode = 'edit';
            this.addTarget = null;
        },
        packStep(step) {
            let out = { module: step.module, params: Object.assign({}, step.params || {}) };
            if (this._isBranchModule(step.module)) {
                let self = this;
                this._branchIds(step).forEach(function(bid) {
                    out[bid] = (step[bid] || []).map(function(s) { return self.packStep(s); });
                });
            }
            return out;
        },
        newStep(m) {
            let params = {};
            (m.params || []).forEach(function(field) {
                if (field.type === 'enum' && field.values && field.values.length) {
                    params[field.id] = field.values[0].id;
                } else if (field.type === 'number') {
                    if (field.id === 'cap') { params[field.id] = 100; }
                    else if (field.id === 'minutes') { params[field.id] = 30; }
                    else if (field.id === 'seconds') { params[field.id] = 5; }
                    else { params[field.id] = 0; }
                } else if (field.type === 'list' && this.pickLists && this.pickLists.length) {
                    params[field.id] = this.pickLists[0].id;
                } else if (field.id === 'method') {
                    params[field.id] = 'GET';
                } else if (field.id === 'text') {
                    params[field.id] = 'Prête';
                } else {
                    params[field.id] = '';
                }
            });
            let row = {
                _uid: 'st-' + Date.now() + '-' + m.id,
                module: m.id,
                params: params
            };
            if (m.id === 'if' || m.id === 'toggle' || (m.branches && m.branches.length)) {
                let ids = (m.branches && m.branches.length) ? m.branches.map(function(b) { return b.id; }) : ['then', 'else'];
                ids.forEach(function(bid) { row[bid] = []; });
            }
            if (m.id === 'if') {
                row.params.join = row.params.join || 'and';
                row.params.rules = [{ cond: row.params.cond || 'sun.down', not: '0', from: '22:00', to: '07:00', days: '', state: 'play', cmp: 'above', value: '20', field: 'title', text: '', source: 'spotify', other: '', key: '', device: '', mode: 'music', player: '' }];
            }
            return row;
        },
        openAdd(target) {
            target = target || { list: this.edit.steps, depth: 0 };
            if (!target.list) { target.list = this.edit.steps; }
            if (this.menu.show && this.menu.kind === 'modules' && this.addTarget && this.addTarget.list === target.list) {
                this.closeMenu(true);
                return;
            }
            this.addTarget = target;
            this.openContextMenu(target.ev, { kind: 'modules', title: this.i18n('Add') });
        },
        appendModule(m) {
            let step = this.newStep(m);
            let list = (this.addTarget && this.addTarget.list) || this.edit.steps;
            list.push(step);
            this.closeMenu(true);
            this.saveEdit();
        },
        reorderTop(steps) {
            this.edit.steps = steps || [];
            this.saveEdit();
        },
        saveEdit() {
            if (this._saveTimer) { clearTimeout(this._saveTimer); }
            this._saveTimer = setTimeout(function() { this.saveEditNow(); }.bind(this), 400);
        },
        saveEditNow() {
            if (this._saveTimer) {
                clearTimeout(this._saveTimer);
                this._saveTimer = undefined;
            }
            if (this.mode != 'edit') { return; }
            let name = (this.edit.name || '').trim();
            if (!name || !this.edit.steps.length) { return; }
            let self = this;
            this.saveScenePayload({
                id: this.edit.id || '',
                name: name,
                desc: (this.edit.desc || '').trim(),
                steps: this.edit.steps.map(function(step) { return self.packStep(step); })
            }, true);
        },
        saveScenePayload(scene, keepId) {
            let self = this;
            let payload = {
                id: scene.id || '',
                name: scene.name,
                desc: scene.desc || '',
                steps: (scene.steps || []).map(function(step) { return self.packStep(step); })
            };
            lmsCommand('', ['scenes', 'save', 'payload:' + JSON.stringify(payload)]).then(function(res) {
                let id = res && res.data && res.data.result && res.data.result.id;
                if (keepId && id) { self.edit.id = id; }
                if (!keepId) { self.reload(); }
            }).catch(function() {
                bus.$emit('showError', undefined, self.i18n('Failed to save'));
            });
        },
        deleteScene(id) {
            let self = this;
            lmsCommand('', ['scenes', 'delete', 'id:' + id]).then(function() {
                if (self.edit && self.edit.id === id) {
                    self.mode = 'list';
                    self.addTarget = null;
                }
                self.reload();
            });
        },
        removeEdit() {
            let id = this.edit.id;
            if (!id) {
                this.mode = 'list';
                this.addTarget = null;
                return;
            }
            if (typeof confirm !== 'function') {
                this.deleteScene(id);
                return;
            }
            let self = this;
            confirm(this.i18n('Delete this scene?'), this.i18n('Delete'), this.i18n('Cancel')).then(function(ok) {
                if (ok) { self.deleteScene(id); }
            });
        },
        tryScene() {
            this.saveEditNow();
            if (this.edit.id) { this.tryId(this.edit.id); }
        },
        tryId(id) {
            if (!id || !this.playerId) { return; }
            lmsCommand(this.playerId, ['scenes', 'run', id]).catch(function() {
                bus.$emit('showError', undefined, i18n('Failed to save'));
            });
        },
        addDoor() {
            this.doors.push({
                _uid: 'dr-new-' + Date.now(),
                id: '',
                type: 'play',
                hour: 23,
                minute: 0,
                scene: (this.scenes[0] && this.scenes[0].id) || '',
                player: this.playerId || '',
                field: 'title',
                text: ''
            });
            this.saveDoors();
        },
        removeDoor(index) {
            this.doors.splice(index, 1);
            this.saveDoors();
        },
        saveDoors() {
            let payload = {
                lat: this.sunLat == null ? '' : String(this.sunLat),
                lon: this.sunLon == null ? '' : String(this.sunLon),
                doors: this.doors.filter(function(d) { return d.scene; }).map(function(d) {
                    let hour = parseInt(d.hour, 10);
                    let minute = parseInt(d.minute, 10);
                    if (isNaN(hour) || hour < 0) { hour = 0; }
                    if (hour > 23) { hour = 23; }
                    if (isNaN(minute) || minute < 0) { minute = 0; }
                    if (minute > 59) { minute = 59; }
                    return {
                        id: d.id || '',
                        type: d.type || 'play',
                        hour: hour,
                        minute: minute,
                        scene: d.scene,
                        player: d.player || '',
                        field: d.field || 'title',
                        text: d.text || ''
                    };
                })
            };
            let self = this;
            lmsCommand('', ['scenes', 'doors', 'set', 'payload:' + JSON.stringify(payload)]).catch(function() {
                bus.$emit('showError', undefined, self.i18n('Failed to save'));
            });
        }
    }, typeof contextSheetMethods !== 'undefined' ? contextSheetMethods : {}),
    watch: {
        show(val) {
            this.$store.commit('dialogOpen', { name: 'sceneseditor', shown: val });
            if (!val) {
                this.closeMenu(false);
            }
        },
        'menu.show'(val) {
            if (val && this.useContextSheet && typeof this.ctxSheetPrepareOpen === 'function') {
                this.ctxSheetPrepareOpen();
            } else if (!val && typeof this.ctxSheetResetStyles === 'function') {
                this.ctxSheetResetStyles();
            }
        }
    }
});
