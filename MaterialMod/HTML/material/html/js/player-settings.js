/**
 * LMS-Material
 *
 * Copyright (c) 2018-2026 Craig Drummond <craig.p.drummond@gmail.com>
 * MIT license.
 */
'use strict';

var DAYS_OF_WEEK = ['Sun', 'Mon', 'Tues', 'Weds', 'Thurs', 'Fri', 'Sat'];
const CURRENT_PLAYLIST = 'CURRENT_PLAYLIST'

Vue.component('lms-player-settings', {
    template: `
<div>
 <v-dialog v-model="show" v-if="show" persistent no-click-animation scrollable fullscreen>
  <v-card>
   <v-card-title class="settings-title">
    <v-toolbar app-data class="dialog-toolbar" @mousedown="mouseDown" id="playersettings-toolbar">
     <lms-windowcontrols v-if="queryParams.nativeTitlebar && queryParams.tbarBtnsPos=='l'"></lms-windowcontrols>
     <div class="drag-area-left"></div>
     <v-btn v-if="IS_IOS" flat icon @click="close(false)" :title="ttShortcutStr(i18n('Go back'), 'esc')"><v-icon>{{BACK_ICON}}</v-icon></v-btn>
     <v-btn v-else flat icon v-longpress:stop="close" :title="ttShortcutStr(i18n('Go back'), 'esc')"><v-icon>{{BACK_ICON}}</v-icon></v-btn>
     <v-btn v-if="showHome && homeButton" flat icon @click="goHome" :title="ttShortcutStr(i18n('Go home'), 'home')"><v-icon>home</v-icon></v-btn>
     <v-toolbar-title v-if="numPlayers>1" @click="openPlayerMenu" class="pointer">{{TB_PLAYER_SETTINGS.title+SEPARATOR+playerName}} <v-icon>arrow_drop_down</v-icon></v-toolbar-title>
     <v-toolbar-title v-else>{{TB_PLAYER_SETTINGS.title+SEPARATOR+playerName}}</v-toolbar-title>
     <v-spacer class="drag-area"></v-spacer>
     <v-menu bottom left v-model="showMenu" v-if="customActions && customActions.length>0">
      <v-btn icon slot="activator"><v-icon>more_vert</v-icon></v-btn>
      <v-list>
       <template v-for="(action, index) in customActions">
        <v-list-tile role="menuitem" @click="doCustomAction(action, {id:playerId, name:playerName})">
         <v-list-tile-avatar><v-icon v-if="action.icon">{{action.icon}}</v-icon><img v-else-if="action.svg" class="svg-img" :src="action.svg | svgIcon(darkUi)"></img></v-list-tile-avatar>
         <v-list-tile-content><v-list-tile-title>{{action.title}}</v-list-tile-title></v-list-tile-content>
        </v-list-tile>
       </template>
      </v-list>
     </v-menu>
     <div class="drag-area-right"></div>
     <lms-windowcontrols v-if="queryParams.nativeTitlebar && queryParams.tbarBtnsPos=='r'"></lms-windowcontrols>
    </v-toolbar>
   </v-card-title>

  <v-card-text id="player-settings">
   <v-list two-line subheader class="settings-list">
    <v-header class="dialog-section-header" v-if="unlockAll">{{i18n('General')}}</v-header>
    <v-list-tile v-if="unlockAll">
     <v-list-tile-content>
      <v-text-field clearable autocorrect="off" :label="i18n('Name')" v-model="playerName" class="lms-search msk-settings-field"></v-text-field>
     </v-list-tile-content>
     <v-list-tile-action><v-btn icon flat @click="setIcon($event)" style="margin-top:-18px"><v-icon v-if="playerIcon.icon">{{playerIcon.icon}}</v-icon><img v-else class="svg-img" :src="playerIcon.svg | svgIcon(darkUi)"></img></v-btn></v-list-tile-action>
    </v-list-tile>

    <v-divider v-if="perPlayerColor"></v-divider>
    <v-list-tile v-if="perPlayerColor">
     <v-list-tile-content>
      <v-list-tile-title>{{i18n('Color')}}</v-list-tile-title>
      <div class="color-grid">
       <template v-for="(item, index) in colorList.colors">
        <div v-if="item.key=='lyrion'" style="height:0px;width:0px"></div>
        <div v-else-if="item.lcolor" @click="playerColor=item.key" :style="{'background':'linear-gradient(to right,'+item.lcolor+' 0%, '+item.lcolor+' 50%, '+item.color+' 50%, '+item.color+' 100%)'}" class="color-circle" v-bind:class="{'selected-color-circle':item.key==playerColor}"></div>
        <div v-else-if="item.color" @click="playerColor=item.key" :style="{'background-color':item.color}" class="color-circle" v-bind:class="{'selected-color-circle':item.key==playerColor}"></div>
       </template>
       <div v-for="(item, index) in userColors" @click="playerColor=item.key" :style="{'background-color':item.color}" class="color-circle" v-bind:class="{'selected-color-circle':item.key==playerColor}"></div>
      </div>
     </v-list-tile-content>
    </v-list-tile>

    <div class="dialog-padding" v-if="unlockAll"></div>
    <v-header class="dialog-section-header">{{i18n('Audio')}}</v-header>
    <v-list-tile>
     <v-select :items="crossfadeItems" :label="i18n('On track change')" v-model="crossfade" item-text="label" item-value="key"></v-select>
    </v-list-tile>
    <v-divider></v-divider>
    <v-list-tile :disabled="0==crossfade" v-bind:class="{'disabled':0==crossfade}">
     <v-list-tile-content @click="smartCrossfade = !smartCrossfade" class="switch-label">
      <v-list-tile-title>{{i18n('Smart crossfade')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n("Do not crossfade successive tracks from the same album.")}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="smartCrossfade"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider></v-divider>
    <v-list-tile>
     <v-select :items="replaygainItems" :label="i18n('Volume gain')" v-model="replaygain" item-text="label" item-value="key"></v-select>
    </v-list-tile>
    <v-divider v-if="dstmItems && dstmItems.length>1"></v-divider>
    <v-list-tile v-if="dstmItems && dstmItems.length>1">
     <v-select menu-props="auto" :items="dstmItems" :label="trans.dstm" v-model="dstm" item-text="label" item-value="key"></v-select>
    </v-list-tile>
     
    <div class="dialog-padding" v-if="unlockAll"></div>
    <v-header class="dialog-section-header" v-if="unlockAll" id="alarms">{{i18n('Alarms')}}</v-header>
     <v-list-tile v-if="unlockAll">
      <v-list-tile-content @click="alarms.on=!alarms.on;toggleAllAlarms()" class="switch-label">
       <v-list-tile-title>{{i18n('Enable alarms')}}</v-list-tile-title>
       <v-list-tile-sub-title>{{i18n('Enable alarm functionality.')}}</v-list-tile-sub-title>
      </v-list-tile-content>
      <v-list-tile-action><m3-switch v-model="alarms.on" @click="toggleAllAlarms()"></m3-switch></v-list-tile-action>
     </v-list-tile>
     <v-divider v-if="showAlarms"></v-divider>
     <div class="settings-sub-pad" v-if="showAlarms"></div>
     <v-header class="dialog-section-header alarm-sched-header" v-if="showAlarms">{{i18n('Scheduled alarms')}}</v-header>
     <template v-for="(item, index) in alarms.scheduled" v-if="showAlarms">
      <v-list-tile class="alarm-entry">
       <v-checkbox v-model="item.enabled" :label="item | formatAlarm(twentyFourHour)" @click.stop="toggleAlarm(item)"></v-checkbox>
       <v-btn flat icon @click.stop="editAlarm(item, $event)" class="toolbar-button"><v-icon>edit</v-icon></v-btn>
       <v-btn flat icon @click.stop="deleteAlarm(item, $event)" class="toolbar-button"><v-icon>delete</v-icon></v-btn>
      </v-list-tile>
      <v-divider v-if="(index+1 < alarms.scheduled.length)" class="alarm-divider"></v-divider>
     </template>
     <v-list-tile v-if="showAlarms" class="msk-ios-add-row"><v-btn flat @click.stop="addAlarm($event)" class="alarm-add"><v-icon class="btn-icon">add</v-icon>{{i18n("Add alarm")}}</v-btn></v-list-tile>
     <div class="settings-sub-pad" v-if="showAlarms"></div>
     <v-header class="dialog-section-header" v-if="showAlarms">{{i18n('Alarm settings')}}</v-header>
     <v-list-tile v-if="showAlarms">
      <v-text-field class="msk-settings-field msk-settings-suffix-pct" :label="i18n('Volume')" v-model="alarms.volume" type="number"></v-text-field>
     </v-list-tile>
     <v-divider v-if="showAlarms"></v-divider>
     <v-list-tile v-if="showAlarms">
      <v-text-field class="msk-settings-field msk-settings-suffix-min" :label="i18n('Snooze')" v-model="alarms.snooze" type="number"></v-text-field>
     </v-list-tile>
     <v-divider v-if="showAlarms"></v-divider>
     <v-list-tile v-if="showAlarms">
      <v-text-field class="msk-settings-field msk-settings-suffix-min" :label="i18n('Timeout')" v-model="alarms.timeout" type="number"></v-text-field>
     </v-list-tile>
     <v-divider v-if="showAlarms"></v-divider>
     <v-list-tile v-if="showAlarms">
      <v-list-tile-content @click="alarms.fade=!alarms.fade" class="switch-label">
       <v-list-tile-title>{{i18n('Fade in')}}</v-list-tile-title>
       <v-list-tile-sub-title>{{i18n('Fade in alarms when starting.')}}</v-list-tile-sub-title>
      </v-list-tile-content>
      <v-list-tile-action><m3-switch v-model="alarms.fade"></m3-switch></v-list-tile-action>
     </v-list-tile>

     <div v-if="libraries.length>1" class="dialog-padding"></div>
     <v-header v-if="libraries.length>1" class="dialog-section-header">{{i18n('Library')}}</v-header>
     <v-list-tile class="settings-note" v-if="libraries.length>1"><p>{{i18n("Each player may be assigned a 'virtual' library. If set then this will be used to restrict track selection for 'Random Mix' (only tracks from the chosen library will be used), and other modes. This setting might also affect library browsing with other Lyrion control points (such as the default web UI).")}}<br/><br/>{{i18n("Please note, the setting here will not affect this control point. To change the library of this control point you need to use the context menu button for 'My Music', or use the 'Change library' button when browsing 'My Music'")}}</p></v-list-tile>
     <v-list-tile v-if="libraries.length>1">
      <v-select menu-props="auto" :items="libraries" :label="i18n('Library')" v-model="library" item-text="name" item-value="id"></v-select>
     </v-list-tile>

     <div class="dialog-padding"></div>
     <v-header class="dialog-section-header">{{i18n('Other settings')}}</v-header>
     <v-list-tile class="other-setting">
      <v-list-tile-content>
       <v-list-tile-title><v-btn flat @click="setSleep($event)"><v-icon class="btn-icon">hotel</v-icon>{{i18n('Sleep')}} {{sleepTime | displayTime}}</v-btn></v-list-tile-title>
       <v-list-tile-sub-title>{{i18n("Control when player should 'sleep'.")}}</v-list-tile-sub-title>
      </v-list-tile-content>
     </v-list-tile>
     <v-list-tile v-if="showSync" class="other-setting">
      <v-list-tile-content>
       <v-list-tile-title><v-btn flat @click="showMenu = false; bus.$emit('dlg.open', 'sync', {id:playerId, isgroup:false, name:playerName})"><v-icon class="btn-icon">link</v-icon>{{i18n('Synchronize')}}</v-btn></v-list-tile-title>
       <v-list-tile-sub-title>{{isSynced ? i18n('Synchronized with other players.') : i18n('Not currently synchronized with any other player.')}}</v-list-tile-sub-title>
      </v-list-tile-content>
     </v-list-tile>
     <v-list-tile class="other-setting">
      <v-list-tile-content>
       <v-list-tile-title><v-btn flat @click="showScenesEditor"><v-icon class="btn-icon">account_tree</v-icon>{{i18n('Automations')}}</v-btn></v-list-tile-title>
       <v-list-tile-sub-title>{{i18n('Named chains of actions. A preset, the Extras menu, or a clock can run one.')}}</v-list-tile-sub-title>
      </v-list-tile-content>
     </v-list-tile>
     <v-list-tile class="other-setting">
      <v-list-tile-content>
       <v-list-tile-title><v-btn flat @click="showBluetooth"><v-icon class="btn-icon">settings_bluetooth</v-icon>{{i18n('Bluetooth')}}</v-btn></v-list-tile-title>
       <v-list-tile-sub-title>{{i18n('Devices linked to a player. A subwoofer appears while it is advertising.')}}</v-list-tile-sub-title>
      </v-list-tile-content>
     </v-list-tile>
     <v-list-tile v-if="isPcp" class="other-setting">
      <v-list-tile-content>
       <v-list-tile-title><v-btn flat @click="showPcp"><v-icon class="btn-icon">developer_board</v-icon>{{i18n('piCorePlayer')}}</v-btn></v-list-tile-title>
       <v-list-tile-sub-title>{{i18n('Management, Bluetooth, extensions, and this player.')}}</v-list-tile-sub-title>
      </v-list-tile-content>
     </v-list-tile>
     <v-list-tile v-if="unlockAll" class="other-setting">
      <v-list-tile-content>
       <v-list-tile-title><v-btn flat @click="showPresetsEditor"><v-icon class="btn-icon">dialpad</v-icon>{{i18n('Presets editor')}}</v-btn></v-list-tile-title>
       <v-list-tile-sub-title>{{i18n('Assign playlists or streams to this player’s numbered preset keys.')}}</v-list-tile-sub-title>
      </v-list-tile-content>
     </v-list-tile>
     <v-list-tile v-if="unlockAll" class="other-setting">
      <v-list-tile-content>
       <v-list-tile-title><v-btn flat @click="showExtraSettings"><img class="svg-img btn-icon" :src="'configure'| svgIcon(darkUi)"></img>{{i18n('Extra settings')}}</v-btn></v-list-tile-title>
       <v-list-tile-sub-title>{{i18n('Extra player settings, such as synchronization options, player specific plugin settings, etc.')}}</v-list-tile-sub-title>
      </v-list-tile-content>
     </v-list-tile>
     <v-list-tile v-if="unlockAll && playerLink" class="other-setting">
      <v-list-tile-content>
       <v-list-tile-title><v-btn flat @click="showConfig"><v-icon class="btn-icon">build</v-icon>{{i18n('Configuration')}}</v-btn></v-list-tile-title>
       <v-list-tile-sub-title>{{i18n('Player specific configuration UI, such as piCorePlayer or SqueezeAMP.')}}</v-list-tile-sub-title>
      </v-list-tile-content>
     </v-list-tile>
     <v-list-tile v-for="(plugin, index) in plugins" class="other-setting">
      <v-list-tile-content>
       <v-list-tile-title><v-btn flat v-longpress="pluginPressed" :id="index+'-ps-plugin'">
        <img v-if="plugin.svg" class="svg-img btn-icon" :src="plugin.svg| svgIcon(darkUi)"></img>
        <v-icon v-else-if="plugin.icon">{{plugin.icon}}</v-icon>
        <img v-else-if="plugin.image" class="svg-img btn-icon" :key="plugin.image" v-lazy="plugin.image">
        {{plugin.title}}<img v-if="plugin.pinned" class="svg-img" style="padding-left:8px" :src="'pin'| svgIcon(darkUi)"></img>
       </v-list-tile-title>
      </v-list-tile-content>
     </v-list-tile>
       
     <div class="dialog-padding"></div>
     <div class="dialog-bottom-pad"></div>

    </v-list>
   </v-card-text>
  </v-card>
 </v-dialog>

 <v-dialog v-model="alarmDialog.show" width="500" persistent>
  <v-card>
  <v-card-title>{{alarmDialog.id ? i18n("Edit alarm") : i18n("Add alarm")}}</v-card-title>
  <v-container>
   <v-list two-line subheader class="settings-list dialog-main-list">
    <v-list-tile class="settings-compact-row">
     <v-dialog ref="dialog" :close-on-content-click="false" v-model="alarmDialog.timepicker" :return-value.sync="alarmDialog.time"
               persistent lazy full-width max-width="290px">
      <v-text-field slot="activator" v-model="formattedTime" :label="i18n('Start time')" prepend-icon="access_time" readonly></v-text-field>
      <v-time-picker v-if="alarmDialog.timepicker" v-model="alarmDialog.time" full-width :format="twentyFourHour?'24hr':'ampm'">
       <v-spacer></v-spacer>
       <v-btn flat v-if="!queryParams.altBtnLayout" @click="alarmDialog.timepicker = false">{{i18n('Cancel')}}</v-btn>
       <v-btn flat @click="$refs.dialog.save(alarmDialog.time)">{{i18n('OK')}}</v-btn>
       <v-btn flat v-if="queryParams.altBtnLayout" @click="alarmDialog.timepicker = false">{{i18n('Cancel')}}</v-btn>
      </v-time-picker>
     </v-dialog>
    </v-list-tile>
    <div class="dialog-padding"></div>
    <v-list-tile class="settings-compact-row" v-if="wide>0">
     <v-flex xs6><v-checkbox class="ellipsis" v-model="alarmDialog.dow" :label="i18n('Monday')" value="1"></v-checkbox></v-flex>
     <v-flex xs6><v-checkbox class="ellipsis" v-model="alarmDialog.dow" :label="i18n('Tuesday')" value="2"></v-checkbox></v-flex>
    </v-list-tile>
    <v-list-tile class="settings-compact-row" v-if="wide>0">
     <v-flex xs6><v-checkbox class="ellipsis" v-model="alarmDialog.dow" :label="i18n('Wednesday')" value="3"></v-checkbox></v-flex>
     <v-flex xs6><v-checkbox class="ellipsis" v-model="alarmDialog.dow" :label="i18n('Thursday')" value="4"></v-checkbox></v-flex>
    </v-list-tile>
    <v-list-tile class="settings-compact-row"><v-checkbox class="ellipsis" v-model="alarmDialog.dow" :label="i18n('Friday')" value="5"></v-checkbox></v-list-tile>
    <v-list-tile class="settings-compact-row" v-if="wide>0">
     <v-flex xs6><v-checkbox class="ellipsis" v-model="alarmDialog.dow" :label="i18n('Saturday')" value="6"></v-checkbox></v-flex>
     <v-flex xs6><v-checkbox class="ellipsis" v-model="alarmDialog.dow" :label="i18n('Sunday')" value="0"></v-checkbox></v-flex>
    </v-list-tile>
    <v-list-tile class="settings-compact-row" v-if="wide==0"><v-checkbox class="ellipsis" v-model="alarmDialog.dow" :label="i18n('Monday')" value="1"></v-checkbox></v-list-tile>
    <v-list-tile class="settings-compact-row" v-if="wide==0"><v-checkbox class="ellipsis" v-model="alarmDialog.dow" :label="i18n('Tuesday')" value="2"></v-checkbox></v-list-tile>
    <v-list-tile class="settings-compact-row" v-if="wide==0"><v-checkbox class="ellipsis" v-model="alarmDialog.dow" :label="i18n('Wednesday')" value="3"></v-checkbox></v-list-tile>
    <v-list-tile class="settings-compact-row" v-if="wide==0"><v-checkbox class="ellipsis" v-model="alarmDialog.dow" :label="i18n('Thursday')" value="4"></v-checkbox></v-list-tile>
    <v-list-tile class="settings-compact-row" v-if="wide==0"><v-checkbox class="ellipsis" v-model="alarmDialog.dow" :label="i18n('Friday')" value="5"></v-checkbox></v-list-tile>
    <v-list-tile class="settings-compact-row" v-if="wide==0"><v-checkbox class="ellipsis" v-model="alarmDialog.dow" :label="i18n('Saturday')" value="6"></v-checkbox></v-list-tile>
    <v-list-tile class="settings-compact-row" v-if="wide==0"><v-checkbox class="ellipsis" v-model="alarmDialog.dow" :label="i18n('Sunday')" value="0"></v-checkbox></v-list-tile>
    <div class="dialog-padding"></div>

    <v-list-tile class="alarm-sound-row" @click="openAlarmSoundPicker" role="button">
     <v-list-tile-content>
      <v-list-tile-title>{{i18n('Sound')}}</v-list-tile-title>
      <v-list-tile-sub-title class="ellipsis">{{alarmSoundLabel}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action>
      <v-icon class="alarm-sound-chevron-icon">chevron_right</v-icon>
     </v-list-tile-action>
    </v-list-tile>

    <v-list-tile class="settings-compact-row">
     <v-select :items="alarmShuffeItems" :label="i18n('Shuffle')" v-model="alarmDialog.shufflemode" item-text="label" item-value="key"></v-select>
    </v-list-tile>
    <v-list-tile>
     <v-list-tile-content @click="alarmDialog.repeat = !alarmDialog.repeat" class="switch-label">
      <v-list-tile-title>{{i18n('Repeat')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('Should alarms repeat')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="alarmDialog.repeat"></m3-switch></v-list-tile-action>
    </v-list-tile>
   </v-list>
  </v-container>
  <div class="dialog-padding"></div>
  <v-card-actions v-if="queryParams.altBtnLayout">
   <v-spacer></v-spacer>
   <v-btn flat @click="saveAlarm()">{{alarmDialog.id ? i18n("Save") : i18n("Create")}}</v-btn>
   <v-btn flat @click="alarmDialog.show = false">{{i18n('Cancel')}}</v-btn>
   </v-card-actions>
  <v-card-actions v-else>
   <v-spacer></v-spacer>
   <v-btn flat @click="alarmDialog.show = false">{{i18n('Cancel')}}</v-btn>
   <v-btn flat @click="saveAlarm()">{{alarmDialog.id ? i18n("Save") : i18n("Create")}}</v-btn>
   </v-card-actions>
  </v-card>
 </v-dialog>

 <v-menu v-model="playerMenu.show" :position-x="playerMenu.x" :position-y="10" style="z-index:1000">
  <v-list>
   <template v-for="(player, index) in players">
    <v-list-tile @click="setPlayer(player)" :disabled="player.id==playerId" v-bind:class="{'active-player':player.id==playerId}">
     <v-list-tile-avatar>
      <v-icon v-if="player.icon.icon">{{player.icon.icon}}</v-icon><img v-else class="svg-img" :src="player.icon.svg | svgIcon(darkUi)"></img>
     </v-list-tile-avatar>
     <v-list-tile-content><v-list-tile-title>{{player.name}}</v-list-tile-title></v-list-tile-content>
    </v-list-tile>
   </template>
  </v-list>
 </v-menu>

 <!-- Hierarchical alarm sound picker — standard Material dialog (theme fonts/colors/lists) -->
 <v-dialog v-model="alarmSoundPicker.show" width="440" persistent scrollable content-class="alarm-sound-dialog">
  <v-card class="alarm-sound-card">
   <v-card-title class="alarm-sound-title">
    <v-btn v-if="alarmSoundPicker.category" icon flat @click="alarmSoundPickerBack" :title="i18n('Go back')">
     <v-icon>{{BACK_ICON}}</v-icon>
    </v-btn>
    <span class="ellipsis">{{alarmSoundPickerTitle}}</span>
    <v-spacer></v-spacer>
    <v-btn icon flat @click="closeAlarmSoundPicker" :title="i18n('Close')"><v-icon>close</v-icon></v-btn>
   </v-card-title>
   <v-card-text class="alarm-sound-body" ref="alarmSoundPickerList">
    <v-list two-line class="alarm-sound-list settings-list">
     <template v-if="!alarmSoundPicker.category">
      <template v-for="(cat, cidx) in alarmSoundCategories">
       <v-divider v-if="showAlarmSoundSeparatorBefore(cat, cidx)" :key="'ascs-'+cidx" class="alarm-sound-sep"></v-divider>
       <v-list-tile :key="'asc-'+cidx" class="alarm-sound-cat-row" @click="openAlarmSoundCategory(cat.label)">
        <v-list-tile-avatar>
         <v-icon>{{alarmCategoryIcon(cat.label)}}</v-icon>
        </v-list-tile-avatar>
        <v-list-tile-content>
         <v-list-tile-title>{{cat.label}}</v-list-tile-title>
        </v-list-tile-content>
        <v-list-tile-action>
         <v-icon>chevron_right</v-icon>
        </v-list-tile-action>
       </v-list-tile>
      </template>
      <v-list-tile v-if="!alarmSoundCategories.length" class="disabled">
       <v-list-tile-title class="subtext">{{i18n('No sources found')}}</v-list-tile-title>
      </v-list-tile>
     </template>
     <template v-else>
      <v-list-tile v-for="(opt, oidx) in alarmSoundPickerItems" :key="'asi-'+oidx"
                   class="alarm-sound-item-row"
                   :class="{'alarm-sound-selected': opt.key===alarmDialog.url}"
                   @click="selectAlarmSound(opt)">
       <v-list-tile-avatar>
        <v-icon>{{opt.isCurrent ? 'queue_music' : 'music_note'}}</v-icon>
       </v-list-tile-avatar>
       <v-list-tile-content>
        <v-list-tile-title class="ellipsis">{{opt.title}}</v-list-tile-title>
       </v-list-tile-content>
       <v-list-tile-action v-if="opt.key===alarmDialog.url">
        <v-icon class="alarm-sound-check">check</v-icon>
       </v-list-tile-action>
      </v-list-tile>
      <v-list-tile v-if="!alarmSoundPickerItems.length" class="disabled">
       <v-list-tile-title class="subtext">{{i18n('No items in this category')}}</v-list-tile-title>
      </v-list-tile>
     </template>
    </v-list>
   </v-card-text>
   <v-card-actions>
    <v-spacer></v-spacer>
    <v-btn flat @click="closeAlarmSoundPicker">{{i18n('Cancel')}}</v-btn>
   </v-card-actions>
  </v-card>
 </v-dialog>

 <v-dialog v-model="pcpShow" v-if="pcpShow" persistent no-click-animation scrollable fullscreen>
  <v-card class="presets-editor-card">
   <v-card-title class="settings-title">
    <v-toolbar app-data class="dialog-toolbar presets-editor-inset" @mousedown="mouseDown">
     <lms-windowcontrols v-if="queryParams.nativeTitlebar && queryParams.tbarBtnsPos=='l'"></lms-windowcontrols>
     <div class="drag-area-left"></div>
     <v-btn flat icon @click="pcpBack" :title="i18n('Go back')"><v-icon>{{BACK_ICON}}</v-icon></v-btn>
     <v-toolbar-title>{{pcpTitle}}</v-toolbar-title>
     <v-spacer class="drag-area"></v-spacer>
     <div class="drag-area-right"></div>
     <lms-windowcontrols v-if="queryParams.nativeTitlebar && queryParams.tbarBtnsPos=='r'"></lms-windowcontrols>
    </v-toolbar>
   </v-card-title>
   <v-card-text v-bind:class="pcpPage && pcpExtMode!==true ? 'pcp-frame-wrap' : 'presets-editor-body'">
    <div v-if="!pcpPage" class="msk-inset-page">
     <section class="msk-inset-section">
      <v-list two-line class="msk-inset-group scenes-section-list">
       <v-list-tile v-for="item in pcpComponents" :key="item.id">
        <v-list-tile-avatar class="msk-inset-icon"><v-icon>{{componentIcon(item.id)}}</v-icon></v-list-tile-avatar>
        <v-list-tile-content>
         <v-list-tile-title class="ellipsis">{{i18n(item.title)}}</v-list-tile-title>
         <v-list-tile-sub-title class="ellipsis subtext">{{i18n(item.hint)}}</v-list-tile-sub-title>
         <v-list-tile-sub-title v-if="item.detail" class="ellipsis"><a :href="item.detail" target="_blank" rel="noopener">{{item.detail}}</a></v-list-tile-sub-title>
        </v-list-tile-content>
        <v-list-tile-action>
         <m3-switch :value="item.on==1" @input="setComponent(item, $event)"></m3-switch>
        </v-list-tile-action>
       </v-list-tile>
       <v-list-tile @click="openPcpPage(extensionsPage)">
        <v-list-tile-avatar class="msk-inset-icon"><v-icon>extension</v-icon></v-list-tile-avatar>
        <v-list-tile-content>
         <v-list-tile-title class="ellipsis">{{i18n('Extensions')}}</v-list-tile-title>
         <v-list-tile-sub-title class="ellipsis subtext">{{i18n('Search the extensions and choose which ones start at boot.')}}</v-list-tile-sub-title>
        </v-list-tile-content>
        <v-list-tile-action><v-icon class="msk-inset-chevron">chevron_right</v-icon></v-list-tile-action>
       </v-list-tile>
       <v-list-tile v-for="page in pcpPages" :key="page.id" @click="openPcpPage(page)">
        <v-list-tile-avatar class="msk-inset-icon"><v-icon>{{page.icon}}</v-icon></v-list-tile-avatar>
        <v-list-tile-content>
         <v-list-tile-title class="ellipsis">{{i18n(page.title)}}</v-list-tile-title>
         <v-list-tile-sub-title class="ellipsis subtext">{{i18n(page.hint)}}</v-list-tile-sub-title>
        </v-list-tile-content>
        <v-list-tile-action><v-icon class="msk-inset-chevron">chevron_right</v-icon></v-list-tile-action>
       </v-list-tile>
      </v-list>
      <div class="msk-inset-footer">{{i18n('A component stays on this Pi. The pages below are still piCorePlayer. Reboot, shutdown, and some saves restart the Pi and stop the music.')}}</div>
     </section>
    </div>
    <div v-else-if="pcpExtMode==='check'" class="msk-inset-page">
     <div class="msk-inset-footer">{{i18n('Reading the extensions…')}}</div>
    </div>
    <div v-else-if="pcpExtMode===true" class="msk-inset-page">
     <section class="msk-inset-section">
      <v-text-field class="msk-inset-search" v-model="pcpExtFilter" :label="i18n('Search')" single-line hide-details clearable></v-text-field>
      <v-list two-line class="msk-inset-group scenes-section-list">
       <v-list-tile v-for="item in pcpExtShown" :key="item.name">
        <v-list-tile-content>
         <v-list-tile-title class="ellipsis">{{item.name}}</v-list-tile-title>
         <v-list-tile-sub-title class="ellipsis subtext">{{extLine(item)}}</v-list-tile-sub-title>
        </v-list-tile-content>
        <v-list-tile-action>
         <v-icon v-if="item.locked==1">lock</v-icon>
         <m3-switch v-else :value="item.onboot==1" @input="setExt(item, $event)"></m3-switch>
        </v-list-tile-action>
       </v-list-tile>
       <v-list-tile v-if="!pcpExtShown.length" class="msk-inset-empty">
        <v-list-tile-title class="subtext">{{i18n('No extensions match.')}}</v-list-tile-title>
       </v-list-tile>
      </v-list>
      <div class="msk-inset-footer">{{i18n('A switch starts the extension at the next boot. Turning it on loads it now. Turning it off leaves it loaded until then. The Pi does not reboot.')}}</div>
     </section>
    </div>
    <iframe v-else class="pcp-frame" :src="pcpFrame" style="border:none; width:100%; height:calc(100vh - 72px); background:transparent;" title="piCorePlayer"></iframe>
   </v-card-text>
  </v-card>
 </v-dialog>

</div>
`,
    props: [],
    data() {
        return {
            show: false,
            playerMenu: {show:false, x:0},
            playerId: undefined,
            playerName: undefined,
            playerIcon: undefined,
            playerColor: undefined,
            playerLink: undefined,
            isPcp: false,
            pcpHost: '',
            pcpShow: false,
            pcpPage: null,
            pcpExtMode: false,
            pcpExt: [],
            pcpExtFilter: '',
            pcpComponents: [],
            extensionsPage: { id: 'extensions', icon: 'extension', title: 'Extensions', hint: 'Search the extensions and choose which ones start at boot.', cgi: 'extensions.cgi' },
            pcpPages: [
                { id: 'main', icon: 'tune', title: 'Management', hint: 'Status, backup, and the other piCorePlayer pages.', cgi: 'main.cgi' },
                { id: 'radio', icon: 'bluetooth', title: 'Bluetooth radio', hint: 'Turn the piCorePlayer Bluetooth radio on or off, then pair.', cgi: 'bluetooth.cgi' },
                { id: 'player', icon: 'speaker', title: 'Player', hint: 'Name, output, and buffers for this Squeezelite.', cgi: 'squeezelite.cgi' }
            ],
            color: LMS_DEFAULT_COLOR,
            colorList: { },
            userColors: [ ],
            isGroup: false,
            isSynced: false,
            crossfade: undefined,
            smartCrossfade: false,
            replaygain: undefined,
            dstm: undefined,
            crossfadeItems:[],
            replaygainItems:[],
            dstmItems: [],
            alarms: {
                on: true,
                volume: 100,
                snooze: 9,
                timeout: 60,
                fade: true,
                scheduled: []
            },
            sleepTime: undefined,
            alarmShuffeItems:[],
            alarmSounds:[],
            alarmOptions:[],
            alarmSoundPicker: { show: false, category: null },
            alarmDialog: {
                show: false,
                id: undefined,
                time: undefined,
                dow: [],
                repeat: true,
                url: undefined,
                shufflemode: undefined
            },
            wide:1,
            trans:{dstm:undefined},
            libraries:[],
            library:undefined,
            customActions:undefined,
            showHome:false,
            plugins:[]
        }
    },
    computed: {
        formattedTime() {
            if (!this.alarmDialog.time) {
                return "";
            }
            var parts = this.alarmDialog.time.split(":");
            return formatTime((parseInt(parts[0])*60*60)+(parseInt(parts[1])*60), this.$store.state.twentyFourHour);
        },
        unlockAll() {
            return this.$store.state.unlockAll
        },
        pcpTitle() {
            return this.pcpPage ? i18n(this.pcpPage.title) : i18n('piCorePlayer');
        },
        pcpExtShown() {
            var q = (this.pcpExtFilter || '').toLowerCase();
            var rows = this.pcpExt || [];
            if (!q) {
                return rows;
            }
            return rows.filter(function(row) {
                return row.name && row.name.toLowerCase().indexOf(q) >= 0;
            });
        },
        pcpFrame() {
            if (!this.pcpPage || !this.pcpHost) {
                return 'about:blank';
            }
            return 'http://' + this.pcpHost + '/cgi-bin/' + this.pcpPage.cgi;
        },
        showAlarms() {
            return this.$store.state.unlockAll && this.alarms.on
        },
        coloredToolbars() {
            return this.$store.state.coloredToolbars
        },
        darkUi () {
            return this.$store.state.darkUi
        },
        twentyFourHour() {
            return this.$store.state.twentyFourHour
        },
        homeButton() {
            return true // this.$store.state.homeButton==1 || (this.$store.state.homeButton==2 && this.$store.state.autoShowHomeButton)
        },
        showSync() {
            if (!this.isGroup && this.$store.state.players) {
                var len = this.$store.state.players.length;
                return len>1 && !this.$store.state.players[0].isgroup && !this.$store.state.players[1].isgroup;
            }
            return false;
        },
        numPlayers() {
            return this.$store.state.players ? this.$store.state.players.length : 0
        },
        players() {
            return this.$store.state.players
        },
        perPlayerColor() {
            return COLOR_USE_PER_PLAYER==this.$store.state.colorUsage;
        },
        desktopLayout() {
            return this.$store.state.desktopLayout;
        },
        /** Hierarchical categories for alarm sound picker (same ordering as presets). */
        alarmSoundCategories() {
            let map = {};
            let order = [];
            for (let i = 0; i < this.alarmOptions.length; i++) {
                let o = this.alarmOptions[i];
                let cat = o.category || this.i18n('Other');
                if (!map[cat]) {
                    map[cat] = [];
                    order.push(cat);
                }
                map[cat].push(o);
            }
            order = this._sortAlarmCategoryLabels(order);
            return order.map(function(label) {
                return { label: label, items: map[label] };
            });
        },
        alarmSoundPickerTitle() {
            if (this.alarmSoundPicker.category) {
                return this.alarmSoundPicker.category;
            }
            return this.i18n('Sound');
        },
        alarmSoundPickerItems() {
            let label = this.alarmSoundPicker.category;
            if (!label) { return []; }
            let cats = this.alarmSoundCategories;
            for (let i = 0; i < cats.length; i++) {
                if (cats[i].label === label) {
                    return cats[i].items;
                }
            }
            return [];
        },
        alarmSoundLabel() {
            let key = this.alarmDialog && this.alarmDialog.url;
            if (key===undefined || key===null || key==='' || key==='0' || key===0) {
                key = CURRENT_PLAYLIST;
            }
            for (let i = 0; i < this.alarmOptions.length; i++) {
                let o = this.alarmOptions[i];
                if (o.key === key) {
                    if (o.isCurrent || !o.category) {
                        return o.title;
                    }
                    // Avoid "Category: Title" when title already matches category
                    if (o.title && o.category && o.title.toLowerCase() !== o.category.toLowerCase()) {
                        return o.category + ' · ' + o.title;
                    }
                    return o.title || o.category;
                }
            }
            if (key === CURRENT_PLAYLIST) {
                return this.i18n('Current play queue');
            }
            return key ? String(key) : this.i18n('Select sound');
        }
    },
    mounted() {
        bus.$on('langChanged', function() {
            this.initItems();
        }.bind(this));
        this.initItems();
        bus.$on('pinnedChanged', function() {
            if (this.show) {
                this.setPinned();
            }
        }.bind(this));
        bus.$on('playerStatus', function(playerStatus) {
            if (this.show) {
                this.handlePlayerStatus(playerStatus);
            }
        }.bind(this));
        bus.$on('otherPlayerStatus', function(playerStatus) {
            if (this.show && this.playerId == playerStatus.id) {
                this.handlePlayerStatus(playerStatus);
            }
        }.bind(this));

        bus.$on('playersettings.open', function(player, section, showHome) {
            if (queryParams.party) {
                return;
            }
            // Check if called via actions URL query. If so, need to map from mac/name to player instance
            if (typeof player === 'string' || player instanceof String) {
                if ('-'==player) {
                    player=undefined;
                } else {
                    var found = false;
                    for (var i=0, len=this.$store.state.players.length; i<len && !found; ++i) {
                        if (this.$store.state.players[i].id == player || this.$store.state.players[i].name == player) {
                            player = this.$store.state.players[i];
                            found = true;
                        }
                    }
                    if (!found) {
                        bus.$emit('showError', undefined, i18n("Player not found"));
                        return;
                    }
                }
            }
            if (undefined==player && this.$store.state.player && !this.show) {
                this.playerSettings(this.$store.state.player, section);
            } else if (undefined!=player && !this.show) {
                this.playerSettings(player, section);
            } else if (!this.$store.state.player) {
                bus.$emit('showError', undefined, i18n("No Player"));
            }
            this.showHome=showHome;
            this.fetchPlugins();
            getMiscJson(this.colorList, "colors", this);
            if (this.perPlayerColor) {
                lmsCommand("", ["material-skin", "themes"]).then(({data}) => {
                    this.userColors=[];
                    if (data && data.result && data.result.colors) {
                        this.userColors=data.result.colors;
                    }
                }).catch(err => {
                });
            }
        }.bind(this));
        bus.$on('noPlayers', function() {
            this.show=this.alarmDialog.show=this.playerMenu.show=false;
            this.closeAlarmSoundPicker();
        }.bind(this));
        this.sleepOpen = false;
        bus.$on('dialogOpen', function(name, open) {
            if (name=='sleep') {
                this.sleepOpen = open;
            }
        }.bind(this));
        bus.$on('closeMenu', function() {
            if (this.showMenu) {
                this.showMenu = false;
            }
            if (this.playerMenu.show) {
                this.playerMenu.show = false;
            }
        }.bind(this));
        bus.$on('closeDialog', function(dlg) {
            if (dlg == 'alarmsound') {
                // Hierarchical: Esc backs out one level, then closes
                if (this.alarmSoundPicker && this.alarmSoundPicker.category) {
                    this.alarmSoundPickerBack();
                } else {
                    this.closeAlarmSoundPicker();
                }
            } else if (dlg == 'alarm') {
                this.closeAlarmSoundPicker();
                this.alarmDialog.show=false;
            } else if (dlg == 'pcp') {
                this.pcpBack();
            } else if (dlg == 'playersettings') {
                this.pcpShow = false;
                this.close();
            }
        }.bind(this));
        bus.$on('iframeClosed', function(isPlayer) {
            if (this.show && isPlayer) { // update any settings that might have changed
                this.update(true);
            }
        }.bind(this));
        bus.$on('playerIconSet', function(playerId, icon) {
            if (playerId==this.playerId) {
                this.playerIcon = icon;
            }
        }.bind(this));
    },
    methods: {
        handlePlayerStatus(playerStatus) {
            this.controlSleepTimer(playerStatus.will_sleep_in);
            this.isSynced = playerStatus.synced;
        },
        playerSettings(player, section) {
            bus.$emit('refreshStatus', player.id);
            this.wide = window.innerWidth >= 700 ? 2 : window.innerWidth >= (this.$store.state.largeFonts ? 400 : 350) ? 1 : 0;
            this.cancelSleepTimer();
            this.dstmItems=[];
            this.crossfade='0';
            this.replaygain='0';
            this.playerId = player.id;
            this.playerName = player.name;
            this.playerIcon = player.icon;
            this.playerColor = player.color;
            this.playerLink = player.link;
            var modelName = player.model ? String(player.model) : '';
            this.isPcp = player.modelType === 'squeezelite' && (!!player.link || modelName.indexOf('pCP') >= 0);
            this.pcpHost = player.ip ? String(player.ip).split(':')[0] : '';
            this.pcpShow = false;
            this.pcpPage = null;
            this.pcpExtMode = false;
            this.isGroup = player.isgroup;
            this.isSynced = false;
            this.orig = { player: {name:player.name, icon:player.icon, color:player.color}, dstm:"",
                          alarms: { fade:false, timeout:0, snooze:0, on:false, volume:0 },
                          library:"", crossfade:"0", smartCrossfade:false, replaygain:"" };
            this.customActions = getCustomActions(player.id, this.$store.state.unlockAll);
            if (LMS_P_DSTM) {
                lmsCommand(this.playerId, ["dontstopthemusicsetting"]).then(({data}) => {
                    if (data.result && data.result.item_loop) {
                        for (let i=0, loop=data.result.item_loop, len=loop.length; i<len; ++i) {
                            if (loop[i].actions && loop[i].actions.do && loop[i].actions.do.cmd) {
                                this.dstmItems.push({key: loop[i].actions.do.cmd[2], label:loop[i].text});
                                if (1===loop[i].radio) {
                                    this.dstm = this.orig.dstm = loop[i].actions.do.cmd[2];
                                }
                            }
                        }
                    }
                });
            }

            this.alarms.on=true;
            this.alarms.volume=100;
            this.alarms.snooze=0;
            this.alarms.timeout=0;
            this.alarms.fade=true;
            lmsCommand(this.playerId, ["playerpref", "alarmfadeseconds", "?"]).then(({data}) => {
                if (data && data.result && undefined!=data.result._p2) {
                    this.alarms.fade=this.orig.alarms.fade=1==data.result._p2;
                }
            });
            lmsCommand(this.playerId, ["playerpref", "alarmTimeoutSeconds", "?"]).then(({data}) => {
                if (data && data.result && undefined!=data.result._p2) {
                    this.alarms.timeout=this.orig.alarms.timeout=Math.floor(parseInt(data.result._p2)/60);
                }
            });
            lmsCommand(this.playerId, ["playerpref", "alarmSnoozeSeconds", "?"]).then(({data}) => {
                if (data && data.result && undefined!=data.result._p2) {
                    this.alarms.snooze=this.orig.alarms.snooze=Math.floor(parseInt(data.result._p2)/60);
                }
            });
            lmsCommand(this.playerId, ["playerpref", "alarmsEnabled", "?"]).then(({data}) => {
                if (data && data.result && undefined!=data.result._p2) {
                    this.alarms.on=this.orig.alarms.on=1==data.result._p2;
                }
            });
            lmsCommand(this.playerId, ["playerpref", "alarmDefaultVolume", "?"]).then(({data}) => {
                if (data && data.result && undefined!=data.result._p2) {
                    this.alarms.volume=this.orig.alarms.volume=parseInt(data.result._p2);
                }
            });
            this.alarmSounds=[];
            this.alarmOptions=[];
            this.alarms.scheduled=[];
            lmsList(this.playerId, ["alarm", "playlists"], undefined, 0).then(({data}) => {
                let opts = [];
                let flat = [];
                if (data && data.result && data.result.item_loop) {
                    data.result.item_loop.forEach(i => {
                        let isCurrent = !i.url;
                        let key = isCurrent ? CURRENT_PLAYLIST : i.url;
                        let title = i.title || (isCurrent ? i18n('Current play queue') : '');
                        let category = i.category || (isCurrent
                            ? i18n('Current playlist')
                            : i18n('Other'));
                        // Prefer LMS "current playlist" category naming when present
                        if (isCurrent && i.category) {
                            category = i.category;
                        }
                        if (!title) { return; }
                        let opt = {
                            key: key,
                            title: title,
                            category: category,
                            url: i.url || '',
                            isCurrent: isCurrent
                        };
                        opts.push(opt);
                        // Flat list kept for any legacy callers
                        flat.push({
                            key: key,
                            label: isCurrent ? title : (category + ': ' + title)
                        });
                    });
                }
                if (opts.length < 1) {
                    let cur = {
                        key: CURRENT_PLAYLIST,
                        title: i18n('Current play queue'),
                        category: i18n('Current playlist'),
                        url: '',
                        isCurrent: true
                    };
                    opts.push(cur);
                    flat.push({ key: CURRENT_PLAYLIST, label: cur.title });
                }
                // Alpha within category; preserve server category order then apply preferred rank
                let catFirst = {};
                let catIdx = 0;
                for (let i = 0; i < opts.length; i++) {
                    let c = opts[i].category || '';
                    if (catFirst[c] === undefined) {
                        catFirst[c] = catIdx++;
                    }
                }
                opts.sort(function(a, b) {
                    let ca = (catFirst[a.category || ''] || 0) - (catFirst[b.category || ''] || 0);
                    if (ca !== 0) { return ca; }
                    if (a.isCurrent !== b.isCurrent) { return a.isCurrent ? -1 : 1; }
                    return (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base', numeric: true });
                });
                this.alarmOptions = opts;
                this.alarmSounds = flat;
                this.loadAlarms();
            });
            lmsCommand(this.playerId, ["sleep", "?"]).then(({data}) => {
                if (data && data.result && data.result._sleep) {
                    this.controlSleepTimer(parseInt(data.result._sleep));
                }
            });
            if (lmsOptions.setPlayerLibrary) {
                // Libraries are set to browse's library on play
                this.libraries = [];
            } else {
                lmsList("", ["libraries"]).then(({data}) => {
                    if (data && data.result && data.result.folder_loop && data.result.folder_loop.length>0) {
                        this.libraries = [];
                        for (var i=0, len=data.result.folder_loop.length; i<len; ++i) {
                            data.result.folder_loop[i].name = data.result.folder_loop[i].name.replace(SIMPLE_LIB_VIEWS, "");
                            this.libraries.push(data.result.folder_loop[i]);
                        }
                        this.libraries.sort(nameSort);
                        this.libraries.unshift({name: i18n("All"), id:LMS_DEFAULT_LIBRARY});
                        this.library=this.libraries[0].id;
                        lmsCommand(this.playerId, ["libraries", "getid"]).then(({data}) => {
                            if (data && data.result) {
                                for (var i=0, len=this.libraries.length; i<len; ++i) {
                                    if (this.libraries[i].id==data.result.id) {
                                        this.library=this.orig.library=this.libraries[i].id;
                                        break;
                                    }
                                }
                            }
                        });
                    }
                });
            }
            this.update(false);
            this.show = true;
            this.showMenu = false;
            this.playerMenu = {show:false, x:this.playerMenu.x}
            this.$nextTick(function () {
                this.bindNumericInputs();
                if (undefined!=section) {
                    var elem = document.getElementById(section);
                    if (elem) {
                        elem.scrollIntoView(true);
                    }
                }
            });
        },
        initItems() {
            this.crossfadeItems=[
                { key:0, label:i18n("No fade")},
                { key:1, label:i18n("Crossfade")},
                { key:2, label:i18n("Fade in")},
                { key:3, label:i18n("Fade out")},
                { key:4, label:i18n("Fade in and out")}
                ];
            this.replaygainItems=[
                { key:0, label:i18n("None")},
                { key:1, label:i18n("Track gain")},
                { key:2, label:i18n("Album gain")},
                { key:3, label:i18n("Smart gain")}
                ];
            this.alarmShuffeItems=[
                { key:0, label:i18n("Don't shuffle")},
                { key:1, label:i18n("Shuffle by track")},
                { key:2, label:i18n("Shuffle by album")},
                ];
            DAYS_OF_WEEK = [i18n('Sun'), i18n('Mon'), i18n('Tues'), i18n('Weds'), i18n('Thurs'), i18n('Fri'), i18n('Sat')];
            this.trans={dstm:i18n("Don't Stop The Music")};
        },
        update(readName) {
            if (readName) {
                lmsCommand(this.playerId, ["playerpref", "playername", "?"]).then(({data}) => {
                    if (data && data.result && undefined!=data.result._p2 && this.playerName!=data.result._p2) {
                        this.playerName=this.orig.playerName=data.result._p2;
                    }
                });
            }
            lmsCommand(this.playerId, ["playerpref", "transitionType", "?"]).then(({data}) => {
                if (data && data.result && undefined!=data.result._p2) {
                    this.crossfade=this.orig.crossfade=parseInt(data.result._p2);
                }
            });
            lmsCommand(this.playerId, ["playerpref", "transitionSmart", "?"]).then(({data}) => {
                if (data && data.result && undefined!=data.result._p2) {
                    this.smartCrossfade=this.orig.smartCrossfade=1==parseInt(data.result._p2);
                }
            });
            lmsCommand(this.playerId, ["playerpref", "replayGainMode", "?"]).then(({data}) => {
                if (data && data.result && undefined!=data.result._p2) {
                    this.replaygain=this.orig.replaygain=parseInt(data.result._p2);
                }
            });
        },
        goHome() {
            this.close();
            this.$store.commit('closeAllDialogs', true);
        },
        close(longpress) {
            if (longpress && this.showHome) {
                this.goHome();
                return;
            }
            this.pcpShow = false;
            this.pcpPage = null;
            this.pcpExtMode = false;
            this.show=false;
            this.showMenu = false;
            this.playerMenu.show = false;
            this.save();
            this.playerIconUpdate = undefined;
            this.playerId = undefined;
        },
        save() {
            let nameChanged = this.orig.player.name!=this.playerName && !isEmpty(this.playerName);
            if (nameChanged) {
                lmsCommand(this.playerId, ['name', this.playerName]).then(({data}) => {
                    bus.$emit('refreshServerStatus');
                });
            }
            if (this.dstmItems.length>1 && this.dstm!=this.orig.dstm && !isNull(this.dstm)) {
                bus.$emit("dstm", this.playerId, this.dstm);
            }
            if (this.orig.library!=this.library && !isNull(this.library)) {
                lmsCommand(this.playerId, ["material-skin-client", "set-lib", "id:"+this.library]);
            }
            if (this.orig.crossfade!=this.crossfade && !isNull(this.crossfade) && !isNaN(this.crossfade)) {
                lmsCommand(this.playerId, ["playerpref", "transitionType", this.crossfade]);
            }
            if (this.orig.smartCrossfade!=this.smartCrossfade && !isNull(this.smartCrossfade)) {
                lmsCommand(this.playerId, ["playerpref", "transitionSmart", this.smartCrossfade ? 1 : 0]);
            }
            if (this.orig.replaygain!=this.replaygain && !isNull(this.replaygain) && !isNaN(this.replaygain)) {
                lmsCommand(this.playerId, ["playerpref", "replayGainMode", this.replaygain]);
            }
            if (this.orig.alarms.fade!=this.alarms.fade && !isNull(this.alarms.fade)) {
                lmsCommand(this.playerId, ["playerpref", "alarmfadeseconds", this.alarms.fade ? 1 : 0]);
            }
            if (this.orig.alarms.timeout!=this.alarms.timeout && !isNull(this.alarms.timeout) && !isNaN(this.alarms.timeout)) {
                lmsCommand(this.playerId, ["playerpref", "alarmTimeoutSeconds", this.alarms.timeout*60]);
            }
            if (this.orig.alarms.snooze!=this.alarms.snooze && !isNull(this.alarms.snooze) && !isNaN(this.alarms.snooze)) {
                lmsCommand(this.playerId, ["playerpref", "alarmSnoozeSeconds", this.alarms.snooze*60]);
            }
            if (this.orig.alarms.volume!=this.alarms.volume && !isNull(this.alarms.volume) && !isNaN(this.alarms.volume)) {
                lmsCommand(this.playerId, ["playerpref", "alarmDefaultVolume", this.alarms.volume]);
            }

            if (this.orig.player.icon.icon!=this.playerIcon.icon || this.orig.player.icon.svg!=this.playerIcon.svg) {
                lmsCommand(this.playerId, ["playerpref", "plugin.material-skin:icon", JSON.stringify(this.playerIcon)]);
                this.$store.commit('setIcon', {id:this.playerId, icon:this.playerIcon});
                // From icon-mapping.js
                playerIdIconMap[this.playerId]=this.playerIcon;
                setLocalStorageVal("playerIdIconMap", JSON.stringify(playerIdIconMap));
            }

            if (this.orig.player.color!=this.playerColor) {
                // From icon-mapping.js
                playerIdColorMap[this.playerId]=this.playerColor;
                setLocalStorageVal("playerIdColorMap", JSON.stringify(playerIdColorMap));
                lmsCommand(this.playerId, ["playerpref", "plugin.material-skin:color", this.playerColor]);
                this.$store.commit('setColor', {id:this.playerId, color:this.playerColor});
            }

            // Update current player
            if (this.playerId==this.$store.state.player.id) {
                bus.$emit("updatePlayer", this.$store.state.player.id);
            }
            return nameChanged;
        },
        loadAlarms() {
            lmsList(this.playerId, ["alarms"], ["filter:all"], 0).then(({data}) => {
                this.alarms.scheduled = [];
                if (data && data.result && data.result.alarms_loop) {
                    data.result.alarms_loop.forEach(i => {
                        i.enabled = 1 == i.enabled;
                        i.origEnabled = 1 == i.enabled;
                        i.repeat = 1 == i.repeat;
                        i.shufflemode = undefined==i.shufflemode ? 0 : parseInt(i.shufflemode);
                        this.alarms.scheduled.push(i);
                    });
                }
           });
        },
        toggleAllAlarms() {
            lmsCommand(this.playerId, ["playerpref", "alarmsEnabled", this.alarms.on ? 1 : 0]).then(({data}) => {
                lmsCommand(this.playerId, ["playerpref", "alarmsEnabled", "?"]).then(({data}) => {
                    if (data && data.result && undefined!=data.result._p2) {
                        this.alarms.on=this.orig.alarms.on=1==data.result._p2;
                    }
                });
            });
        },
        toggleAlarm(alarm) {
             lmsCommand(this.playerId, ["alarm", "update", "enabled:"+(alarm.origEnabled ? 0 : 1), "id:"+alarm.id]).then(({data}) => {
                this.loadAlarms();
            });
        },
        addAlarm(event) {
            storeClickOrTouchPos(event);
            this.closeAlarmSoundPicker();
            this.alarmDialog = { show: true, id: undefined, time: "00:00", dow:["1", "2", "3", "4", "5"], repeat: false,
                                 url: CURRENT_PLAYLIST, shufflemode: this.alarmShuffeItems[0].key };
        },
        editAlarm(alarm, event) {
            storeClickOrTouchPos(event);
            this.closeAlarmSoundPicker();
            let url = alarm.url;
            if (url===undefined || url===null || url==='' || url==='0' || url===0) {
                url = CURRENT_PLAYLIST;
            }
            this.alarmDialog = { show: true, id: alarm.id, time: formatTime(alarm.time, true), dow: alarm.dow.split(","),
                                 repeat: alarm.repeat, url: url, shufflemode: alarm.shufflemode, enabled: alarm.enabled };
        },
        _alarmCategoryRank(label) {
            let s = String(label || '').toLowerCase();
            if (/current|en cours|courante|play queue/.test(s)) { return 0; }
            if (/favor/.test(s)) { return 10; }
            if (/playlist|listes de lecture|^listes\b/.test(s) && !/en cours|courante/.test(s)) { return 20; }
            // Random mix with media sources (before sound separator)
            if (/random|al[eé]atoire|\bmix\b/.test(s)) { return 25; }
            if (/effet|sound effect/.test(s)) { return 40; }
            if (/alarm|alarme/.test(s)) { return 50; }
            if (/musical/.test(s)) { return 51; }
            if (/naturel|nature/.test(s)) { return 52; }
            if (/\bson|sound/.test(s)) { return 55; }
            return 30;
        },
        _sortAlarmCategoryLabels(labels) {
            let self = this;
            return (labels || []).slice().sort(function(a, b) {
                let ra = self._alarmCategoryRank(a);
                let rb = self._alarmCategoryRank(b);
                if (ra !== rb) { return ra - rb; }
                return String(a).localeCompare(String(b), undefined, { sensitivity: 'base' });
            });
        },
        isAlarmSoundCategory(label) {
            let s = String(label || '').toLowerCase();
            return /effet|sound effect|alarm|alarme|musical|naturel|nature|\bson|sound/.test(s);
        },
        showAlarmSoundSeparatorBefore(cat, cidx) {
            if (!cat || !this.isAlarmSoundCategory(cat.label)) { return false; }
            if (cidx <= 0) { return true; }
            let prev = this.alarmSoundCategories[cidx - 1];
            return !prev || !this.isAlarmSoundCategory(prev.label);
        },
        alarmCategoryIcon(label) {
            let s = String(label || '').toLowerCase();
            if (/current|en cours|courante|play queue/.test(s)) { return 'queue_music'; }
            if (/favor/.test(s)) { return 'favorite'; }
            if (/playlist|listes de lecture|listes/.test(s) && !/en cours/.test(s)) { return 'library_music'; }
            if (/random|al[eé]atoire|mix/.test(s)) { return 'shuffle'; }
            if (/sound|son|nature|alarm|effet|musical/.test(s)) { return 'graphic_eq'; }
            if (/radio/.test(s)) { return 'radio'; }
            if (/podcast/.test(s)) { return 'podcasts'; }
            return 'folder';
        },
        openAlarmSoundPicker() {
            if (!this.alarmDialog || !this.alarmDialog.show) { return; }
            this.alarmSoundPicker.category = null;
            this.alarmSoundPicker.show = true;
        },
        closeAlarmSoundPicker() {
            if (this.alarmSoundPicker) {
                this.alarmSoundPicker.show = false;
                this.alarmSoundPicker.category = null;
            }
        },
        openAlarmSoundCategory(label) {
            if (!label) { return; }
            this.alarmSoundPicker.category = label;
            this.$nextTick(function() {
                let sc = this.$refs.alarmSoundPickerList;
                if (sc) {
                    try { sc.scrollTop = 0; } catch (e) {}
                }
            }.bind(this));
        },
        alarmSoundPickerBack() {
            this.alarmSoundPicker.category = null;
            this.$nextTick(function() {
                let sc = this.$refs.alarmSoundPickerList;
                if (sc) {
                    try { sc.scrollTop = 0; } catch (e) {}
                }
            }.bind(this));
        },
        selectAlarmSound(opt) {
            if (!opt || !this.alarmDialog) { return; }
            this.alarmDialog.url = opt.key;
            this.closeAlarmSoundPicker();
        },
        saveAlarm() {
            var parts = this.alarmDialog.time.split(":");
            var time = (parseInt(parts[0])*60*60)+(parseInt(parts[1])*60);
            var cmd = ["alarm"];
            if (this.alarmDialog.id) {
                cmd.push("update");
                cmd.push("id:"+this.alarmDialog.id);
                cmd.push("enabled:"+(this.alarmDialog.enabled ? 1 : 0));
            } else {
                cmd.push("add");
                cmd.push("enabled:1");
            }

            cmd.push("time:"+time);
            cmd.push("dow:"+this.alarmDialog.dow.join(","));
            cmd.push("url:"+(CURRENT_PLAYLIST==this.alarmDialog.url ? "0" : this.alarmDialog.url));
            cmd.push("repeat:"+(this.alarmDialog.repeat ? 1 : 0));
            cmd.push("shufflemode:"+this.alarmDialog.shufflemode);
            lmsCommand(this.playerId, cmd).then(({data}) => {
                this.loadAlarms();
            });
            this.closeAlarmSoundPicker();
            this.alarmDialog.show = false;
        },
        deleteAlarm(alarm, event) {
            storeClickOrTouchPos(event);
            confirm(i18n("Delete alarm?"), i18n('Delete')).then(res => {
                if (res) {
                    lmsCommand(this.playerId, ["alarm", "delete", "id:"+alarm.id]).then(({data}) => {
                        this.loadAlarms();
                    });
                }
            });
        },
        i18n(str) {
            if (this.show) {
                return i18n(str);
            } else {
                return str;
            }
        },
        setSleep(event) {
            this.showMenu = false;
            storeClickOrTouchPos(event);
            bus.$emit('dlg.open', 'sleep', {id: this.playerId, name: this.playerName});
        },
        setIcon(event) {
            storeClickOrTouchPos(event);
            bus.$emit('dlg.open', 'icon', {id: this.playerId, name: this.playerName, icon:this.playerIcon});
        },
        cancelSleepTimer() {
            this.sleepTime = undefined;
            if (undefined!==this.sleepTimer) {
                clearInterval(this.sleepTimer);
                this.sleepTimer = undefined;
            }
        },
        controlSleepTimer(timeLeft) {
            if (undefined!=timeLeft && timeLeft>1) {
                timeLeft = Math.floor(timeLeft);
                if (this.timeLeft!=timeLeft) {
                    this.cancelSleepTimer();
                    this.sleepTime = timeLeft;
                    this.timeLeft = this.sleepTime;
                    this.start = new Date();

                    this.sleepTimer = setInterval(function () {
                        var current = new Date();
                        var diff = (current.getTime()-this.start.getTime())/1000.0;
                        this.sleepTime = this.timeLeft - diff;
                        if (this.sleepTime<=0) {
                            this.sleepTime = undefined;
                                this.cancelSleepTimer();
                        }
                    }.bind(this), 1000);
                }
            } else {
                this.cancelSleepTimer();
            }
        },
        showExtraSettings() {
            this.showMenu = false;
            if (this.save()) {
                // Name was changed, so allow a little time for this to be processed
                setTimeout(function () { this.openExtraSettings() }.bind(this), 250);
            } else {
                // No name change, so can show straight away...
                this.openExtraSettings();
            }
        },
        showPresetsEditor() {
            this.showMenu = false;
            if (this.save()) {
                setTimeout(function() {
                    bus.$emit('dlg.open', 'presetseditor', this.playerId, this.playerName);
                }.bind(this), 250);
            } else {
                bus.$emit('dlg.open', 'presetseditor', this.playerId, this.playerName);
            }
        },
        showScenesEditor() {
            this.showMenu = false;
            if (this.save()) {
                setTimeout(function() {
                    bus.$emit('dlg.open', 'sceneseditor', this.playerId, this.playerName);
                }.bind(this), 250);
            } else {
                bus.$emit('dlg.open', 'sceneseditor', this.playerId, this.playerName);
            }
        },
        showPcp() {
            this.showMenu = false;
            this.pcpPage = null;
            this.pcpShow = true;
            this.loadComponents();
        },
        componentIcon(id) {
            return id === 'remote' ? 'vpn_key' : 'settings_bluetooth';
        },
        loadComponents() {
            var self = this;
            lmsCommand('', ['material-skin', 'pcp-components']).then(function(resp) {
                var result = resp && resp.data && resp.data.result;
                self.pcpComponents = (result && result.components_loop) || [];
            }).catch(function() {});
        },
        setComponent(item, on) {
            if (!item) {
                return;
            }
            var want = on ? 1 : 0;
            if (item.on == want) {
                return;
            }
            var self = this;
            lmsCommand('', ['material-skin', 'pcp-component', 'id:' + item.id, 'on:' + want]).then(function(resp) {
                var result = resp && resp.data && resp.data.result;
                if (result && result.ok && result.id === item.id) {
                    item.on = result.on;
                    item.detail = result.detail || '';
                    return;
                }
                self.loadComponents();
            }).catch(function() {
                self.loadComponents();
            });
        },
        openPcpPage(page) {
            this.pcpExtMode = false;
            this.pcpExtFilter = '';
            this.pcpPage = page;
            if (page && page.id === 'extensions') {
                this.loadExtensions();
            }
        },
        loadExtensions() {
            var self = this;
            this.pcpExtMode = 'check';
            lmsCommand('', ['material-skin', 'pcp-extensions']).then(function(resp) {
                if (!self.pcpPage || self.pcpPage.id !== 'extensions') {
                    return;
                }
                var result = resp && resp.data && resp.data.result;
                var addr = result && result.addr ? String(result.addr) : '';
                var host = self.pcpHost || '';
                var pageHost = window.location.hostname || '';
                if (result && result.ok && (host === addr || host === pageHost)) {
                    self.pcpExt = result.extensions_loop || [];
                    self.pcpExtMode = true;
                    return;
                }
                self.pcpExtMode = false;
            }).catch(function() {
                if (self.pcpPage && self.pcpPage.id === 'extensions') {
                    self.pcpExtMode = false;
                }
            });
        },
        extLine(item) {
            if (item.locked == 1) {
                return i18n('Required. It stays on.');
            }
            if (item.onboot == 1 && item.loaded == 1) {
                return i18n('Starts at boot. Loaded now.');
            }
            if (item.onboot == 1) {
                return i18n('Starts at boot.');
            }
            if (item.loaded == 1) {
                return i18n('Loaded now. Off at the next boot.');
            }
            return i18n('Off.');
        },
        setExt(item, on) {
            if (!item || item.locked == 1) {
                return;
            }
            var want = on ? 1 : 0;
            if (item.onboot == want) {
                return;
            }
            var self = this;
            lmsCommand('', ['material-skin', 'pcp-extension', 'name:' + item.name, 'on:' + want]).then(function(resp) {
                var result = resp && resp.data && resp.data.result;
                if (result && result.ok && result.name === item.name) {
                    item.onboot = result.onboot;
                    item.loaded = result.loaded;
                    return;
                }
                self.loadExtensions();
            }).catch(function() {
                self.loadExtensions();
            });
        },
        pcpBack() {
            if (this.pcpPage) {
                this.pcpPage = null;
                this.pcpExtMode = false;
                return;
            }
            this.pcpShow = false;
        },
        showBluetooth() {
            this.showMenu = false;
            if (this.save()) {
                setTimeout(function() {
                    bus.$emit('dlg.open', 'bluetooth', this.playerId, this.playerName);
                }.bind(this), 250);
            } else {
                bus.$emit('dlg.open', 'bluetooth', this.playerId, this.playerName);
            }
        },
        openExtraSettings() {
            bus.$emit('dlg.open', 'iframe', '/material/settings/player/basic.html?player='+this.playerId, i18n('Extra player settings')+SEPARATOR+this.playerName, undefined, IFRAME_HOME_CLOSES_DIALOGS, this.playerId);
        },
        showConfig() {
            this.showMenu = false;
            bus.$emit('dlg.open', 'iframe', this.playerLink, i18n("Configuration")+SEPARATOR+this.playerName, undefined, IFRAME_HOME_CLOSES_DIALOGS);
        },
        doCustomAction(action, player) {
            performCustomAction(action, player);
        },
        fetchPlugins() {
            this.plugins=[];
            lmsList(this.playerId, ["menu", "items"], ["direct:1"]).then(({data}) => {
                if (data && data.result && data.result.item_loop) {
                    logJsonMessage("RESP", data);
                    for (var idx=0, loop=data.result.item_loop, loopLen=loop.length; idx<loopLen; ++idx) {
                        let item = loop[idx];
                        if (item.node=="settingsPlayer") {
                            // With Denon plugin, only want this section for players with this enabled. As a work-around for now,
                            // the plugin will set actions.go.player to an array of enabled player IDs.
                            // So if this is not an array (i.e. some other plugin), or this array contains playerId then use
                            // See #583
                            if (undefined==item.actions || undefined==item.actions.go || undefined==item.actions.go.player || !Array.isArray(item.actions.go.player) || item.actions.go.player.indexOf(this.playerId)>=0) {
                                item.title=item.text;
                                item.text=undefined;
                                item.pinned=false;
                                mapIcon(item);
                                this.plugins.push(item);
                            }
                        }
                    }
                    this.setPinned();
                }
            });
        },
        pluginPressed(longpress, el) {
            let i = parseInt(el.id.split("-")[0]);
            if (i>=0 && i<=this.plugins.length) {
                if (longpress) {
                    let item = this.plugins[i];
                    let copy = JSON.parse(JSON.stringify(item));
                    copy.type = "settingsPlayer";
                    copy.players = undefined==item.actions.go || undefined==item.actions.go.player || !Array.isArray(item.actions.go.player)
                        ? undefined : item.actions.go.player;
                    bus.$emit("pin", copy, !this.plugins[i].pinned);
                } else {
                    this.showPlugin(i);
                }
            }
        },
        showPlugin(idx) {
            this.showMenu = false;
            bus.$emit('dlg.open', 'playersettingsplugin', this.playerId, this.playerName, this.plugins[idx], this.showHome);
        },
        setPinned() {
            if (this.plugins.length<1) {
                return;
            }
            let browseTop = JSON.parse(getLocalStorageVal("topItems", "[]"));
            let ids = new Set();
            for (let i=0, len=browseTop.length; i<len; ++i) {
                ids.add(browseTop[i].id);
            }
            for (let i=0, len=this.plugins.length; i<len; ++i) {
                this.plugins[i].pinned=ids.has(this.plugins[i].id);
            }
        },
        openPlayerMenu(event) {
            this.playerMenu={show:true, x:event.clientX};
        },
        setPlayer(player) {
            if (player.id==this.playerId) {
                return;
            }
            this.save();
            this.playerSettings(player);
            let elem = document.getElementById("player-settings");
            if (elem) {
                setElemScrollTop(elem, 0);
            }
        },
        mouseDown(ev) {
            toolbarMouseDown(ev);
        },
        bindNumericInputs() {
            var root = document.getElementById('player-settings');
            if (!root) { return; }
            var inputs = root.querySelectorAll('input[type="number"]');
            for (var i=0; i<inputs.length; ++i) {
                inputs[i].setAttribute('inputmode', 'numeric');
                inputs[i].setAttribute('pattern', '[0-9]*');
                inputs[i].setAttribute('enterkeyhint', 'done');
            }
        }
    },
    filters: {
        formatAlarm: function (value, twentyFourHour) {
            var days=[];
            // LMS has Sun->Sat, but I prefer Mon->Sun. So, if Sun is used, place at end
            var haveSun=false;
            value.dow.split(",").sort().forEach(d => {
                if (d==='0') {
                    haveSun=true;
                } else {
                    days.push(DAYS_OF_WEEK[d]);
                }
            });
            if (haveSun) {
                days.push(DAYS_OF_WEEK[0]);
            }
            return formatTime(value.time, twentyFourHour)+" "+days.join(", ")+(value.repeat ? " (" + i18n("Repeat") + ")" : "");
        },
        displayTime: function (value) {
            if (undefined==value) {
                return '';
            }
            return '('+formatSeconds(Math.floor(value))+')';
        },
        svgIcon: function (name, dark) {
            return "/material/svg/"+name+"?c="+(dark ? LMS_DARK_SVG : LMS_LIGHT_SVG)+"&r="+LMS_MATERIAL_REVISION;
        }
    },
    watch: {
        'pcpShow': function(val) {
            this.$store.commit('dialogOpen', {name:'pcp', shown:val});
        },
        'show': function(val) {
            this.$store.commit('dialogOpen', {name:'playersettings', shown:val});
            if (val) {
                this.$nextTick(this.bindNumericInputs);
            }
        },
        showAlarms: function(val) {
            if (val) {
                this.$nextTick(this.bindNumericInputs);
            }
        },
        'alarmDialog.show': function(val) {
            this.$store.commit('dialogOpen', {name:'alarm', shown:val});
            if (!val) {
                this.closeAlarmSoundPicker();
            }
        },
        'alarmSoundPicker.show': function(val) {
            this.$store.commit('dialogOpen', {name:'alarmsound', shown:val});
            if (!val && this.alarmSoundPicker) {
                this.alarmSoundPicker.category = null;
            }
        },
        'showMenu': function(val) {
            this.$store.commit('menuVisible', {name:'playersettings', shown:val});
        },
        'playerMenu.show': function(val) {
            this.$store.commit('menuVisible', {name:'playersettings-player', shown:val});
        }
    }
})

