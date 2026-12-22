/**
 * LMS-Material
 *
 * Copyright (c) 2018-2026 Craig Drummond <craig.p.drummond@gmail.com>
 * MIT license.
 */
'use strict';

Vue.component('lms-ui-settings', {
    template: `
<div>
<v-dialog v-model="show" v-if="show" persistent no-click-animation scrollable fullscreen>
 <v-card>
  <v-card-title class="settings-title">
   <v-toolbar app-data class="dialog-toolbar" @mousedown="mouseDown" id="uisettings-toolbar">
    <lms-windowcontrols v-if="queryParams.nativeTitlebar && queryParams.tbarBtnsPos=='l'"></lms-windowcontrols>
    <div class="drag-area-left"></div>
    <v-btn flat icon @click.stop="close" :title="ttShortcutStr(i18n('Go back'), 'esc')"><v-icon>{{BACK_ICON}}</v-icon></v-btn>
    <v-toolbar-title class="msk-settings-toolbar-title">{{width>=600 ? TB_UI_SETTINGS.title+serverName : TB_UI_SETTINGS.title}}</v-toolbar-title>
    <v-icon v-if="saveOk" class="settings-save-ok" :title="i18n('Saved')">check</v-icon>
    <v-spacer class="drag-area"></v-spacer>
    <v-list-tile v-if="width>=600" style="margin-right:-5px!important">
     <v-list-tile-content @click="advanced = !advanced" class="switch-label">
      <v-list-tile-title>{{i18n('All options')}}</v-list-tile-title>
     </v-list-tile-content>
     <v-list-tile-action style="padding-top:8px; min-width:40px!important"><m3-switch v-model="advanced"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <div class="drag-area-right"></div>
    <lms-windowcontrols v-if="queryParams.nativeTitlebar && queryParams.tbarBtnsPos=='r'"></lms-windowcontrols>
   </v-toolbar>
  </v-card-title>
  <v-card-text>
   <v-list two-line subheader class="settings-list">
    <v-header class="dialog-section-header">{{i18n('General')}}</v-header>
    <v-list-tile v-if="width<600" class="msk-settings-all-options">
     <v-list-tile-content @click="advanced = !advanced" class="switch-label">
      <v-list-tile-title>{{i18n('All options')}}</v-list-tile-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="advanced"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="width<600"></v-divider>

    <v-list-tile>
     <v-select menu-props="auto" :items="themes" :label="i18n('Theme')" v-model="theme" item-text="label" item-value="key" @change="onThemeChanged"></v-select>
    </v-list-tile>
    <v-divider></v-divider>
    <v-list-tile>
     <v-list-tile-content>
      <v-select menu-props="auto" :items="themeModes" :label="i18n('Light / Dark mode')" v-model="themeMode" item-text="label" item-value="key" :disabled="!themeModeEnabled" @change="onThemeModeChanged"></v-select>
      <v-list-tile-sub-title v-if="!themeModeEnabled" class="subtext">{{i18n('Not available for the selected theme (no light and dark variants).')}}</v-list-tile-sub-title>
     </v-list-tile-content>
    </v-list-tile>
    <v-divider></v-divider>
    <v-list-tile>
     <v-list-tile-content>
      <v-select style="width:100%" menu-props="auto" :items="colorUsages" :label="i18n('Color')" v-model="colorUsage" item-text="label" item-value="key" @change="if(colorUsage==COLOR_USE_STANDARD) color=LMS_DEFAULT_COLOR"></v-select>
      <div class="color-grid" v-if="colorUsage==COLOR_USE_STANDARD">
       <template v-for="(item, index) in colorList.colors">
        <div v-if="item.lcolor" @click="setColor(item.key)" :style="{'background':'linear-gradient(to right,'+item.lcolor+' 0%, '+item.lcolor+' 50%, '+item.color+' 50%, '+item.color+' 100%)'}" class="color-circle" v-bind:class="{'selected-color-circle':item.key==color}"></div>
        <div v-else-if="item.color" @click="setColor(item.key)" :style="{'background-color':item.color}" class="color-circle" v-bind:class="{'selected-color-circle':item.key==color}"></div>
       </template>
       <div v-for="(item, index) in userColors" @click="setColor(item.key)" :style="{'background-color':item.color}" class="color-circle" v-bind:class="{'selected-color-circle':item.key==color}"></div>
      </div>
     </v-list-tile-content>
    </v-list-tile>
    <v-divider></v-divider>

    <v-list-tile>
     <v-list-tile-content @click="colorToolbars = !colorToolbars" class="switch-label">
      <v-list-tile-title>{{i18n('Color toolbars')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('Use chosen color for toolbars.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="colorToolbars"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider></v-divider>

    <v-list-tile v-if="cMixSupported && allowTint">
    <v-list-tile-content @click="tinted = !tinted" class="switch-label">
     <v-list-tile-title>{{i18n('Tint background')}}</v-list-tile-title>
     <v-list-tile-sub-title>{{i18n('Tint background with chosen color.')}}</v-list-tile-sub-title>
    </v-list-tile-content>
    <v-list-tile-action><m3-switch v-model="tinted"></m3-switch></v-list-tile-action>
   </v-list-tile>
   <v-divider v-if="cMixSupported && allowTint"></v-divider>
    <v-list-tile v-if="cMixSupported && allowTint && tinted">
     <v-select :items="tintedSourceItems" :label="i18n('Tint source')" v-model="tintedSource" item-text="label" item-value="key"></v-select>
     <v-list-tile-sub-title>{{i18n('Chosen color uses the color selected above. Navigation context uses colors from the current album, artist or playlist page.')}}</v-list-tile-sub-title>
    </v-list-tile>
    <v-divider v-if="cMixSupported && allowTint && tinted"></v-divider>

    <v-list-tile>
     <v-select :items="layoutItems" :label="i18n('Application layout')" v-model="layout" :disabled="layoutUrlLocked" item-text="label" item-value="key"></v-select>
     <v-list-tile-sub-title v-if="layoutUrlLocked" class="subtext">{{i18n("Locked by URL parameter")}}</v-list-tile-sub-title>
    </v-list-tile>
    <v-divider></v-divider>

    <v-list-tile v-if="advanced">
     <v-select :items="mobileBars" :label="i18n('Mobile layout now-playing bar')" v-model="mobileBar" item-text="label" item-value="key"></v-select>
    </v-list-tile>
    <v-divider v-if="advanced"></v-divider>
    <v-list-tile id="uisettings-npviz">
     <v-list-tile-content>
      <v-select menu-props="auto" :items="npVisualizers" :label="i18n('Now-playing bar visualizer')" v-model="npVisualizer" item-text="label" item-value="key"></v-select>
      <v-list-tile-sub-title class="subtext">{{i18n('Shown only when the app sends audio data (e.g. LyrPlay). Long-press the bar to change style.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
    </v-list-tile>
    <v-divider></v-divider>
    <!-- Always visible: primary mobile shortcut-bar UX (not buried under All options) -->
    <v-list-tile>
     <v-list-tile-content @click="autoCollapseShortcuts = !autoCollapseShortcuts" class="switch-label">
      <v-list-tile-title>{{i18n('Auto-collapse shortcuts')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('On mobile, automatically collapse the shortcut bar while scrolling. Scroll up, or wait a moment, to show it again.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="autoCollapseShortcuts"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-list-tile class="settings-slider-tile">
     <v-list-tile-content>
      <v-list-tile-title>{{i18n('Shortcut size')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('Size of the mobile shortcut bar. Drag an item from the library onto the bar to pin it.')}}</v-list-tile-sub-title>
      <div v-if="useShortcutSegments" class="msk-ios-segments" role="radiogroup" :aria-label="i18n('Shortcut size')">
       <button type="button" class="msk-ios-segment" v-for="opt in shortcutSizeOptions" :key="opt.value" role="radio"
         :aria-checked="shortcutSize===opt.value ? 'true' : 'false'"
         :class="{'msk-ios-segment--on': shortcutSize===opt.value}"
         :title="opt.title"
         @click="shortcutSize=opt.value; previewShortcutSize(opt.value)">{{opt.short}}</button>
      </div>
      <template v-else>
       <v-slider class="uisettings-shortcut-size" v-model="shortcutSize" min="1" max="5" step="1" ticks="always" tick-size="4" @input="previewShortcutSize"></v-slider>
       <div class="uisettings-shortcut-size-ticks subtext">
        <span>{{i18n('XS')}}</span><span>{{i18n('S')}}</span><span>{{i18n('M')}}</span><span>{{i18n('L')}}</span><span>{{i18n('XL')}}</span>
       </div>
      </template>
     </v-list-tile-content>
    </v-list-tile>
    <v-list-tile>
     <v-select menu-props="auto" :items="contextMenuStyles" :label="i18n('Item menus')" v-model="mobileContextStyle" item-text="label" item-value="key" @change="commitMobileContextStyle"></v-select>
    </v-list-tile>
    <v-list-tile-sub-title style="padding-bottom:12px">{{i18n('On mobile, long-press can open a bottom drawer or a classic context menu.')}}</v-list-tile-sub-title>
    <v-list-tile v-if="!desktopLayout">
     <v-select menu-props="auto" :items="npDetailStyles" :label="i18n('Now playing details')" v-model="npMobileDetailStyle" item-text="label" item-value="key"></v-select>
    </v-list-tile>
    <v-list-tile-sub-title v-if="!desktopLayout" style="padding-bottom:12px">{{i18n('Lyrics, artist, and album can follow the controls, or stay on their own cards.')}}</v-list-tile-sub-title>
    <v-divider></v-divider>

    <v-list-tile v-if="advanced">
     <v-select :items="fontSizes" :label="i18n('Font size')" v-model="fontSize" item-text="label" item-value="key"></v-select>
    </v-list-tile>
    <v-divider v-if="advanced"></v-divider>

    <v-list-tile v-if="advanced">
     <v-select :items="volumeSteps" :label="i18n('Volume step')" v-model="volumeStep" item-text="label" item-value="value"></v-select>
    </v-list-tile>
    <v-divider v-if="advanced"></v-divider>

    <v-list-tile v-if="mediaControlsSupported && advanced">
     <v-list-tile-content @click="mediaControls = !mediaControls" class="switch-label">
      <v-list-tile-title>{{IS_MOBILE ? i18n('Lock screen and notifications') : i18n('Media keys and notifications')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{IS_MOBILE ? i18n('Show playback controls on lock screen and in notification area.') : i18n('Allow control via media keys.')}} <v-btn flat icon style="margin-top:4px;height:18px;width:18px; opacity:var(--sub-opacity)" @click.stop="mediaControlsInfo($event)"><v-icon small>help_outline</v-icon></v-btn</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="mediaControls"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="mediaControlsSupported && advanced"></v-divider>

    <v-list-tile v-if="!IS_MOBILE && advanced">
     <v-list-tile-content @click="keyboardControl = !keyboardControl" class="switch-label">
      <v-list-tile-title>{{i18n('Keyboard shortcuts')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n("Enable keyboard shortcuts.")}} <v-btn flat icon style="margin-top:4px;height:18px;width:18px; opacity:var(--sub-opacity)" @click.stop="keyboardInfo($event)"><v-icon small>help_outline</v-icon></v-btn</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="keyboardControl"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="!IS_MOBILE && advanced"></v-divider>

    <v-list-tile>
     <v-list-tile-content @click="roundCovers = !roundCovers" class="switch-label">
      <v-list-tile-title>{{i18n('Round covers')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('Round the corners of cover-art, etc.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="roundCovers"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider></v-divider>

    <v-list-tile v-if="advanced">
     <v-list-tile-content @click="useDefaultBackdrops = !useDefaultBackdrops" class="switch-label">
      <v-list-tile-title>{{i18n('Use default backgrounds')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('If background images have been enabled (see options below), then use a default image if there is no current image.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="useDefaultBackdrops"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="advanced"></v-divider>

    <v-list-tile v-if="LMS_STATS_ENABLED && advanced">
     <v-list-tile-content @click="showRating = !showRating" class="switch-label">
      <v-list-tile-title>{{i18n('Show rating')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('Display rating stars.')}}{{undefined==LMS_P_RP  ? (" "+i18n("NOTE: Changing ratings requires an additional plugin.")) : ""}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="showRating"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="LMS_STATS_ENABLED && advanced"></v-divider>

    <v-list-tile>
     <v-select :items="homeButtonValues" :label="i18n('Show home button')" v-model="homeButton" item-text="label" item-value="key"></v-select>
    </v-list-tile>
    <v-list-tile-sub-title style="padding-bottom:16px">{{i18n("When navigating into lists, show a home button to quickly navigate to the main (home) screen. Otherwise you can click on the title to show a menu that contains 'Home'.")}}</v-list-tile-sub-title>
    <v-divider v-if="advanced && (showMoveDialogs || hasPassword)"></v-divider>

    <v-list-tile v-if="showMoveDialogs && advanced">
     <v-list-tile-content @click="moveDialogs = !moveDialogs" class="switch-label">
      <v-list-tile-title>{{i18n('Reposition dialogs')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('On larger displays, attempt to move dialogs closer to the associated item.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="moveDialogs"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="hasPassword && advanced"></v-divider>

    <v-list-tile v-if="hasPassword && advanced">
     <v-text-field :label="i18n('Settings password')" clearable autocorrect="off" v-model="password" class="lms-search" :append-icon="showPassword ? 'visibility_off' : 'visibility'" @click:append="() => (showPassword = !showPassword)" :type="showPassword ? 'text' : 'password'"></v-text-field>
    </v-list-tile>

    <div class="dialog-padding"></div>
    <v-header class="dialog-section-header">{{i18n('Browse')}}</v-header>

    <v-list-tile v-if="advanced">
     <v-list-tile-content @click="sortFavorites = !sortFavorites" class="switch-label">
      <v-list-tile-title>{{i18n('Sort favorites list')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('Alphabetically sort favorites, rather than server supplied order.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="sortFavorites"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="advanced"></v-divider>

    <v-list-tile v-if="advanced">
     <v-list-tile-content @click="browseBackdrop = !browseBackdrop" class="switch-label">
      <v-list-tile-title>{{i18n('Draw background')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('Use artist or cover images as background.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="browseBackdrop"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="advanced"></v-divider>

    <v-list-tile v-if="advanced">
     <v-list-tile-content @click="browseTechInfo = !browseTechInfo" class="switch-label">
      <v-list-tile-title>{{i18n('Display technical info')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('Show file type, bitrate, etc.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="browseTechInfo"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="advanced"></v-divider>

    <v-list-tile>
     <v-list-tile-content @click="browseContext = !browseContext" class="switch-label">
      <v-list-tile-title>{{i18n('Show artist context, etc.')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n("Show 'performed by', 'from', etc. when listing track details (e.g. Title by Artist from Album).")}}</v-list-tile-sub-title>
     </v-list-tile-content>
    <v-list-tile-action><m3-switch v-model="browseContext"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider></v-divider>

    <v-list-tile v-if="advanced">
     <v-list-tile-content @click="gridPerView = !gridPerView" class="switch-label">
      <v-list-tile-title>{{i18n('Save list/grid per view')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('Save the choice of list or grid separately per view type (home screen, artists, etc.), otherwise the same setting will be used for all applicable views.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="gridPerView"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="advanced"></v-divider>

    <v-list-tile>
     <v-list-tile-content @click="browseSearch = !browseSearch" class="switch-label">
      <v-list-tile-title>{{i18n('Show search button')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('Show floating search button bottom right.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="browseSearch"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider></v-divider>
    <v-list-tile>
     <v-list-tile-content @click="browseCatalogHeader = !browseCatalogHeader" class="switch-label">
      <v-list-tile-title>{{i18n('Catalog page headers')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('For albums, artists and playlists with artwork: show cover, extracted color blend, title, description, Play and Shuffle.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="browseCatalogHeader"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider></v-divider>
    <v-list-tile v-if="browseCatalogHeader">
     <v-list-tile-content @click="browseCatalogTintToolbar = !browseCatalogTintToolbar" class="switch-label">
      <v-list-tile-title>{{i18n('Color main header from artwork')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('Tint the top toolbar with the dominant color extracted from the page artwork.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="browseCatalogTintToolbar"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="browseCatalogHeader"></v-divider>
    <v-list-tile>
     <v-list-tile-content @click="browseHomeSplit = !browseHomeSplit" class="switch-label">
      <v-list-tile-title>{{i18n('Keep home list fixed')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('On wide screens (tablet landscape and similar), keep the home listing fixed on the left while browsing content on the right.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="browseHomeSplit"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider></v-divider>

    <v-list-tile>
     <v-select :items="jumplistSideOptions" :label="i18n('A–Z index position')" v-model="jumplistSide" item-text="label" item-value="value"></v-select>
    </v-list-tile>
    <v-list-tile class="settings-note">
     <p>{{i18n('Show the letter index on the left or right edge of lists (browse, play queue, My Music panel).')}}</p>
    </v-list-tile>
    <v-divider></v-divider>

    <v-list-tile>
     <v-list-tile-content class="switch-label">
      <v-list-tile-title>{{i18n('Home screen items')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n("Check the standard items which you wish to appear on the home screen.")}} {{i18n("The order of 'Scrollable list' items can be changed, here, by drag and drop.")}} {{i18n("(NOTE: These lists are only shown when using the grid view. If 'Explore' is not selected, then it will appear as a standard grid at the end. 'Categories' configures the standard items shown in 'Explore'.)")}}</v-list-tile-sub-title>
     <v-list-tile-content/>
    </v-list-tile>

    <div style="padding-left:12px">{{i18n('Scrollable lists')}} <v-btn @click.stop="showDetailedHomeDialog($event)" flat icon class="settings-list-checkbox-action"><v-icon>settings</v-icon></v-btn></div>
    <div v-if="haveScrollableLists" id="ui-settings-scrollable-list" class="msk-sortable-host">
     <template v-for="(item, index) in detailedHomeItems">
      <div v-if="'std_favorites'!=item || !sortFavorites" :key="'ui-sort-'+item" class="ui-settings-sort-row" :data-msk-index="index">
       <v-list-tile class="settings-list-thin-item">
        <div class="ui-settings-sort-handle" @click.stop.prevent :title="i18n('Drag to reorder')"><v-icon>drag_handle</v-icon></div>
        <v-avatar>
         <v-icon v-if="undefined!=detailedHomeValues[item].icon">{{detailedHomeValues[item].icon}}</v-icon>
         <img v-else-if="detailedHomeValues[item].svg" class="svg-img" :src="detailedHomeValues[item].svg | svgIcon(darkUi)"></img>
        </v-avatar>
        <div class="ui-settings-sort-label">{{detailedHomeValues[item].title}}</div>
       </v-list-tile>
      </div>
     </template>
    </div>
    <v-list-tile-sub-title v-else style="padding-left:12px">{{i18n("No scrollable lists have been enabled. Use the 'cog' icon (above) to select the lists you would like to appear on the home screen.")}}</v-list-tile-sub-title>
    <div class="dialog-padding"></div>
    <div style="padding-left:12px">{{i18n('Categories')}}</div>
    <template v-for="(item, index) in showItems">
     <div style="display:flex" v-if="item.id!=TOP_RADIO_ID || !lmsOptions.combineAppsAndRadio">
      <v-checkbox v-model="item.show" :label="item.name" class="settings-list-checkbox"></v-checkbox>
      <v-btn v-if="item.id==TOP_MYMUSIC_ID" @click.stop="showBrowseModesDialog($event)" flat icon class="settings-list-checkbox-action"><v-icon>settings</v-icon></v-btn>
     </div>
    </template>

    <div class="dialog-padding"></div>
    <v-header class="dialog-section-header">{{i18n('Now Playing')}}</v-header>

    <v-list-tile>
     <v-list-tile-content @click="nowPlayingTrackNum = !nowPlayingTrackNum" class="switch-label">
      <v-list-tile-title>{{i18n('Show track number')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n("Show track number next to title.")}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="nowPlayingTrackNum"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider></v-divider>

    <v-list-tile v-if="SUPPORTS_TOUCH">
     <v-list-tile-content @click="swipeChangeTrack = !swipeChangeTrack" class="switch-label">
      <v-list-tile-title>{{i18n('Swipe to change track')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n("Swipe left and right (on cover in mobile layout) to change track.")}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="swipeChangeTrack"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="SUPPORTS_TOUCH"></v-divider>

    <v-list-tile v-if="SUPPORTS_TOUCH">
     <v-list-tile-content @click="swipeVolume = !swipeVolume" class="switch-label">
      <v-list-tile-title>{{i18n('Swipe to change volume')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n("Swipe up and down to change current volume.")}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="swipeVolume"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="SUPPORTS_TOUCH"></v-divider>

    <v-list-tile v-if="advanced">
     <v-select :items="skipSecondsOptions" :label="i18n('Skip backward')" v-model="skipBSeconds" item-text="label" item-value="value"></v-select>
    </v-list-tile>
    <v-divider v-if="advanced"></v-divider>
    <v-list-tile v-if="advanced">
     <v-select :items="skipSecondsOptions" :label="i18n('Skip forward')" v-model="skipFSeconds" item-text="label" item-value="value"></v-select>
    </v-list-tile>
    <v-divider v-if="advanced"></v-divider>

    <v-list-tile v-if="advanced">
     <v-list-tile-content @click="nowPlayingClock = !nowPlayingClock" class="switch-label">
      <v-list-tile-title>{{i18n('Show current date and time')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n("Show current date and time in main toolbar if there is sufficient space.")}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="nowPlayingClock"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="advanced"></v-divider>

    <v-list-tile v-if="advanced">
     <v-list-tile-content @click="nowPlayingBackdrop = !nowPlayingBackdrop" class="switch-label">
      <v-list-tile-title>{{i18n('Draw background')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('Use cover of current track as background.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="nowPlayingBackdrop"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="advanced"></v-divider>

    <v-list-tile v-if="advanced">
     <v-list-tile-content @click="nowPlayingFull = !nowPlayingFull" class="switch-label">
      <v-list-tile-title>{{i18n('Use full screen for background')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('Cover whole view (including toolbars, etc.) with background image.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="nowPlayingFull"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="advanced"></v-divider>

    <v-list-tile v-if="advanced">
     <v-list-tile-content @click="techInfo = !techInfo" class="switch-label">
      <v-list-tile-title>{{i18n('Display technical info')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('Show file type, bitrate, etc.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="techInfo"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="advanced"></v-divider>

    <v-list-tile>
     <v-list-tile-content @click="nowPlayingContext = !nowPlayingContext" class="switch-label">
      <v-list-tile-title>{{i18n('Show artist context, etc.')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n("Show 'performed by', 'from', etc. when listing track details (e.g. Title by Artist from Album).")}}</v-list-tile-sub-title>
     </v-list-tile-content>
    <v-list-tile-action><m3-switch v-model="nowPlayingContext"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="LMS_P_MAI"></v-divider>

    <v-list-tile v-if="LMS_P_MAI">
     <v-list-tile-content @click="maiIntegrated = !maiIntegrated" class="switch-label">
      <v-list-tile-title>{{i18n('Music Artist Info in now playing')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('When enabled, artist and album info are swiped as cards inside now playing. When disabled, Music Artist Info opens as a separate panel from the toolbar.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="maiIntegrated"></m3-switch></v-list-tile-action>
    </v-list-tile>

    <div class="dialog-padding"></div>
    <v-header class="dialog-section-header">{{i18n('Queue')}}</v-header>

    <v-list-tile>
     <v-list-tile-content @click="autoScrollQueue = !autoScrollQueue" class="switch-label">
      <v-list-tile-title>{{i18n('Auto-scroll to current track')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('Scroll play queue when current track changes.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="autoScrollQueue"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider></v-divider>

    <v-list-tile>
     <v-list-tile-content @click="queueShowTrackNum = !queueShowTrackNum" class="switch-label">
      <v-list-tile-title>{{i18n('Show track number')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n("Show track number next to title.")}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="queueShowTrackNum"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider></v-divider>

    <v-list-tile v-if="advanced">
     <v-list-tile-content @click="queueThreeLines = !queueThreeLines" class="switch-label">
      <v-list-tile-title>{{i18n('Three lines for track view')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{lmsOptions.supportReleaseTypes ? i18n("Use three lines (title, artist, release) to show track details.") : i18n("Use three lines (title, artist, album) to show track details.")}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="queueThreeLines"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="advanced"></v-divider>

    <v-list-tile v-if="advanced">
     <v-list-tile-content @click="queueBackdrop = !queueBackdrop" class="switch-label">
      <v-list-tile-title>{{i18n('Draw background')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{desktopLayout ? i18n('Use cover of current track as background (when queue is pinned).') : i18n('Use cover of current track as background.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="queueBackdrop"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="advanced"></v-divider>

    <v-list-tile>
     <v-list-tile-content @click="queueContext = !queueContext" class="switch-label">
      <v-list-tile-title>{{i18n('Show artist context, etc.')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n("Show 'performed by', 'from', etc. when listing track details (e.g. Title by Artist from Album).")}}</v-list-tile-sub-title>
     </v-list-tile-content>
    <v-list-tile-action><m3-switch v-model="queueContext"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="advanced"></v-divider>

    <v-list-tile v-if="advanced">
     <v-list-tile-content @click="autoCloseQueue = !autoCloseQueue" class="switch-label">
      <v-list-tile-title>{{i18n('Auto-close')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n("Automatically close queue, in desktop layout and not pinned, a few seconds after last interaction.")}}</v-list-tile-sub-title>
     </v-list-tile-content>
    <v-list-tile-action><m3-switch v-model="autoCloseQueue"></m3-switch></v-list-tile-action>
    </v-list-tile>

    <div class="dialog-padding" v-if="advanced"></div>
    <v-header class="dialog-section-header" v-if="advanced">{{i18n('Screensaver')}}</v-header>
    <v-list-tile v-if="advanced">
     <v-select :items="screensavers" :label="i18n('Type')" v-model="screensaver" item-text="label" item-value="key"></v-select>
    </v-list-tile>
    <v-list-tile-sub-title v-if="advanced && screensaver==0" style="padding-bottom:16px">{{i18n('No screensaver.')}}</v-list-tile-sub-title>
    <v-list-tile-sub-title v-else-if="advanced && screensaver==1" style="padding-bottom:16px">{{i18n('When no track is playing on current player, darken screen (and show date & time) after a period of inactivity. Clock is moved every few minutes.')}}</v-list-tile-sub-title>
    <v-list-tile-sub-title v-else-if="advanced && screensaver==2" style="padding-bottom:16px">{{i18n('When no track is playing on current player, darken screen (and show date & time) after a period  of inactivity. Clock is fixed to center of screen.')}}</v-list-tile-sub-title>
    <v-list-tile-sub-title v-else-if="advanced && screensaver==3" style="padding-bottom:16px">{{i18n('When no track is playing on current player, darken screen after a period of inactivity.')}}</v-list-tile-sub-title>
    <v-divider v-if="advanced"></v-divider>
    <v-list-tile v-if="advanced">
     <v-list-tile-content @click="screensaverNp = !screensaverNp" class="switch-label">
      <v-list-tile-title>{{i18n('Switch to now-playing')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('Switch to basic now-playing view (cover, details, and progress) after 5 minutes of inactivity. Helps to prevent burn-in on OLED screens.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="screensaverNp"></m3-switch></v-list-tile-action>
    </v-list-tile>

    <div class="dialog-padding" v-if="advanced"></div>
    <v-header v-if="advanced" class="dialog-section-header">{{i18n('Main Menu')}}</v-header>
    <v-list-tile v-if="advanced">
     <v-list-tile-content @click="ndShortcuts = !ndShortcuts" class="switch-label">
      <v-list-tile-title>{{i18n('Shortcuts')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('Show shortcuts to pinned home screen items in main menu. (NOTE: Radio streams and random mixes are excluded.)')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="ndShortcuts"></m3-switch></v-list-tile-action>
    </v-list-tile>

    <div class="dialog-padding" v-if="unlockAll"></div>
    <v-header class="dialog-section-header" v-if="unlockAll">{{i18n('Plugins')}}</v-header>
    <v-list-tile v-if="unlockAll">
     <v-list-tile-content @click="nativeManagePlugins = !nativeManagePlugins" class="switch-label">
      <v-list-tile-title>{{i18n('Native plugin manager')}}</v-list-tile-title>
      <v-list-tile-sub-title>{{i18n('Use the Material plugin manager instead of the classic server settings page. Disable to fall back to the classic manager.')}}</v-list-tile-sub-title>
     </v-list-tile-content>
     <v-list-tile-action><m3-switch v-model="nativeManagePlugins"></m3-switch></v-list-tile-action>
    </v-list-tile>
    <v-divider v-if="unlockAll"></v-divider>

    <div class="dialog-padding" v-if="unlockAll" ></div>
    <v-header class="dialog-section-header" v-if="unlockAll" >{{i18n('Defaults')}}</v-header>
    <v-list-tile class="settings-note" v-if="unlockAll"><p>{{i18n("Settings (and home screen items) are stored locally in your browser. However, some browser extensions can remove these. The 'Save as default' button can be used to store your current settings (and home screen items) on the Lyrion server. These will then be used for any settings that are not found in your browser. Likewise, 'Revert to default' can be used to manually revert to the settings stored on your Lyrion server.")}}</p></v-list-tile>
    <div class="ui-settings-defaults-actions" v-if="unlockAll">
     <v-btn flat class="ui-settings-defaults-btn" @click="saveAsDefault($event)">
      <v-icon class="btn-icon">save_alt</v-icon>{{i18n('Save as default')}}
     </v-btn>
     <v-btn flat class="ui-settings-defaults-btn" @click="revertToDefault($event)">
      <v-icon class="btn-icon">settings_backup_restore</v-icon>{{i18n('Revert to default')}}
     </v-btn>
    </div>
    <div class="dialog-padding"></div>
    <div class="dialog-bottom-pad"></div>
   </v-list>
  </v-card-text>
 </v-card>
</v-dialog>

 <v-dialog v-model="browseModesDialog.show" :width="dialogWidth" persistent style="overflow:hidden" v-if="browseModesDialog.show">
  <v-card>
   <v-card-title>{{i18n("Browse modes")}}</v-card-title>
   <div class="dialog-main-list browse-modes-table">
    <v-checkbox v-for="(item, i) in browseModesDialog.modes" v-model="browseModesDialog.modes[i].enabled" :label="browseModesDialog.modes[i].text" error-count="0" hide-details></v-checkbox>
   </div>
   <v-divider></v-divider>
   <div style="height:8px"></div>
   <v-list-tile>
    <v-list-tile-content @click="browseModesDialog.categorize=!browseModesDialog.categorize" class="switch-label">
     <v-list-tile-title class="ellipsis">{{i18n('Split into categories')}}</v-list-tile-title>
     <v-list-tile-sub-title class="ellipsis">{{i18n("Categorise enabled modes into 'By Artist', etc.")}}</v-list-tile-sub-title>
    </v-list-tile-content>
    <v-list-tile-action><m3-switch v-model="browseModesDialog.categorize"></m3-switch></v-list-tile-action>
   </v-list-tile>
   <v-card-actions>
    <v-spacer></v-spacer>
    <v-btn flat @click="browseModesDialog.show = false">{{i18n('Close')}}</v-btn>
   </v-card-actions>
  </v-card>
 </v-dialog>

 <v-dialog v-model="detailedHomeDialog.show" :width="dialogWidth" persistent style="overflow:hidden" v-if="detailedHomeDialog.show">
  <v-card>
   <v-card-title>{{i18n("Scrollable lists")}}</v-card-title>
   <v-list class="dialog-main-list">
    <template v-for="(item, index) in detailedHomeDialog.items" :key="item.id">
     <v-list-tile class="settings-list-thin-item" v-if="'std_favorites'!=item.id || !sortFavorites">
      <v-checkbox v-model="item.checked" style="display:flex" :id="item.id">
       <template v-slot:label>
        <v-list-tile-avatar>
         <v-icon v-if="undefined!=item.icon">{{item.icon}}</v-icon>
         <img v-else-if="item.svg" class="svg-img" :src="item.svg | svgIcon(darkUi)"></img>
        </v-list-tile-avatar>
        <v-list-tile-content>
         <div>{{item.title}}</div>
         <div class="subtext">{{item.subtitle}}</div>
        </v-list-tile-content>
       </template>
      </v-checkbox>
     </v-list-tile>
    </template>
   </v-list>
   <div class="dialog-padding"></div>
   <v-card-actions>
    <v-spacer></v-spacer>
    <v-btn flat @click="setDetailedHome">{{i18n('Close')}}</v-btn>
   </v-card-actions>
  </v-card>
 </v-dialog>

</div>
`,
    data() {
        return {
            show: false,
            showMenu: false,
            saveOk: false,
            theme: LMS_DEFAULT_THEME,
            themes: [ ],
            themeMode: 'dark',
            themeModes: [ ],
            colorUsage: COLOR_USE_FROM_COVER,
            colorUsages: { },
            color: LMS_DEFAULT_COLOR,
            colorList: { } ,
            userColors: [ ],
            colorToolbars: false,
            tinted: true,
            tintedSource: 'color',
            tintedSourceItems: [ ],
            roundCovers : true,
            fontSize: 'r',
            fontSizes: [],
            sortFavorites:false,
            autoScrollQueue:true,
            browseBackdrop:true,
            queueThreeLines:true,
            queueBackdrop:true,
            nowPlayingBackdrop:true,
            infoBackdrop:true,
            useDefaultBackdrops:true,
            browseTechInfo:false,
            techInfo:false,
            queueShowTrackNum:false,
            nowPlayingTrackNum:false,
            nowPlayingClock:false,
            nowPlayingFull:true,
            browseContext:false,
            nowPlayingContext:false,
            queueContext:false,
            swipeVolume:false,
            swipeChangeTrack:false,
            keyboardControl:true,
            jumplistSide:'left',
            jumplistSideOptions:[],
            layout: null,
            layoutItems: [],
            mobileBar: MBAR_REP_NAV,
            mobileBars : [],
            npVisualizer: 'bars',
            npVisualizers: [],
            volumeSteps: [ { value: 1,  label: "1%"},
                           { value: 2,  label: "2%"},
                           { value: 5,  label: "5%"},
                           { value: 10, label: "10%"}
                         ],
            volumeStep: 5,
            skipSecondsOptions: [ ],
            skipBSeconds: 10,
            skipFSeconds: 30,
            allowLayoutAdjust: window.location.href.indexOf('?layout=')<0 && window.location.href.indexOf('&layout=')<0,
            showItems: [ ],
            hasPassword: false,
            password: undefined,
            showPassword: false,
            browseModesDialog: {
                show: false,
                modes: [],
                categorize: true,
            },
            screensaver: 0,
            screensavers:[],
            screensaverNp: false,
            serverName: "",
            showRating: false,
            homeButton: 0,
            homeButtonValues: [],
            gridPerView: true,
            browseSearch: true,
            browseHomeSplit: true,
            browseCatalogHeader: true,
            browseCatalogTintToolbar: false,
            width: 500,
            mediaControls: false,
            mediaControlsSupported: !queryParams.hide.has('mediaControls') && ('mediaSession' in navigator),
            moveDialogs: false,
            showMoveDialogs: false,
            autoCloseQueue: false,
            ndShortcuts: false,
            autoCollapseShortcuts: false,
            shortcutSize: 3,
            mobileContextStyle: 'drawer',
            contextMenuStyles: [],
            npMobileDetailStyle: 'scroll',
            npDetailStyles: [],
            nativeManagePlugins: true,

            maiIntegrated: true,
            ndShortcutValues: [],
            detailedHomeValues:{},
            detailedHomeItems:[],
            detailedHomeDialog: {show:false, items:[]},
            scrollableSortable: undefined,
            advanced: false
        }
    },
    computed: {
        darkUi() {
            return this.$store.state.darkUi
        },
        unlockAll() {
            return this.$store.state.unlockAll
        },
        player() {
            return this.$store.state.player
        },
        havePlayer() {
            return this.$store.state.players && this.$store.state.players.length>0
        },
        usingColoredToolbars() {
            return this.$store.state.coloredToolbars
        },
        cMixSupported() {
            return this.$store.state.cMixSupported
        },
        allowTint() {
            return 'lyrion'!=this.color || !this.colorToolbars || this.colorUsage!=COLOR_USE_STANDARD
        },
        desktopLayout() {
            return this.$store.state.desktopLayout
        },
        haveScrollableLists() {
            return this.detailedHomeItems.length>0
        },
        allowLayoutSettings() {
            return true
        },
        layoutUrlLocked() {
            return !this.allowLayoutAdjust
        },
        dialogWidth() {
            return this.width>=800 ? 750 : this.width-(this.width>=380 ? 50 : 10)
        },
        themeModeEnabled() {
            if (this.theme===AUTO_THEME) {
                return false;
            }
            return !!this.themePairFor(this.theme);
        },
        useShortcutSegments() {
            return !!((typeof IS_IOS!=='undefined' && IS_IOS) || this.width<600);
        },
        shortcutSizeOptions() {
            return [
                { value:1, short:i18n('XS'), title:i18n('Extra small') },
                { value:2, short:i18n('S'), title:i18n('Small') },
                { value:3, short:i18n('M'), title:i18n('Medium') },
                { value:4, short:i18n('L'), title:i18n('Large') },
                { value:5, short:i18n('XL'), title:i18n('Extra large') }
            ];
        }
    },
    mounted() {
        this.width = Math.floor(window.innerWidth/10)*10;
        setTimeout(function () {
            this.width = Math.floor(window.innerWidth/10)*10;
        }.bind(this), 1000);
        bus.$on('windowWidthChanged', function() {
            this.width = Math.floor(window.innerWidth/10)*10;
        }.bind(this));
        bus.$on('uisettings.open', function(act) {
            this.showMenu = false;
            this.showMoveDialogs = window.innerWidth>=MIN_DLG_MOVE_WIDTH && window.innerHeight>=MIN_DLG_MOVE_HEIGHT;
            this.initHomeItems();
            this.readStore();
            this.password = getLocalStorageVal('password', '');
            this.browseModesDialog.categorize = getLocalStorageBool('groupMyMusicCategories', this.browseModesDialog.categorize);
            this.layout = this.allowLayoutAdjust ? getLocalStorageVal("layout", "auto") : (this.$store.state.desktopLayout ? "desktop" : "mobile");
            this.layoutOrig = this.layout;
            this.advanced = getLocalStorageBool("advancedSettings", this.advanced);
            this.hasPassword = false;
            lmsCommand("", ["material-skin", "pass-isset"]).then(({data}) => {
                if (1==parseInt(data.result['set'])) {
                    this.hasPassword = true;
                }
            }).catch(err => {
            });
            if (0!=queryParams.nativeUiChanges) {
                this.currentSettings = JSON.stringify(this.settings(true, true));
            }
            lmsCommand("", ["material-skin", "browsemodes"]).then(({data}) => {
                this.browseModesDialog.modes=[];
                if (data && data.result && data.result.modes_loop) {
                    this.browseModesDialog.modes=data.result.modes_loop;
                    for (var idx=0, loop=this.browseModesDialog.modes, loopLen=loop.length; idx<loopLen; ++idx) {
                        loop[idx].enabled=!this.$store.state.disabledBrowseModes.has(loop[idx].id);
                        if (lmsOptions.supportReleaseTypes) {
                            if (loop[idx].id=="myMusicAlbums") {
                                loop[idx].text=i18n("Releases");
                            } else if (loop[idx].id=="myMusicRandomAlbums") {
                                loop[idx].text=i18n("Random Releases");
                            } else if (loop[idx].id=="myMusicRecentlyChangeAlbums") {
                                loop[idx].text=i18n("Recently Updated Releases");
                            }
                        }
                    }
                    this.browseModesDialog.modes.sort(function(a, b) { return a.weight!=b.weight ? a.weight<b.weight ? -1 : 1 : 0});
                }
            }).catch(err => {
            });
            lmsCommand("", ["material-skin", "server"]).then(({data}) => {
                if (data && data.result) {
                    this.serverName=undefined==data.result.libraryname ? "" : (SEPARATOR+data.result.libraryname);
                }
            }).catch(err => {
            });
            getMiscJson(this.colorList, "colors", this);

            var os = "other";
            if (IS_IOS) {
                os = "ios";
            } else if (IS_ANDROID) {
                os = "android";
            } else if (navigator.platform.indexOf("Linux") != -1) {
                os = "linux";
            } else if (navigator.platform.indexOf("Win") != -1) {
                os = "windows";
            } else if (navigator.platform.indexOf("Mac") != -1) {
                os = "mac";
            }

            lmsCommand("", ["material-skin", "themes", "platform:"+os]).then(({data}) => {
                for (var i=0, len=this.themes.length; i<len; ++i) {
                    if (this.themes[i].other) {
                        this.themes.splice(i, len-i);
                        break;
                    }
                }
                if (data && data.result && data.result.themes) {
                    let existing = {};
                    for (let t=0, tlen=this.themes.length; t<tlen; ++t) {
                        existing[this.themes[t].key] = true;
                    }
                    for (var i=0, list=data.result.themes, len=list.length; i<len; ++i) {
                        if (existing[list[i].key]) {
                            continue; // already listed (e.g. Mojave on mobile)
                        }
                        let name = list[i].label.replace(/-/g, ' ');
                        if (!list[i].key.startsWith("user:")) {
                            name=name.replace("Dark", i18n("Dark"));
                        }
                        this.themes.push({label:name, key:list[i].key, other:true});
                    }
                }
                // Platform pairs now available (e.g. Mojave light/dark)
                this.syncThemeModeFromTheme();
                this.userColors=[];
                if (data && data.result && data.result.colors) {
                    this.userColors=data.result.colors;
                }
            }).catch(err => {
            });
            this.show = true;
            this.$nextTick(function() { this.initScrollableSortable(); }.bind(this));
        }.bind(this));
        bus.$on('closeMenu', function() {
            if (this.showMenu) {
                this.showMenu = false;
            }
        }.bind(this));
        bus.$on('closeDialog', function(dlg) {
            if (dlg == 'ui-browsemodes') {
                this.browseModesDialog.show=false;
            } else if (dlg == 'ui-detailedhome') {
                this.detailedHomeDialog.show=false;
                this.detailedHomeDialog.items=[];
            } else if (dlg == 'uisettings') {
                this.close();
            }
        }.bind(this));
        bus.$on('langChanged', function() {
            this.initItems();
        }.bind(this));
        this.initItems();
    },
    methods: {
        shortcutSizeName(v) {
            let n = clampShortcutSize(v);
            if (n<=1) { return i18n('XS'); }
            if (n==2) { return i18n('S'); }
            if (n==3) { return i18n('M'); }
            if (n==4) { return i18n('L'); }
            return i18n('XL');
        },
        previewShortcutSize(v) {
            if (typeof applyShortcutSize==='function') {
                applyShortcutSize(v);
            }
        },
        themePairFor(key) {
            if (!key || key===AUTO_THEME) {
                return null;
            }
            let keys = [];
            for (let i=0, loop=this.themes, len=loop.length; i<len; ++i) {
                keys.push(loop[i].key);
            }
            let has = function(k) { return keys.indexOf(k)>=0; };
            // Built-in light/dark pair
            if (key==='light' || key==='dark') {
                return (has('light') && has('dark')) ? { light:'light', dark:'dark' } : null;
            }
            // Platform themes: …/light/Name ↔ …/dark/Name-Dark
            let m = key.match(/^(.*)\/light\/(.+)$/);
            if (m) {
                let darkA = m[1]+'/dark/'+m[2]+'-Dark';
                let darkB = m[1]+'/dark/'+m[2];
                if (has(darkA)) { return { light:key, dark:darkA }; }
                if (has(darkB) && darkB!==key) { return { light:key, dark:darkB }; }
                return null;
            }
            m = key.match(/^(.*)\/dark\/(.+)$/);
            if (m) {
                let base = m[2].replace(/-Dark$/i, '');
                let lightKey = m[1]+'/light/'+base;
                if (has(lightKey)) { return { light:lightKey, dark:key }; }
            }
            return null;
        },
        syncThemeModeFromTheme() {
            if (this.theme===AUTO_THEME) {
                this.themeMode = 'auto';
                return;
            }
            let pair = this.themePairFor(this.theme);
            if (!pair) {
                this.themeMode = this.theme.indexOf('/light/')>=0 || this.theme==='light' ? 'light' : 'dark';
                return;
            }
            this.themeMode = (this.theme===pair.light) ? 'light' : 'dark';
        },
        onThemeChanged() {
            this.syncThemeModeFromTheme();
        },
        onThemeModeChanged() {
            if (!this.themeModeEnabled) {
                return;
            }
            if ('auto'===this.themeMode) {
                this.theme = AUTO_THEME;
                return;
            }
            let pair = this.themePairFor(this.theme);
            if (!pair && this.theme===AUTO_THEME) {
                // Coming from auto: pick OS platform pair when possible
                let autoKey = typeof autoTheme==='function' ? autoTheme() : 'dark';
                pair = this.themePairFor(autoKey);
                if (!pair) {
                    this.theme = 'light'===this.themeMode ? 'light' : 'dark';
                    return;
                }
            }
            if (pair) {
                this.theme = 'light'===this.themeMode ? pair.light : pair.dark;
            }
        },
        readStore() {
            let themeParts = this.$store.state.chosenTheme ? this.$store.state.chosenTheme.split('-') : ['dark'];
            let variant = themeParts.length>1 && ('colored'==themeParts[themeParts.length-1] || 'standard'==themeParts[themeParts.length-1]) ? themeParts.pop() : 'standard';
            this.theme = themeParts.join('-');
            this.colorToolbars = 'colored'==variant;
            this.syncThemeModeFromTheme();
            this.color = this.$store.state.color;
            this.colorUsage = this.$store.state.colorUsage;
            this.tinted = this.$store.state.tinted;
            this.tintedSource = this.$store.state.tintedSource==='browse' ? 'browse' : 'color';
            this.mobileBar = this.$store.state.mobileBar;
            this.npVisualizer = this.$store.state.npVisualizer || 'bars';
            this.roundCovers = this.$store.state.roundCovers;
            this.fontSize = this.$store.state.fontSize;
            this.autoScrollQueue = this.$store.state.autoScrollQueue;
            this.browseBackdrop = this.$store.state.browseBackdrop;
            this.queueBackdrop = this.$store.state.queueBackdrop;
            this.queueThreeLines = this.$store.state.queueThreeLines;
            this.nowPlayingBackdrop = this.$store.state.nowPlayingBackdrop;
            this.infoBackdrop = this.$store.state.infoBackdrop;
            this.useDefaultBackdrops = this.$store.state.useDefaultBackdrops;
            this.browseTechInfo = this.$store.state.browseTechInfo;
            this.techInfo = this.$store.state.techInfo;
            this.queueShowTrackNum = this.$store.state.queueShowTrackNum;
            this.nowPlayingTrackNum = this.$store.state.nowPlayingTrackNum;
            this.nowPlayingClock = this.$store.state.nowPlayingClock;
            this.nowPlayingFull = this.$store.state.nowPlayingFull;
            this.browseContext = this.$store.state.browseContext;
            this.nowPlayingContext = this.$store.state.nowPlayingContext;
            this.queueContext = this.$store.state.queueContext;
            this.swipeVolume = this.$store.state.swipeVolume;
            this.swipeChangeTrack = this.$store.state.swipeChangeTrack;
            this.keyboardControl = this.$store.state.keyboardControl;
            this.jumplistSide = this.$store.state.jumplistSide==='right' ? 'right' : 'left';
            this.jumplistSideOptions = [
                { value: 'left', label: i18n('Left') },
                { value: 'right', label: i18n('Right') }
            ];
            this.sortFavorites = this.$store.state.sortFavorites;
            this.skipBSeconds = this.$store.state.skipBSeconds;
            this.skipFSeconds = this.$store.state.skipFSeconds;
            this.volumeStep = lmsOptions.volumeStep;
            this.showRating = this.$store.state.showRating;
            this.hidden = this.$store.state.hidden;
            this.screensaver = this.$store.state.screensaver;
            this.screensaverNp = this.$store.state.screensaverNp;
            this.homeButton = this.$store.state.homeButton;
            this.gridPerView = this.$store.state.gridPerView;
            this.browseSearch = this.$store.state.browseSearch;
            this.browseHomeSplit = this.$store.state.browseHomeSplit;
            this.browseCatalogHeader = this.$store.state.browseCatalogHeader;
            this.browseCatalogTintToolbar = this.$store.state.browseCatalogTintToolbar;
            this.mediaControls = this.$store.state.mediaControls;
            this.moveDialogs = this.$store.state.moveDialogs;
            this.autoCloseQueue = this.$store.state.autoCloseQueue;
            this.ndShortcuts = this.$store.state.ndShortcuts;
            this.autoCollapseShortcuts = !!this.$store.state.autoCollapseShortcuts;
            this.shortcutSize = clampShortcutSize(this.$store.state.shortcutSize);
            this.mobileContextStyle = this.$store.state.mobileContextStyle==='menu' ? 'menu' : 'drawer';
            this.npMobileDetailStyle = this.$store.state.npMobileDetailStyle==='cards' ? 'cards' : 'scroll';
            this.nativeManagePlugins = lmsOptions.nativeManagePlugins;
            this.maiIntegrated = this.$store.state.maiIntegrated;
            this.showItems=[{id: TOP_MYMUSIC_ID, name:i18n("My Music"), show:!this.hidden.has(TOP_MYMUSIC_ID)},
                            {id: TOP_RADIO_ID, name:i18n("Radio"), show:!this.hidden.has(TOP_RADIO_ID)},
                            {id: TOP_FAVORITES_ID, name:i18n("Favorites"), show:!this.hidden.has(TOP_FAVORITES_ID)},
                            {id: TOP_APPS_ID, name:i18n("Apps"), show:!this.hidden.has(TOP_APPS_ID)},
                            {id: TOP_EXTRAS_ID, name:i18n("Extras"), show:!this.hidden.has(TOP_EXTRAS_ID)}];
            this.detailedHomeItems=[];
            for (let i=0, loop=this.$store.state.detailedHomeItems, len=loop.length; i<len; ++i) {
                this.detailedHomeItems.push(loop[i]);
            }
        },
        initItems() {
            this.themes=[
                { key: AUTO_THEME,   label:i18n('Automatic')},
                { key:'light',       label:i18n('Light')},
                { key:'dark',        label:i18n('Dark')},
                { key:'black',       label:i18n('Black')},
                { key:'neon',        label:'Neon'},
                { key:'glass',       label:'Glass'},
                { key:'dark-lyrion', label:'Lyrion'},
                // Always list Mojave (works on mobile + desktop)
                { key:'mac/light/Mojave', label:'Mojave'},
                { key:'mac/dark/Mojave-Dark', label:'Mojave Dark'}
                ];
            this.themeModes=[
                { key:'light', label:i18n('Light')},
                { key:'dark',  label:i18n('Dark')},
                { key:'auto',  label:i18n('Automatic')}
            ];
            this.layoutItems=[
                { key:"auto",    label:i18n("Automatic")},
                { key:"desktop", label:i18n("Use desktop layout")},
                { key:"mobile",  label:i18n("Use mobile layout")}
                ];
            this.mobileBars=[
                { key:MBAR_NONE,    label:i18n("None")},
                { key:MBAR_THIN,    label:i18n("Slim")},
                { key:MBAR_THICK,   label:i18n("Medium")},
                { key:MBAR_REP_NAV, label:i18n("Large")},
                ];
            this.npVisualizers=[
                { key:'off',       label:i18n('Off')},
                { key:'bars',      label:i18n('Bars')},
                { key:'waveform',  label:i18n('Waveform')},
                { key:'radial',    label:i18n('Radial')},
                { key:'particles', label:i18n('Particles')}
                ];
            this.contextMenuStyles=[
                { key:'drawer', label:i18n('Bottom drawer')},
                { key:'menu',   label:i18n('Context menu')}
                ];
            this.npDetailStyles=[
                { key:'scroll', label:i18n('On the player')},
                { key:'cards',  label:i18n('Separate cards')}
                ];
            this.colorUsages=[
                { key:COLOR_USE_STANDARD,   label:i18n("For all players ") },
                { key:COLOR_USE_FROM_COVER, label:i18n("From current cover (all players)") },
                { key:COLOR_USE_PER_PLAYER, label:i18n("Per player") }
            ]
            this.tintedSourceItems=[
                { key:'color',  label:i18n('With chosen color') },
                { key:'browse', label:i18n('From the current page') }
            ];
            this.skipSecondsOptions = [ ];
            for (let s=0, len=SKIP_SECONDS_VALS.length; s<len; ++s) {
                this.skipSecondsOptions.push({ value: SKIP_SECONDS_VALS[s],  label: i18n("%1 seconds", SKIP_SECONDS_VALS[s]) });
            }
            this.fontSizes = [
                { key: 's',  label: i18n("Small") },
                { key: 'r',  label: i18n("Regular") },
                { key: 'l',  label: i18n("Large") }
                ];
            this.screensavers=[
                { key:0, label:i18n("Disabled")},
                { key:1, label:i18n("Moving clock")},
                { key:2, label:i18n("Fixed clock")},
                { key:3, label:i18n("Blank screen")}
            ]

            this.initHomeItems();

            this.homeButtonValues=[
                { key:0, label:i18n("Don't show")},
                { key:1, label:i18n("Show always")},
                { key:2, label:i18n("Show when wide enough")},
                ];
        },
        initHomeItems() {
            this.detailedHomeValues={};
            this.detailedHomeValues[DETAILED_HOME_STD_PREFIX+"new"] = {title:i18n('New Music'), icon:"new_releases"};
            this.detailedHomeValues[DETAILED_HOME_STD_PREFIX+"favorites"] = {title:i18n('Favorites'), icon:"favorite"};
            if (LMS_VERSION>=90100 && LMS_STATS_ENABLED) {
                this.detailedHomeValues[DETAILED_HOME_STD_PREFIX+"recentlyplayed"] = {title:i18n('Recently Played'), icon:"history"};
                this.detailedHomeValues[DETAILED_HOME_STD_PREFIX+"playcount"] = { title:i18n('Most Played'), subtitle:i18n('Based upon total play count.'), svg:"staralbum"};
                this.detailedHomeValues[DETAILED_HOME_STD_PREFIX+"popular"] = { title:lmsOptions.supportReleaseTypes ? i18n('Popular Releases') : i18n('Popular Albums'), subtitle:i18n('Based upon play count for the past few months only.'), svg:"popularalbum"};
                this.detailedHomeValues[DETAILED_HOME_STD_PREFIX+"artists_new"] = { title:i18n('New Artists'), svg:"artistnew"};
                this.detailedHomeValues[DETAILED_HOME_STD_PREFIX+"artists_recentlyplayed"] = { title:i18n('Recently Played Artists'), svg:"artistrecent"};
                this.detailedHomeValues[DETAILED_HOME_STD_PREFIX+"artists_playcount"] = { title:i18n('Most Played Artists'), subtitle:i18n('Based upon total play count.'), svg:"artiststar"};
                this.detailedHomeValues[DETAILED_HOME_STD_PREFIX+"artists_popular"] = { title:i18n('Popular Artists'), subtitle:i18n('Based upon play count for the past few months only.'), svg:"artistpopular"};
            }
            this.detailedHomeValues[DETAILED_HOME_STD_PREFIX+"random"] = { title:lmsOptions.supportReleaseTypes ? i18n("Random Releases") : i18n("Random Albums"), svg:"dice-album"};
            this.detailedHomeValues[DETAILED_HOME_STD_PREFIX+"radios"] = { title:i18n('Radios'), subtitle:i18n("List radio stations from favorites."), svg:"radio"}
            if (lmsOptions.playlistImages) {
                this.detailedHomeValues[DETAILED_HOME_STD_PREFIX+"playlists"] = { title:i18n('Playlists'), icon:"list"};
            }
            if (LMS_VERSION>=90000) {
                this.detailedHomeValues[DETAILED_HOME_STD_PREFIX+"changed"] = { title:lmsOptions.supportReleaseTypes ? i18n("Recently Updated Releases") : i18n("Recently Updated Albums"), svg:"updated-music"};
            }
            for (let i=0, len=lmsOptions.home3rdPartyExtraLists.length; i<len; ++i) {
                let entry = lmsOptions.home3rdPartyExtraLists[i];
                mapIcon(entry);
                this.detailedHomeValues[entry.id]=entry;
            }
            this.detailedHomeValues[DETAILED_HOME_EXPLORE] = {title:i18n("Explore"), icon:"music_note"};
        },
        mobileContextStyleValue(val) {
            if (val && typeof val==='object') {
                val = val.key || val.value;
            }
            return val==='menu' ? 'menu' : 'drawer';
        },
        npMobileDetailStyleValue(val) {
            if (val && typeof val==='object') {
                val = val.key || val.value;
            }
            return val==='cards' ? 'cards' : 'scroll';
        },
        commitNpMobileDetailStyle(val) {
            let style = this.npMobileDetailStyleValue(val);
            if (this.npMobileDetailStyle!==style) {
                this.npMobileDetailStyle = style;
            }
            if (this.$store && this.$store.state.npMobileDetailStyle!==style) {
                this.$store.commit('setUiSettings', { npMobileDetailStyle: style });
            }
        },
        commitMobileContextStyle(val) {
            let style = this.mobileContextStyleValue(val);
            if (this.mobileContextStyle!==style) {
                this.mobileContextStyle = style;
            }
            if (this.$store && this.$store.state.mobileContextStyle!==style) {
                this.$store.commit('setUiSettings', { mobileContextStyle: style });
            }
        },
        close() {
            mskSortableDestroy(this.scrollableSortable);
            this.scrollableSortable = undefined;
            mskSortableCleanupDom();
            bus.$emit('dragActive', false);
            this.show=false;
            this.showMenu = false;
            this.$store.commit('setUiSettings', this.settings(false, false) );
            if (lmsOptions.groupMyMusicCategories != this.browseModesDialog.categorize) {
                lmsOptions.groupMyMusicCategories = this.browseModesDialog.categorize;
                setLocalStorageVal('groupMyMusicCategories', lmsOptions.groupMyMusicCategories);
                bus.$emit('groupMyMusicCategoriesChanged');
            }

            if (!this.layoutUrlLocked && (this.layout != this.layoutOrig)) {
                setLocalStorageVal("layout", this.layout);
                bus.$emit('changeLayout', "desktop"==this.layout ? true : "mobile"==this.layout ? false : undefined);
            }

            if (this.password != getLocalStorageVal('password', '-')) {
                this.$store.commit('setPassword', this.password);
            }

            if (0!=queryParams.nativeUiChanges) {
                let settingsNow = JSON.stringify(this.settings(true, true));
                if (settingsNow!=this.currentSettings) {
                    if (1==queryParams.nativeUiChanges) {
                        try {
                            NativeReceiver.updateUiSettings(settingsNow);
                        } catch (e) {
                        }
                    } else if (queryParams.nativeUiChanges>0) {
                        emitNative("MATERIAL-UI\nJSON " + settingsNow, queryParams.nativeUiChanges);
                    }
                }
                this.currentSettings = undefined;
            }
            setLocalStorageVal("advancedSettings", this.advanced);
        },
        settings(arrays, withSorts) {
            let settings = {
                      theme:this.theme+(this.colorToolbars ? '-colored' : ''),
                      color:this.color,
                      colorUsage:this.colorUsage,
                      tinted:this.tinted,
                      tintedSource:this.tintedSource==='browse' ? 'browse' : 'color',
                      mobileBar:this.mobileBar,
                      npVisualizer:this.npVisualizer,
                      roundCovers:this.roundCovers,
                      fontSize:this.fontSize,
                      autoScrollQueue:this.autoScrollQueue,
                      sortFavorites:this.sortFavorites,
                      browseBackdrop:this.browseBackdrop,
                      queueBackdrop:this.queueBackdrop,
                      queueThreeLines:this.queueThreeLines,
                      nowPlayingBackdrop:this.nowPlayingBackdrop,
                      infoBackdrop:this.infoBackdrop,
                      useDefaultBackdrops:this.useDefaultBackdrops,
                      browseTechInfo:this.browseTechInfo,
                      techInfo:this.techInfo,
                      queueShowTrackNum:this.queueShowTrackNum,
                      nowPlayingTrackNum:this.nowPlayingTrackNum,
                      nowPlayingClock:this.nowPlayingClock,
                      browseContext:this.browseContext,
                      nowPlayingFull:this.nowPlayingFull,
                      nowPlayingContext:this.nowPlayingContext,
                      queueContext:this.queueContext,
                      swipeVolume:this.swipeVolume,
                      swipeChangeTrack:this.swipeChangeTrack,
                      keyboardControl:this.keyboardControl,
                      jumplistSide:this.jumplistSide==='right' ? 'right' : 'left',
                      volumeStep:this.volumeStep,
                      hidden:arrays ? Array.from(this.hiddenItems()) : this.hiddenItems(),
                      skipBSeconds:this.skipBSeconds,
                      skipFSeconds:this.skipFSeconds,
                      disabledBrowseModes:arrays ? Array.from(this.disabledBrowseModes()) : this.disabledBrowseModes(),
                      screensaver:this.screensaver,
                      screensaverNp:this.screensaverNp,
                      homeButton:this.homeButton,
                      gridPerView:this.gridPerView,
                      browseSearch:this.browseSearch,
                      browseHomeSplit:this.browseHomeSplit,
                      browseCatalogHeader:this.browseCatalogHeader,
                      browseCatalogTintToolbar:this.browseCatalogTintToolbar,
                      maiIntegrated:this.maiIntegrated,
                      showRating:this.showRating,
                      mediaControls:this.mediaControls,
                      moveDialogs:this.moveDialogs,
                      autoCloseQueue:this.autoCloseQueue,
                      ndShortcuts:this.ndShortcuts,
                      autoCollapseShortcuts:this.autoCollapseShortcuts,
                      shortcutSize:clampShortcutSize(this.shortcutSize),
                      mobileContextStyle:this.mobileContextStyleValue(this.mobileContextStyle),
                      npMobileDetailStyle:this.npMobileDetailStyleValue(this.npMobileDetailStyle),
                      detailedHomeItems:this.detailedHomeItems
                  };
            if (withSorts) {
                for (var key in window.localStorage) {
                    if (key.startsWith(LS_PREFIX+ALBUM_SORT_KEY) || key.startsWith(LS_PREFIX+ARTIST_ALBUM_SORT_KEY)) {
                        if (undefined==settings.sorts) {
                            settings.sorts={}
                        }
                        settings.sorts[key.substring(LS_PREFIX.length)]=window.localStorage.getItem(key);
                    }
                }
            }
            return settings;
        },
        saveAsDefault(event) {
            storeClickOrTouchPos(event);
            confirm(i18n("Save the current settings as default for new users?")+
                         (this.allowLayoutSettings ? addNote(i18n("NOTE: 'Application layout' is not saved, as this is a per-device setting.")) : ""),
                    i18n('Set Defaults')).then(res => {
                if (res) {
                    var settings = this.settings(true, true);
                    settings.groupMyMusicCategories = this.browseModesDialog.categorize;
                    settings.pinQueue = this.$store.state.pinQueue;
                    settings.mai = {showTabs: getLocalStorageBool("showTabs", false),
                                    npScrollLyrics: getLocalStorageBool("npScrollLyrics", true),
                                    npHighlightLyrics: getLocalStorageBool("npHighlightLyrics", true),
                                    npInfoZoom: parseFloat(getLocalStorageVal("npInfoZoom", 1.0)),
                                    npShowSectHeaders: getLocalStorageBool("npShowSectHeaders", true),
                                    npShowSectHeadersExpanded: getLocalStorageBool("npShowSectHeadersExpanded", false)};

                    lmsCommand("", ["pref", LMS_MATERIAL_UI_DEFAULT_PREF, JSON.stringify(settings)]);
                    lmsCommand("", ["pref", LMS_MATERIAL_DEFAULT_ITEMS_PREF, getLocalStorageVal("topItems", "[]")]);
                }
            });
        },
        revertToDefault(event) {
            storeClickOrTouchPos(event);
            confirm(i18n("Revert to default settings?"), i18n('Revert')).then(res => {
                if (res) {
                    lmsCommand("", ["pref", LMS_MATERIAL_UI_DEFAULT_PREF, "?"]).then(({data}) => {
                        if (data && data.result && data.result._p2) {
                            try {
                                var prefs = JSON.parse(data.result._p2);
                                try {
                                    prefs.hidden = undefined==prefs.hidden ? undefined : new Set(prefs.hidden);
                                } catch(e) {
                                    prefs.hidden = undefined;
                                }
                                try {
                                    prefs.disabledBrowseModes = undefined==prefs.disabledBrowseModes ? undefined : new Set(prefs.disabledBrowseModes);
                                } catch(e) {
                                    prefs.disabledBrowseModes = undefined;
                                }
                                prefs.isRevert = true;
                                this.$store.commit('setUiSettings', prefs);
                                this.readStore();
                                for (var idx=0, loop=this.browseModesDialog.modes, loopLen=loop.length; idx<loopLen; ++idx) {
                                    loop[idx].enabled=!this.$store.state.disabledBrowseModes.has(loop[idx].id);
                                }
                                if (undefined!=prefs['groupMyMusicCategories']) {
                                    lmsOptions.groupMyMusicCategories = prefs['groupMyMusicCategories'];
                                    setLocalStorageVal('groupMyMusicCategories', lmsOptions.groupMyMusicCategories);
                                }
                            } catch(e) {
                            }
                        }
                    });
                }
            });
        },
        setColor(c) {
            this.color = c;
            if ('lyrion'==c && this.colorToolbars) {
                this.tinted = false;
            }
        },
        hiddenItems() {
            var hidden = new Set(Array.from(this.hidden));
            for (var i=0, len=this.showItems.length; i<len; ++i) {
                if (this.showItems[i].show && hidden.has(this.showItems[i].id)) {
                    hidden.delete(this.showItems[i].id);
                } else if (!this.showItems[i].show && !hidden.has(this.showItems[i].id)) {
                    hidden.add(this.showItems[i].id);
                }
            }
            return hidden;
        },
        disabledBrowseModes() {
            var disabledModes = new Set();
            for (var i=0, len=this.browseModesDialog.modes.length; i<len; ++i) {
                if (!this.browseModesDialog.modes[i].enabled) {
                    disabledModes.add(this.browseModesDialog.modes[i].id);
                }
            }
            return disabledModes;
        },
        keyboardInfo(event) {
            storeClickOrTouchPos(event);
            var list = queryParams.party
                     ? [ shortcutStr("space")+SEPARATOR+i18n("Play/pause"),
                         shortcutStr("home")+SEPARATOR+i18n("Go to homescreen"),
                         shortcutStr("esc")+SEPARATOR+i18n("Go back"),
                         shortcutStr(LMS_NAV_DRAWER_KEYBOARD)+SEPARATOR+i18n("Show main menu / shortcuts"),
                         shortcutStr(ACTIONS[SEARCH_LIB_ACTION].key)+SEPARATOR+ACTIONS[SEARCH_LIB_ACTION].title + " / " + ACTIONS[SEARCH_LIST_ACTION].title,
                         shortcutStr(ACTIONS[SEARCH_LIB_ACTION].key, false, true)+SEPARATOR+ACTIONS[ADV_SEARCH_ACTION].title,
                         shortcutStr(ACTIONS[SEARCH_LIST_ACTION].key, true)+SEPARATOR+ACTIONS[SEARCH_LIST_ACTION].title+" ("+i18n("Queue")+")",
                         shortcutStr(ACTIONS[ADD_ACTION].skey, true)+SEPARATOR+ACTIONS[ADD_ACTION].title,
                         shortcutStr(LMS_TRACK_INFO_KEYBOARD)+SEPARATOR+i18n("Show current track information")
                       ]
                     : [ (IS_APPLE ? shortcutStr("up") : shortcutStr("up", false, true))+SEPARATOR+i18n("Increase volume"),
                         (IS_APPLE ? shortcutStr("down") : shortcutStr("down", false, true))+SEPARATOR+i18n("Decrease volume"),
                         (IS_APPLE ? shortcutStr("left") : shortcutStr("left", false, true))+SEPARATOR+i18n("Previous track"),
                         (IS_APPLE ? shortcutStr("right") : shortcutStr("right", false, true))+SEPARATOR+i18n("Next track"),
                         shortcutStr("space")+SEPARATOR+i18n("Play/pause"),
                         shortcutStr("home")+SEPARATOR+i18n("Go to homescreen"),
                         shortcutStr("esc")+SEPARATOR+i18n("Go back"),
                         shortcutStr(LMS_NAV_DRAWER_KEYBOARD)+SEPARATOR+i18n("Show main menu / shortcuts"),
                         shortcutStr(ACTIONS[SEARCH_LIB_ACTION].key)+SEPARATOR+ACTIONS[SEARCH_LIB_ACTION].title + " / " + ACTIONS[SEARCH_LIST_ACTION].title,
                         shortcutStr(ACTIONS[SEARCH_LIB_ACTION].key, false, true)+SEPARATOR+ACTIONS[ADV_SEARCH_ACTION].title,
                         shortcutStr(ACTIONS[SEARCH_LIST_ACTION].key, true)+SEPARATOR+ACTIONS[SEARCH_LIST_ACTION].title+" ("+i18n("Queue")+")",
                         shortcutStr(ACTIONS[PLAY_ACTION].skey, true)+SEPARATOR+ACTIONS[PLAY_ACTION].title,
                         shortcutStr(ACTIONS[ADD_ACTION].skey, true)+SEPARATOR+ACTIONS[ADD_ACTION].title,
                         shortcutStr(LMS_ADD_ITEM_ACTION_KEYBOARD, true)+SEPARATOR+i18n("Add favorite or podcast"),
                         shortcutStr(ACTIONS[ADD_FAV_FOLDER_ACTION].skey, true)+SEPARATOR+ACTIONS[ADD_FAV_FOLDER_ACTION].title,
                         shortcutStr(LMS_TRACK_INFO_KEYBOARD)+SEPARATOR+i18n("Show current track information")];
            if (this.$store.state.desktopLayout) {
                list.push(shortcutStr(LMS_EXPAND_NP_KEYBOARD, true)+SEPARATOR+i18n("Expand now playing"));
            }
            if (!queryParams.party) {
                list.push(shortcutStr(LMS_SAVE_QUEUE_KEYBOARD)+SEPARATOR+ACTIONS[PQ_SAVE_ACTION].title);
                list.push(shortcutStr(LMS_CLEAR_QUEUE_KEYBOARD)+SEPARATOR+i18n("Clear queue"));
                list.push(shortcutStr(ACTIONS[PQ_MOVE_QUEUE_ACTION].key)+SEPARATOR+ACTIONS[PQ_MOVE_QUEUE_ACTION].title);
                list.push(shortcutStr(ACTIONS[PQ_ADD_URL_ACTION].key)+SEPARATOR+ACTIONS[PQ_ADD_URL_ACTION].title);
                list.push(shortcutStr(ACTIONS[PQ_SORT_ACTION].key)+SEPARATOR+ACTIONS[PQ_SORT_ACTION].title);
            }
            list.push(shortcutStr(ACTIONS[PQ_SCROLL_ACTION].key)+SEPARATOR+ACTIONS[PQ_SCROLL_ACTION].title);
            if (this.$store.state.desktopLayout) {
                list.push(shortcutStr(LMS_TOGGLE_QUEUE_KEYBOARD, true)+SEPARATOR+i18n("Toggle queue"));
            }
            list.push(shortcutStr(LMS_UI_SETTINGS_KEYBOARD)+SEPARATOR+TB_UI_SETTINGS.title);
            if (!queryParams.party) {
                list.push(shortcutStr(LMS_PLAYER_SETTINGS_KEYBOARD)+SEPARATOR+TB_PLAYER_SETTINGS.title);
            }
            if (!queryParams.party && this.$store.state.unlockAll) {
                list.push(shortcutStr(LMS_SERVER_SETTINGS_KEYBOARD)+SEPARATOR+TB_SERVER_SETTINGS.title);
            }
            list.push(shortcutStr(LMS_INFORMATION_KEYBOARD)+SEPARATOR+TB_INFO.title);
            if (!queryParams.party) {
                list.push(shortcutStr(LMS_MANAGEPLAYERS_KEYBOARD)+SEPARATOR+TB_MANAGE_PLAYERS.title);
            }
            if (!queryParams.single) {
                list.push((IS_APPLE ? shortcutStr("(N)") : shortcutStr("(N)", false, true))+SEPARATOR+i18n("Switch to Nth player"));
            }
            if (!this.$store.state.desktopLayout) {
                list.push("F1"+SEPARATOR+i18n("Browse"));
                list.push("F2"+SEPARATOR+i18n("Playing"));
                list.push("F3"+SEPARATOR+i18n("Queue"));
            }
            if (!queryParams.party && undefined!=LMS_P_RP && this.$store.state.showRating) {
                list.push(shortcutStr("(N)", true)+SEPARATOR+i18n("Set rating (0..5)"));
            }
            bus.$emit('dlg.open', 'iteminfo', { list:list });
        },
        mediaControlsInfo(event) {
            storeClickOrTouchPos(event);
            bus.$emit('dlg.open', 'iteminfo', { list:[i18n("To support this feature, this app needs to fool your browser into thinking it is playing audio. This is accomplished by playing a silent audio file in a loop. Most browsers block auto-playing of audio so this cannot start until you have interacted with the app (e.g. clicked somewhere). Alternatively you can configure your browser to allow auto-play of audio for the URL you use to access this app (%1).", window.location.hostname+':'+window.location.port)]});
        },
        i18n(str, a1, a2) {
            if (this.show) {
                return i18n(str, a1, a2);
            } else {
                return str;
            }
        },
        showBrowseModesDialog(event) {
            storeClickOrTouchPos(event);
            this.browseModesDialog.show=true;
        },
        showDetailedHomeDialog(event) {
            storeClickOrTouchPos(event);
            let keys = Object.keys(this.detailedHomeValues);
            let items = [];
            for (let i=0, len=keys.length; i<len; ++i) {
                let key = keys[i];
                let val = this.detailedHomeValues[key];
                items.push({id:key, title:val.title, subtitle:val.subtitle, icon:val.icon, svg:val.svg, checked:this.detailedHomeItems.indexOf(key)>=0});
            }
            items.sort((a, b) => {
                let at = a.id.split("_")[0];
                let bt = b.id.split("_")[0];
                let astd = a.id.startsWith("std");
                let bstd = b.id.startsWith("std");
                if (at!=bt) {
                    let aid = astd ? "0"+a.id : a.id;
                    let bid = bstd ? "0"+b.id : b.id;
                    return aid<bid ? -1 : 1
                }
                if (!astd && !bstd) {
                    at = a.id.split("_")[1].substring(0, 4);
                    bt = b.id.split("_")[1].substring(0, 4);
                    if (at!=bt) {
                        return at<bt ? -1 : 1
                    }
                }
                return titleSort(a, b);
            });
            this.detailedHomeDialog.items=items;
            this.detailedHomeDialog.show=true;
        },
        setDetailedHome() {
            let checked = [];
            for (let i=0, loop=this.detailedHomeDialog.items, len=loop.length; i<len; ++i) {
                if (loop[i].checked) {
                    checked.push(loop[i].id);
                }
            }
            // Remove unchecked items
            for (let loop=this.detailedHomeItems, len=loop.length, i=len-1; i>=0; --i) {
                if (checked.indexOf(loop[i])<0) {
                    loop.splice(i, 1);
                }
            }
            // Add newly checked items (to end)
            for (let i=0, loop=checked, len=loop.length; i<len; ++i) {
                if (this.detailedHomeItems.indexOf(loop[i])<0) {
                    this.detailedHomeItems.push(loop[i]);
                }
            }
            this.detailedHomeDialog.items=[];
            this.detailedHomeDialog.show=false;
            this.$nextTick(function() { this.initScrollableSortable(); }.bind(this));
        },
        mouseDown(ev) {
            toolbarMouseDown(ev);
        },
        initScrollableSortable() {
            mskSortableDestroy(this.scrollableSortable);
            this.scrollableSortable = undefined;
            if (!this.show || !this.haveScrollableLists) {
                return;
            }
            let list = document.getElementById('ui-settings-scrollable-list');
            // Count visible rows (favorites may be hidden when sortFavorites is on)
            let rows = list ? list.querySelectorAll('.ui-settings-sort-row') : [];
            if (!list || rows.length < 2) {
                return;
            }
            // forceFallback: native HTML5 DnD inside a scrollable fullscreen dialog
            // loses to text-selection on desktop; mouse fallback is reliable.
            this.scrollableSortable = mskSortableCreate(list, {
                draggable: '> .ui-settings-sort-row',
                // Whole row (grip + icon + label) is the drag target.
                handle: '.ui-settings-sort-row',
                animation: 200,
                forceFallback: true,
                fallbackOnBody: true,
                fallbackTolerance: 4,
                delay: 0,
                delayOnTouchOnly: true,
                touchStartThreshold: 5,
                emitDragActive: false,
                scroll: list.closest('.v-card__text') || true,
                bubbleScroll: true,
                onEnd: function(evt) {
                    let indices = mskSortableReorderIndices(evt, this.detailedHomeItems.length);
                    if (!indices) {
                        this.$nextTick(function() { this.initScrollableSortable(); }.bind(this));
                        return;
                    }
                    let play = typeof flipListPrepare==='function' ? flipListPrepare(list, '.ui-settings-sort-row', 200) : function(){};
                    this.detailedHomeItems = arrayMove(this.detailedHomeItems.slice(), indices.from, indices.to);
                    this.$nextTick(function() {
                        play();
                        this.initScrollableSortable();
                    }.bind(this));
                }.bind(this)
            });
        }
    },
    watch: {
        'show': function(val) {
            this.$store.commit('dialogOpen', {name:'uisettings', shown:val});
            if (val) {
                this.$nextTick(function() { this.initScrollableSortable(); }.bind(this));
            } else {
                mskSortableDestroy(this.scrollableSortable);
                this.scrollableSortable = undefined;
            }
        },
        'sortFavorites': function() {
            if (this.show && !this._scrollableSortBusy) {
                this.$nextTick(function() { this.initScrollableSortable(); }.bind(this));
            }
        },
        'nativeManagePlugins': function(val) {
            lmsOptions.nativeManagePlugins = val;
            setLocalStorageVal('nativeManagePlugins', val);
        },
        'browseModesDialog.show': function(val) {
            this.$store.commit('dialogOpen', {name:'ui-browsemodes', shown:val});
        },
        'detailedHomeDialog.show': function(val) {
            this.$store.commit('dialogOpen', {name:'ui-detailedhome', shown:val});
        },
        'showMenu': function(newVal) {
            this.$store.commit('menuVisible', {name:'uisettings', shown:newVal});
        },
        mobileContextStyle: function(val) {
            if (!this.show) {
                return;
            }
            this.commitMobileContextStyle(val);
        },
        npMobileDetailStyle: function(val) {
            if (!this.show) {
                return;
            }
            this.commitNpMobileDetailStyle(val);
        }
    }
})

