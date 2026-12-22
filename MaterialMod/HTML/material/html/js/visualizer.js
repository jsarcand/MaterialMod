/**
 * LMS-Material: lightweight audio visualizer (Canvas 2D)
 *
 * MIT license.
 *
 * ---------------------------------------------------------------------------
 *  CALL CONTRACT FOR NATIVE HOSTS (LyrPlay via WKWebView.evaluateJavaScript)
 * ---------------------------------------------------------------------------
 *  Feature check : typeof window.lyrionVisualizerPush === 'function'
 *  Version       : window.LyrionVisualizer.VERSION  (integer, currently 1)
 *
 *  window.lyrionVisualizerPush(fft)
 *      fft  = one spectrum frame, low -> high frequency. Accepted forms:
 *             - plain array of numbers 0..255      e.g. [12,80,255,...]
 *             - plain array of floats 0..1         (detected: max<=1, scaled x255)
 *             - typed array (Uint8Array / Float32Array)
 *             - base64 string of raw bytes 0..255  (cheapest to build natively)
 *      Any length 8..4096 is accepted and resampled (log scale) to the bars on
 *      screen. Recommended: 64-128 bins, linear FFT magnitudes, 30 Hz
 *      (60 Hz max). Pushing faster than the display refresh only costs CPU.
 *      Returns true if accepted.
 *      Each push keeps the visualizer alive; if nothing arrives for 1.5 s it
 *      fades out and the canvas is hidden again (np-bar looks as before).
 *
 *  window.lyrionVisualizerStop()
 *      Optional. Call when native playback stops/pauses to fade out at once.
 *
 *  window.lyrionVisualizerSetAccent(color)
 *      color = '#rrggbb' | 'rgb(r,g,b)' | [r,g,b] | null.
 *      Overrides the cover-art accent until called again with null.
 *
 *  window.lyrionVisualizerInfo()
 *      Returns {version, style, active, instances} for diagnostics.
 *
 *  Everything above is a no-op-safe call: unknown input is ignored and never
 *  throws back into the native side.
 *
 *  JS API (for Material pages, later the full-screen / no-screen routes):
 *      var v = new LyrionVisualizer(canvas, {mode:'mini'|'full', style:'bars',
 *                                    accent:'#1db954', fps:30|60,
 *                                    onActiveChange:fn(bool), onStyleChange:fn(style),
 *                                    interactive:false});
 *      v.setStyle('bars'|'waveform'|'radial'|'particles');  v.cycleStyle();
 *      v.setAccent(color);  v.setPlaying(bool);  v.setVisible(bool);
 *      v.updateFromNative(fft);       // same as lyrionVisualizerPush
 *      v.startWebAudio(audioElement); // browser playback only, see notes
 *      v.destroy();
 *  The class knows nothing about the np-bar; the <lms-np-visualizer>
 *  component at the bottom of this file is the only np-bar glue.
 * ---------------------------------------------------------------------------
 */
'use strict';

var LyrionVisualizer = (function() {
    const STYLES = ['bars', 'waveform', 'radial', 'particles'];
    const RAW_MAX = 4096;
    const IDLE_MS = 1500;     // no data for this long -> fade out
    const FADE_MS = 450;
    const MAX_PARTICLES = 60;

    function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

    function prefersReducedMotion() {
        try { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
    }

    function isIOS() {
        let ua = navigator.userAgent || '';
        return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints>1);
    }

    function parseColor(c) {
        if (Array.isArray(c) && c.length>=3) {
            return [c[0]|0, c[1]|0, c[2]|0];
        }
        if ('string'!=typeof c) {
            return undefined;
        }
        c = c.trim();
        let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
        if (m) {
            let h = m[1];
            if (3==h.length) {
                h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
            }
            let n = parseInt(h, 16);
            return [(n>>16)&255, (n>>8)&255, n&255];
        }
        m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(c);
        if (m) {
            return [Math.min(255, parseInt(m[1])), Math.min(255, parseInt(m[2])), Math.min(255, parseInt(m[3]))];
        }
        return undefined;
    }

    /* ------------------------------------------------------------------ */
    /* Shared data hub: one native feed, any number of visualizers.        */
    /* ------------------------------------------------------------------ */
    const hub = {
        raw: new Float32Array(RAW_MAX), // 0..1
        rawLen: 0,
        lastAt: 0,
        frames: 0,
        nativeAccent: undefined,
        instances: [],
        solo: undefined,   // when set, only this instance may draw (e.g. full-screen view over the np-bar)
        media: undefined,  // shared Web Audio source {el, analyser, freq, time, tainted, zeroSince}
        notify() {
            for (let i=0, n=this.instances.length; i<n; ++i) {
                this.instances[i]._onData();
            }
        },
        setSolo(inst) {
            this.solo = inst || undefined;
            this.notify();
        },
        push(fft) {
            try {
                let len = 0;
                if ('string'==typeof fft) {
                    let bin = atob(fft);
                    len = Math.min(bin.length, RAW_MAX);
                    for (let i=0; i<len; ++i) {
                        this.raw[i] = bin.charCodeAt(i) / 255;
                    }
                } else if (fft && 'number'==typeof fft.length) {
                    len = Math.min(fft.length, RAW_MAX);
                    let max = 0;
                    let isFloat = fft instanceof Float32Array || fft instanceof Float64Array;
                    for (let i=0; i<len; ++i) {
                        let v = +fft[i];
                        if (!(v>0)) { v = 0; } // NaN / negative
                        if (v>max) { max = v; }
                        this.raw[i] = v;
                    }
                    let scale = (isFloat || max<=1) ? 1 : 1/255;
                    for (let i=0; i<len; ++i) {
                        let v = this.raw[i] * scale;
                        this.raw[i] = v>1 ? 1 : v;
                    }
                } else {
                    return false;
                }
                if (len<8) {
                    return false;
                }
                this.rawLen = len;
                this.lastAt = now();
                this.frames++;
                this.notify();
                return true;
            } catch (e) {
                return false;
            }
        },
        stop() {
            this.lastAt = 0;
            this.notify();
        },
        setAccent(c) {
            this.nativeAccent = (null==c || ''===c) ? undefined : parseColor(c);
            for (let i=0, n=this.instances.length; i<n; ++i) {
                this.instances[i]._applyAccent();
            }
        }
    };

    /* ------------------------------------------------------------------ */
    /* Web Audio: one AudioContext, one source node per element, ever.     */
    /* ------------------------------------------------------------------ */
    const webAudio = {
        ctx: undefined,
        sources: (typeof WeakMap!=='undefined') ? new WeakMap() : undefined,
        gestureBound: false,
        context() {
            if (!this.ctx) {
                let AC = window.AudioContext || window.webkitAudioContext;
                if (!AC) {
                    return undefined;
                }
                this.ctx = new AC();
            }
            if ('suspended'==this.ctx.state) {
                this.ctx.resume().catch(function() {});
                this.bindGesture();
            }
            return this.ctx;
        },
        bindGesture() {
            if (this.gestureBound) {
                return;
            }
            this.gestureBound = true;
            let self = this;
            let resume = function() {
                if (self.ctx && 'suspended'==self.ctx.state) {
                    self.ctx.resume().catch(function() {});
                }
                if (!self.ctx || 'running'==self.ctx.state) {
                    ['touchend', 'click', 'keydown'].forEach(function(ev) { document.removeEventListener(ev, resume, true); });
                    self.gestureBound = false;
                }
            };
            ['touchend', 'click', 'keydown'].forEach(function(ev) { document.addEventListener(ev, resume, true); });
        },
        // A cross-origin stream without CORS would be routed through Web Audio
        // as silence, muting what the user hears. Refuse those up front.
        safeOrigin(el) {
            let src = el.currentSrc || el.src;
            if (!src || src.startsWith('blob:') || src.startsWith('data:')) {
                return true;
            }
            try {
                let u = new URL(src, window.location.href);
                return u.origin==window.location.origin || !!el.crossOrigin;
            } catch (e) {
                return false;
            }
        },
        analyserFor(el) {
            if (!this.sources) {
                return undefined;
            }
            let entry = this.sources.get(el);
            if (entry) {
                return entry.analyser;
            }
            let ctx = this.context();
            if (!ctx) {
                return undefined;
            }
            let src = ctx.createMediaElementSource(el); // only ever once per element
            let analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            analyser.smoothingTimeConstant = 0.6;
            src.connect(analyser);
            analyser.connect(ctx.destination); // keep the audio audible
            this.sources.set(el, {src:src, analyser:analyser});
            return analyser;
        }
    };

    /* ------------------------------------------------------------------ */
    /* The visualizer                                                      */
    /* ------------------------------------------------------------------ */
    class LyrionVisualizer {
        constructor(canvas, opts) {
            opts = opts || {};
            this.canvas = canvas;
            this.ctx = canvas.getContext('2d', {alpha:true}) || canvas.getContext('2d');
            this.mode = 'full'==opts.mode ? 'full' : 'mini';
            this.style = STYLES.includes(opts.style) ? opts.style : 'bars';
            this.accent = opts.accent || '#1db954';
            this.interactive = !!opts.interactive;
            this.peaks = undefined==opts.peaks ? 'full'==opts.mode : !!opts.peaks;
            this.onActiveChange = opts.onActiveChange;
            this.onStyleChange = opts.onStyleChange;
            this.reducedMotion = prefersReducedMotion();
            this.fps = opts.fps || (this.reducedMotion ? 15 : (isIOS() || 'mini'==this.mode ? 30 : 60));
            this.frameMs = 1000 / this.fps;

            this.maxBars = 'full'==this.mode ? 128 : 96;
            this.target = new Float32Array(this.maxBars);
            this.level = new Float32Array(this.maxBars); // smoothed 0..1
            this.peak = new Float32Array(this.maxBars);
            this.peakHold = new Float32Array(this.maxBars);
            this.binStart = new Uint16Array(this.maxBars);
            this.binEnd = new Uint16Array(this.maxBars);
            this.mapFor = -1; this.mapBars = -1;
            this.bars = 48;
            this.px = new Float32Array(MAX_PARTICLES); this.py = new Float32Array(MAX_PARTICLES);
            this.pvx = new Float32Array(MAX_PARTICLES); this.pvy = new Float32Array(MAX_PARTICLES);
            this.plife = new Float32Array(MAX_PARTICLES); this.psize = new Float32Array(MAX_PARTICLES);
            this.spawnAcc = 0;
            this.phase = 0;

            this.running = false;
            this.active = false;
            this.playing = true;
            this.visible = true;
            this.pageVisible = !document.hidden;
            this.fade = 0;          // 0..1 global intensity, used for fade in / out
            this.lastFrame = 0;
            this.lastTick = 0;
            this.w = 0; this.h = 0; this.dpr = 1;
            this.gradKey = '';
            this.grad = undefined;
            this._raf = 0;

            this._tick = this._tick.bind(this);
            this._onVisibility = this._onVisibility.bind(this);
            this._resize();
            if (typeof ResizeObserver!=='undefined') {
                this._ro = new ResizeObserver(() => { this._resize(); });
                this._ro.observe(canvas);
            } else {
                this._onWinResize = () => { this._resize(); };
                window.addEventListener('resize', this._onWinResize, {passive:true});
            }
            if (false!==opts.observeVisibility && typeof IntersectionObserver!=='undefined') {
                this._io = new IntersectionObserver((entries) => {
                    let e = entries[entries.length-1];
                    this.setVisible(e.isIntersecting);
                });
                this._io.observe(canvas);
            }
            document.addEventListener('visibilitychange', this._onVisibility);
            if (this.interactive) {
                this._onTap = (ev) => { ev.stopPropagation(); this.cycleStyle(); };
                canvas.addEventListener('click', this._onTap);
            }
            this._applyAccent();
            hub.instances.push(this);
            this._onData();
        }

        /* ---- public API ---- */
        static get STYLES() { return STYLES.slice(); }
        static get VERSION() { return 1; }
        static updateFromNative(fft) { return hub.push(fft); }
        static stop() { hub.stop(); }
        static setNativeAccent(c) { hub.setAccent(c); }

        setStyle(s) {
            if (STYLES.includes(s) && s!=this.style) {
                this.style = s;
                this.spawnAcc = 0;
                this.plife.fill(0);
                if (!this.running) { this._drawOnce(); }
            }
        }
        cycleStyle() {
            let s = STYLES[(STYLES.indexOf(this.style)+1) % STYLES.length];
            this.setStyle(s);
            if (this.onStyleChange) { try { this.onStyleChange(s); } catch (e) { } }
            return s;
        }
        setAccent(c) {
            this.coverAccent = parseColor(c);
            this._applyAccent();
        }
        setPlaying(p) { this.playing = !!p; this._onData(); }
        setVisible(v) { this.visible = !!v; this._onData(); }
        updateFromNative(fft) {
            return hub.push(fft);
        }
        get dataArray() { return hub.media ? hub.media.freq : undefined; }
        // Web Audio source is shared by every instance (one analyser per element, ever).
        startWebAudio(audioEl) { return LyrionVisualizer.attachMediaElement(audioEl); }
        stopWebAudio() { LyrionVisualizer.detachMediaElement(); }
        static attachMediaElement(audioEl) {
            try {
                if (!audioEl || !webAudio.safeOrigin(audioEl)) {
                    console.info('[visualizer] Web Audio skipped: cross-origin stream without CORS');
                    return false;
                }
                if (hub.media && hub.media.el===audioEl) {
                    return true;
                }
                LyrionVisualizer.detachMediaElement();
                let analyser = webAudio.analyserFor(audioEl);
                if (!analyser) {
                    return false;
                }
                let m = {el:audioEl, analyser:analyser, freq:new Uint8Array(analyser.frequencyBinCount),
                         time:new Uint8Array(analyser.fftSize), tainted:false, zeroSince:0,
                         onMedia:function() { hub.notify(); }};
                ['play', 'playing', 'pause', 'ended'].forEach(function(ev) { audioEl.addEventListener(ev, m.onMedia); });
                hub.media = m;
                hub.notify();
                return true;
            } catch (e) {
                console.info('[visualizer] Web Audio unavailable', e && e.message);
                return false;
            }
        }
        static detachMediaElement() {
            let m = hub.media;
            if (m) {
                ['play', 'playing', 'pause', 'ended'].forEach(function(ev) { m.el.removeEventListener(ev, m.onMedia); });
                hub.media = undefined; // the source node stays bound to the element (Web Audio rule) and is reused on re-attach
                hub.notify();
            }
        }
        static setSolo(inst) { hub.setSolo(inst); }
        destroy() {
            this._stop();
            let wasSolo = hub.solo===this;
            if (wasSolo) { hub.solo = undefined; }
            let i = hub.instances.indexOf(this);
            if (i>=0) { hub.instances.splice(i, 1); }
            if (this._ro) { this._ro.disconnect(); }
            if (this._io) { this._io.disconnect(); }
            if (this._onWinResize) { window.removeEventListener('resize', this._onWinResize); }
            if (this._onTap) { this.canvas.removeEventListener('click', this._onTap); }
            document.removeEventListener('visibilitychange', this._onVisibility);
            this._setActive(false);
            this.canvas.width = 0; this.canvas.height = 0; // release the backing store
            if (wasSolo) { hub.notify(); }
        }

        /* ---- source / lifecycle ---- */
        _webAudioLive() {
            let m = hub.media;
            return !!m && !m.el.paused && !m.el.ended && !m.tainted;
        }
        _hasData(t) {
            return (hub.lastAt>0 && (t-hub.lastAt)<IDLE_MS) || this._webAudioLive();
        }
        _allowed() {
            return this.playing && this.visible && this.pageVisible && (!hub.solo || hub.solo===this);
        }
        _onData() {
            let t = now();
            if (this._allowed() && this._hasData(t)) {
                this._setActive(true);
                this._start();
            }
            // otherwise the loop fades out by itself; if not running nothing to do
            if (!this.running && this.active && !(this._allowed() && this._hasData(t))) {
                this._setActive(false);
            }
        }
        _onVisibility() {
            this.pageVisible = !document.hidden;
            if (!this.pageVisible) {
                this._stop();
                this.fade = 0;
                this._setActive(false);
            } else {
                this._onData();
            }
        }
        _setActive(a) {
            if (a!=this.active) {
                this.active = a;
                if (this.onActiveChange) { try { this.onActiveChange(a); } catch (e) { } }
            }
        }
        _start() {
            if (!this.running) {
                this.running = true;
                this.lastTick = now();
                this.lastFrame = 0;
                this._raf = requestAnimationFrame(this._tick);
            }
        }
        _stop() {
            this.running = false;
            if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
        }

        /* ---- sizing / colour ---- */
        _resize() {
            let dpr = Math.min(window.devicePixelRatio || 1, 2);
            let w = this.canvas.offsetWidth, h = this.canvas.offsetHeight;
            if (w==this.w && h==this.h && dpr==this.dpr) {
                return;
            }
            this.w = w; this.h = h; this.dpr = dpr;
            this.canvas.width = Math.max(1, Math.round(w * dpr));
            this.canvas.height = Math.max(1, Math.round(h * dpr));
            this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            let spacing = 'full'==this.mode ? 10 : 9;
            this.bars = Math.max(16, Math.min(this.maxBars, Math.floor(w / spacing)));
            this.gradKey = '';
            if (!this.running) { this._drawOnce(); }
        }
        _applyAccent() {
            let rgb = hub.nativeAccent || this.coverAccent || parseColor(this.accent) || [29, 185, 84];
            this.rgb = rgb;
            this.colSolid = 'rgb('+rgb[0]+','+rgb[1]+','+rgb[2]+')';
            // light tint for peaks / highlights
            let l = [rgb[0]+(255-rgb[0])*0.45|0, rgb[1]+(255-rgb[1])*0.45|0, rgb[2]+(255-rgb[2])*0.45|0];
            this.colLight = 'rgb('+l[0]+','+l[1]+','+l[2]+')';
            this.colFaint = 'rgba('+rgb[0]+','+rgb[1]+','+rgb[2]+',0.25)';
            this.gradKey = '';
        }
        _gradient() {
            let key = this.colSolid+this.h+this.style;
            if (key!=this.gradKey) {
                let g = this.ctx.createLinearGradient(0, this.h, 0, 0);
                let r = this.rgb;
                g.addColorStop(0, 'rgba('+r[0]+','+r[1]+','+r[2]+',0.55)');
                g.addColorStop(0.6, this.colSolid);
                g.addColorStop(1, this.colLight);
                this.grad = g;
                this.gradKey = key;
            }
            return this.grad;
        }

        /* ---- data ---- */
        _buildMap(len) {
            let n = this.bars;
            // log-spaced bins, skip DC; low bars get at least one bin each
            let lo = 1, hi = Math.max(lo+1, Math.floor(len*0.92));
            let ratio = hi/lo;
            for (let i=0; i<n; ++i) {
                let a = Math.floor(lo * Math.pow(ratio, i/n));
                let b = Math.floor(lo * Math.pow(ratio, (i+1)/n));
                if (b<=a) { b = a+1; }
                this.binStart[i] = Math.min(a, len-1);
                this.binEnd[i] = Math.min(b, len);
            }
            this.mapFor = len; this.mapBars = n;
        }
        _sample(t, dt) {
            let n = this.bars;
            let src = undefined, len = 0, scale = 1;
            if (this._webAudioLive()) {
                let m = hub.media;
                m.analyser.getByteFrequencyData(m.freq);
                src = m.freq; len = m.freq.length; scale = 1/255;
                // CORS-tainted or silent graph: all zeros while "playing"
                let sum = 0;
                for (let i=0; i<len; i+=4) { sum += src[i]; }
                if (0==sum) {
                    if (!m.zeroSince) { m.zeroSince = t; }
                    else if (t-m.zeroSince>2500 && !m.tainted) {
                        m.tainted = true;
                        console.info('[visualizer] Web Audio gives silence (tainted stream?), disabling');
                    }
                } else {
                    m.zeroSince = 0;
                }
            } else if (hub.lastAt>0 && (t-hub.lastAt)<IDLE_MS) {
                src = hub.raw; len = hub.rawLen;
            }
            if (src && len>=8) {
                if (len!=this.mapFor || n!=this.mapBars) { this._buildMap(len); }
                for (let i=0; i<n; ++i) {
                    let a = this.binStart[i], b = this.binEnd[i], m = 0;
                    for (let k=a; k<b; ++k) { let v = src[k]; if (v>m) { m = v; } }
                    m *= scale;
                    // gentle treble lift so the right side is not flat
                    m *= 0.85 + 0.35*(i/n);
                    this.target[i] = m>1 ? 1 : m;
                }
            } else {
                for (let i=0; i<n; ++i) { this.target[i] = 0; }
            }
            // smoothing: fast attack, frame-rate independent release
            let k = dt/16.67;
            let attack = this.reducedMotion ? 0.25 : 0.6;
            let release = Math.pow(this.reducedMotion ? 0.9 : 0.86, k);
            let peakFall = 0.03*k;
            for (let i=0; i<n; ++i) {
                let tg = this.target[i], l = this.level[i];
                l = tg>l ? l+(tg-l)*Math.min(1, attack*k) : Math.max(tg, l*release);
                this.level[i] = l;
                if (l>=this.peak[i]) { this.peak[i] = l; this.peakHold[i] = 300; }
                else if (this.peakHold[i]>0) { this.peakHold[i] -= dt; }
                else { this.peak[i] = Math.max(l, this.peak[i]-peakFall); }
            }
        }

        /* ---- loop ---- */
        _tick(ts) {
            if (!this.running) { return; }
            this._raf = requestAnimationFrame(this._tick);
            if (this.lastFrame && ts-this.lastFrame < this.frameMs-2) {
                return; // frame skip (30 fps on iOS)
            }
            let t = now();
            let dt = Math.min(100, t-this.lastTick);
            this.lastTick = t;
            this.lastFrame = ts;
            let live = this._allowed() && this._hasData(t);
            this.fade = live ? Math.min(1, this.fade+dt/FADE_MS) : Math.max(0, this.fade-dt/FADE_MS);
            if (!live && this.active) {
                this._setActive(false); // CSS fades the canvas, we fade the drawing
            }
            this._sample(t, dt);
            this._render(dt);
            if (!live && this.fade<=0) {
                this._stop();
                this.ctx.clearRect(0, 0, this.w, this.h);
            }
        }
        _drawOnce() {
            if (this.w>0 && this.h>0) {
                this._render(0);
            }
        }
        _render(dt) {
            let ctx = this.ctx, w = this.w, h = this.h;
            ctx.clearRect(0, 0, w, h);
            if (w<=0 || h<=0 || this.fade<=0) { return; }
            ctx.globalAlpha = this.fade;
            ctx.fillStyle = ctx.strokeStyle = this.colSolid;
            if ('bars'==this.style) { this._bars(w, h); }
            else if ('waveform'==this.style) { this._wave(w, h, dt); }
            else if ('radial'==this.style) { this._radial(w, h, dt); }
            else { this._particles(w, h, dt); }
            ctx.globalAlpha = 1;
        }

        /* ---- styles ---- */
        _bars(w, h) {
            let ctx = this.ctx, n = this.bars, bw = w / n;
            let barW = Math.max(2, bw*0.62), off = (bw-barW)/2;
            let maxH = h * ('full'==this.mode ? 0.9 : 0.78);
            let r = Math.min(barW/2, 3);
            ctx.fillStyle = this._gradient();
            ctx.beginPath();
            for (let i=0; i<n; ++i) {
                let bh = Math.max(1.5, this.level[i]*maxH);
                this._roundRect(ctx, i*bw+off, h-bh, barW, bh, r);
            }
            ctx.fill();
            if (!this.peaks) { return; }
            // peak caps
            ctx.fillStyle = this.colLight;
            ctx.beginPath();
            for (let i=0; i<n; ++i) {
                let p = this.peak[i];
                if (p>0.04) {
                    ctx.rect(i*bw+off, h-p*maxH-3, barW, 1.5);
                }
            }
            ctx.fill();
        }
        _roundRect(ctx, x, y, w, h, r) {
            if (h<2*r) { r = h/2; }
            ctx.moveTo(x+r, y);
            ctx.lineTo(x+w-r, y);
            ctx.quadraticCurveTo(x+w, y, x+w, y+r);
            ctx.lineTo(x+w, y+h);
            ctx.lineTo(x, y+h);
            ctx.lineTo(x, y+r);
            ctx.quadraticCurveTo(x, y, x+r, y);
        }
        _wave(w, h, dt) {
            let ctx = this.ctx, mid = h/2;
            let amp = h * ('full'==this.mode ? 0.42 : 0.36);
            let pts = 'full'==this.mode ? 96 : 64;
            let step = w/(pts-1);
            ctx.lineWidth = 'full'==this.mode ? 2.5 : 2;
            ctx.lineJoin = ctx.lineCap = 'round';
            ctx.beginPath();
            if (this._webAudioLive()) {
                // real oscilloscope from time-domain data
                let ta = hub.media.time;
                hub.media.analyser.getByteTimeDomainData(ta);
                let len = ta.length;
                for (let i=0; i<pts; ++i) {
                    let v = (ta[Math.floor(i*(len-1)/(pts-1))]-128)/128;
                    let y = mid - v*amp*1.4;
                    if (0==i) { ctx.moveTo(0, y); } else { ctx.lineTo(i*step, y); }
                }
            } else {
                // synthesise a smooth line: a few partials driven by band energy
                this.phase += (dt||16)*0.0022;
                let n = this.bars, bands = 6, per = Math.max(1, Math.floor(n/bands));
                let e0=0,e1=0,e2=0,e3=0,e4=0,e5=0;
                for (let b=0; b<bands; ++b) {
                    let s = 0;
                    for (let i=b*per, end=Math.min(n, (b+1)*per); i<end; ++i) { s += this.level[i]; }
                    s /= per;
                    if (0==b) e0=s; else if (1==b) e1=s; else if (2==b) e2=s; else if (3==b) e3=s; else if (4==b) e4=s; else e5=s;
                }
                let ph = this.phase, prevX = 0, prevY = mid;
                for (let i=0; i<pts; ++i) {
                    let x = i/(pts-1);
                    let env = Math.sin(Math.PI*x); // taper at the edges
                    let v = e0*Math.sin(x*6.28*1.0+ph)*0.9
                          + e1*Math.sin(x*6.28*2.0-ph*1.3)*0.7
                          + e2*Math.sin(x*6.28*3.5+ph*1.7)*0.55
                          + e3*Math.sin(x*6.28*5.0-ph*2.1)*0.45
                          + e4*Math.sin(x*6.28*7.5+ph*2.6)*0.35
                          + e5*Math.sin(x*6.28*11.0-ph*3.2)*0.3;
                    v *= 1.7;
                    v = v>1 ? 1 : (v<-1 ? -1 : v);
                    let y = mid - v*env*amp;
                    let px = i*step;
                    if (0==i) { ctx.moveTo(px, y); }
                    else { let cx = (prevX+px)/2; ctx.quadraticCurveTo(prevX, prevY, cx, (prevY+y)/2); }
                    prevX = px; prevY = y;
                }
                ctx.lineTo(w, prevY);
            }
            ctx.strokeStyle = this._gradient();
            ctx.stroke();
        }
        _radial(w, h, dt) {
            let ctx = this.ctx, n = Math.min(this.bars, 'full'==this.mode ? 96 : 64);
            let cx = w/2, cy = h/2;
            let size = Math.min(w, h);
            let base = size*('full'==this.mode ? 0.2 : 0.22);
            let len = size*('full'==this.mode ? 0.28 : 0.27);
            let bass = 0;
            for (let i=0; i<4; ++i) { bass += this.level[i]; }
            bass /= 4;
            this.phase += (dt||16)*0.00015;
            let r0 = base*(1+bass*0.18);
            ctx.lineCap = 'round';
            ctx.lineWidth = Math.max(1.5, (6.28*r0/n)*0.55);
            ctx.strokeStyle = this.colSolid;
            ctx.beginPath();
            for (let i=0; i<n; ++i) {
                // mirror the spectrum so the ring is symmetric
                let idx = i<n/2 ? i : n-1-i;
                let v = this.level[Math.floor(idx*this.bars/n*2) % this.bars] || 0;
                let a = this.phase + (i/n)*6.2832 - 1.5708;
                let ca = Math.cos(a), sa = Math.sin(a);
                let r1 = r0 + 1 + v*len;
                ctx.moveTo(cx+ca*r0, cy+sa*r0);
                ctx.lineTo(cx+ca*r1, cy+sa*r1);
            }
            ctx.stroke();
            ctx.globalAlpha = this.fade*(0.35+bass*0.4);
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = this.colLight;
            ctx.beginPath();
            ctx.arc(cx, cy, Math.max(1, r0-3), 0, 6.2832);
            ctx.stroke();
            ctx.globalAlpha = this.fade;
            if ('mini'==this.mode) {
                // in a wide bar, add low side bars so the edges are not empty
                let side = Math.max(0, (w-size)/2 - 8);
                if (side>40) {
                    ctx.fillStyle = this.colFaint;
                    let m = Math.min(24, Math.floor(side/8)), bw = side/m;
                    ctx.beginPath();
                    for (let i=0; i<m; ++i) {
                        let v = this.level[Math.floor(i*this.bars/m)];
                        let bh = Math.max(1, v*h*0.45);
                        ctx.rect(cx-size/2-8-(i+1)*bw, h-bh, bw*0.6, bh);
                        ctx.rect(cx+size/2+8+i*bw+bw*0.4, h-bh, bw*0.6, bh);
                    }
                    ctx.fill();
                }
            }
        }
        _particles(w, h, dt) {
            let ctx = this.ctx, n = this.bars;
            let k = (dt||16)/16.67;
            let bass = 0, mid = 0, nb = Math.max(1, Math.floor(n/8));
            for (let i=0; i<nb; ++i) { bass += this.level[i]; }
            for (let i=nb; i<n; ++i) { mid += this.level[i]; }
            bass /= nb; mid /= Math.max(1, n-nb);
            let cap = this.reducedMotion ? 20 : MAX_PARTICLES;
            // spawn proportional to energy, from the pool only
            this.spawnAcc += (bass*1.6 + mid*0.8) * k * 1.6;
            for (let i=0; i<cap && this.spawnAcc>=1; ++i) {
                if (this.plife[i]<=0) {
                    this.spawnAcc -= 1;
                    let band = Math.floor(Math.random()*n);
                    let e = this.level[band];
                    this.px[i] = (band+Math.random())*(w/n);
                    this.py[i] = h + 2;
                    this.pvx[i] = (Math.random()-0.5)*0.6;
                    this.pvy[i] = -(0.5 + e*2.2 + bass*1.2) * (h/60);
                    this.psize[i] = 1.5 + e*('full'==this.mode ? 4 : 3);
                    this.plife[i] = 1;
                }
            }
            if (this.spawnAcc>4) { this.spawnAcc = 4; }
            // faint floor glow from the spectrum
            ctx.fillStyle = this.colFaint;
            ctx.beginPath();
            let bw = w/n;
            for (let i=0; i<n; ++i) {
                let bh = this.level[i]*h*0.25;
                if (bh>0.5) { ctx.rect(i*bw, h-bh, bw*0.8, bh); }
            }
            ctx.fill();
            ctx.fillStyle = this.colLight;
            for (let i=0; i<cap; ++i) {
                let life = this.plife[i];
                if (life<=0) { continue; }
                this.px[i] += this.pvx[i]*k;
                this.py[i] += this.pvy[i]*k;
                this.pvy[i] *= Math.pow(0.985, k);
                this.plife[i] = life - 0.012*k*(1+ (h<80 ? 1 : 0));
                if (this.py[i]<-4 || this.plife[i]<=0) { this.plife[i] = 0; continue; }
                ctx.globalAlpha = this.fade*Math.min(1, life*1.4);
                let s = this.psize[i];
                ctx.fillRect(this.px[i]-s/2, this.py[i]-s/2, s, s);
            }
            ctx.globalAlpha = this.fade;
        }
    }

    // globals for native hosts
    /* Shared spectrum reader for other renderers (visualizer-3d.js): fills out[0..n-1]
       with 0..1 log-spaced levels from the native feed or the shared Web Audio
       source. Returns false when no source is live. No allocation after the first call. */
    const sb = { start: new Uint16Array(256), end: new Uint16Array(256), len: -1, n: -1 };
    LyrionVisualizer.sampleBins = function(out, n) {
        let t = now(), src, len = 0, scale = 1;
        let m = hub.media;
        if (m && !m.el.paused && !m.el.ended && !m.tainted) {
            m.analyser.getByteFrequencyData(m.freq);
            src = m.freq; len = m.freq.length; scale = 1/255;
        } else if (hub.lastAt>0 && (t-hub.lastAt)<IDLE_MS) {
            src = hub.raw; len = hub.rawLen;
        }
        if (!src || len<8) {
            out.fill(0);
            return false;
        }
        n = Math.min(n, 256);
        if (len!=sb.len || n!=sb.n) {
            let lo = 1, hi = Math.max(lo+1, Math.floor(len*0.92)), ratio = hi/lo;
            for (let i=0; i<n; ++i) {
                let a = Math.floor(lo*Math.pow(ratio, i/n)), b = Math.floor(lo*Math.pow(ratio, (i+1)/n));
                if (b<=a) { b = a+1; }
                sb.start[i] = Math.min(a, len-1); sb.end[i] = Math.min(b, len);
            }
            sb.len = len; sb.n = n;
        }
        for (let i=0; i<n; ++i) {
            let v = 0;
            for (let k=sb.start[i]; k<sb.end[i]; ++k) { if (src[k]>v) { v = src[k]; } }
            v *= scale*(0.85 + 0.35*(i/n));
            out[i] = v>1 ? 1 : v;
        }
        return true;
    };
    LyrionVisualizer.hasData = function() {
        let m = hub.media;
        return (hub.lastAt>0 && (now()-hub.lastAt)<IDLE_MS) || (!!m && !m.el.paused && !m.el.ended && !m.tainted);
    };
    // Other renderers join the same lifecycle (solo, data notifications) through these.
    LyrionVisualizer.register = function(r) { if (hub.instances.indexOf(r)<0) { hub.instances.push(r); } };
    LyrionVisualizer.unregister = function(r) {
        let i = hub.instances.indexOf(r);
        if (i>=0) { hub.instances.splice(i, 1); }
        if (hub.solo===r) { hub.solo = undefined; hub.notify(); }
    };
    LyrionVisualizer.isSoloBlocked = function(r) { return !!hub.solo && hub.solo!==r; };
    LyrionVisualizer.parseColor = parseColor;

    window.lyrionVisualizerPush = function(fft) { return hub.push(fft); };
    window.lyrionVisualizerStop = function() { hub.stop(); return true; };
    window.lyrionVisualizerSetAccent = function(c) { hub.setAccent(c); return true; };
    window.lyrionVisualizerInfo = function() {
        let i0 = hub.instances[0];
        return {version:1, style:i0 ? i0.style : undefined, active:!!(i0 && i0.active), instances:hub.instances.length, frames:hub.frames};
    };
    return LyrionVisualizer;
})();
window.LyrionVisualizer = LyrionVisualizer;

/* --------------------------------------------------------------------------
 * <lms-np-visualizer> : np-bar glue. Only created when Vue is present.
 *   - canvas behind the np-bar text, hidden until a data source is active
 *   - style from $store.state.npVisualizer ('off'|'bars'|'waveform'|'radial'|'particles')
 *   - long-press (600 ms, no movement) on the bar background cycles styles
 *   - accent from currentcover.js 'coverAccent' event, else theme accent
 * ------------------------------------------------------------------------ */
if (typeof Vue!=='undefined') {
Vue.component('lms-np-visualizer', {
    template: `<canvas class="np-bar-viz" v-bind:class="{'np-bar-viz-on':active}" aria-hidden="true"></canvas>`,
    props: { playing: { type: Boolean, default: false } },
    data() {
        return { active: false };
    },
    computed: {
        vizStyle() {
            let s = this.$store.state.npVisualizer;
            return ('off'==s || LyrionVisualizer.STYLES.includes(s)) ? s : 'bars';
        }
    },
    watch: {
        vizStyle(s) {
            this.applyStyle(s);
        },
        playing(p) {
            if (this.viz) { this.viz.setPlaying(p); }
        }
    },
    mounted() {
        this.onCoverAccent = function(hex) {
            this.coverAccent = hex;
            if (this.viz) { this.viz.setAccent(hex || this.themeAccent()); }
        }.bind(this);
        bus.$on('coverAccent', this.onCoverAccent);
        if (typeof currentCover!=='undefined' && currentCover && currentCover.coverAccent) {
            this.coverAccent = currentCover.coverAccent;
        }
        this.applyStyle(this.vizStyle);
        this.bindLongPress();
    },
    beforeDestroy() {
        bus.$off('coverAccent', this.onCoverAccent);
        this.unbindLongPress();
        if (this.viz) { this.viz.destroy(); this.viz = undefined; }
    },
    methods: {
        themeAccent() {
            let c = getComputedStyle(document.documentElement).getPropertyValue('--accent-color');
            return (c && c.trim()) || '#1db954';
        },
        applyStyle(s) {
            if ('off'==s) {
                if (this.viz) { this.viz.destroy(); this.viz = undefined; }
                this.active = false;
                return;
            }
            if (!this.viz) {
                this.viz = new LyrionVisualizer(this.$el, {
                    mode: 'mini', style: s, accent: this.coverAccent || this.themeAccent(),
                    onActiveChange: function(a) {
                        if (a && !this.coverAccent && this.viz) { this.viz.setAccent(this.themeAccent()); }
                        this.active = a;
                    }.bind(this)
                });
                this.viz.setPlaying(this.playing);
            } else {
                this.viz.setStyle(s);
            }
        },
        bindLongPress() {
            let bar = this.$el.parentNode;
            if (!bar) { return; }
            this.lpBar = bar;
            let self = this;
            let ignore = '.v-btn,button,.np-bar-image,.np-bar-slider,.np-bar-action-cluster,.v-rating,a,input';
            this.lpStart = function(ev) {
                if (!self.active || !self.viz) { return; }
                let p = ev.touches ? ev.touches[0] : ev;
                if ((ev.touches && ev.touches.length>1) || (undefined!=ev.button && 0!=ev.button)) { return; }
                if (ev.target && ev.target.closest && ev.target.closest(ignore)) { return; }
                self.lpX = p.clientX; self.lpY = p.clientY;
                clearTimeout(self.lpTimer);
                self.lpTimer = setTimeout(function() {
                    self.lpTimer = undefined;
                    if (!self.viz) { return; }
                    let next = LyrionVisualizer.STYLES[(LyrionVisualizer.STYLES.indexOf(self.viz.style)+1) % LyrionVisualizer.STYLES.length];
                    self.lpSuppressUntil = Date.now()+900;
                    self.$store.commit('setUiSettings', {npVisualizer:next});
                    bus.$emit('showMessage', i18n('Visualizer: %1', self.styleName(next)), 1500);
                }, 600);
            };
            this.lpMove = function(ev) {
                if (!self.lpTimer) { return; }
                let p = ev.touches ? ev.touches[0] : ev;
                if (Math.abs(p.clientX-self.lpX)>10 || Math.abs(p.clientY-self.lpY)>10) {
                    clearTimeout(self.lpTimer); self.lpTimer = undefined;
                }
            };
            this.lpEnd = function() {
                if (self.lpTimer) { clearTimeout(self.lpTimer); self.lpTimer = undefined; }
            };
            // swallow the click that ends a long-press so the bar does not open now-playing
            this.lpClick = function(ev) {
                if (self.lpSuppressUntil && Date.now()<self.lpSuppressUntil) {
                    self.lpSuppressUntil = 0;
                    ev.stopImmediatePropagation();
                    ev.preventDefault();
                }
            };
            this.lpMenu = function(ev) {
                if (self.lpTimer || (self.lpSuppressUntil && Date.now()<self.lpSuppressUntil)) { ev.preventDefault(); }
            };
            let pas = {passive:true};
            bar.addEventListener('touchstart', this.lpStart, pas);
            bar.addEventListener('touchmove', this.lpMove, pas);
            bar.addEventListener('touchend', this.lpEnd, pas);
            bar.addEventListener('touchcancel', this.lpEnd, pas);
            bar.addEventListener('mousedown', this.lpStart, pas);
            bar.addEventListener('mousemove', this.lpMove, pas);
            bar.addEventListener('mouseup', this.lpEnd, pas);
            bar.addEventListener('click', this.lpClick, true);
            bar.addEventListener('contextmenu', this.lpMenu, true);
        },
        unbindLongPress() {
            let bar = this.lpBar;
            clearTimeout(this.lpTimer);
            if (!bar) { return; }
            bar.removeEventListener('touchstart', this.lpStart);
            bar.removeEventListener('touchmove', this.lpMove);
            bar.removeEventListener('touchend', this.lpEnd);
            bar.removeEventListener('touchcancel', this.lpEnd);
            bar.removeEventListener('mousedown', this.lpStart);
            bar.removeEventListener('mousemove', this.lpMove);
            bar.removeEventListener('mouseup', this.lpEnd);
            bar.removeEventListener('click', this.lpClick, true);
            bar.removeEventListener('contextmenu', this.lpMenu, true);
            this.lpBar = undefined;
        },
        styleName(s) {
            return 'bars'==s ? i18n('Bars') : 'waveform'==s ? i18n('Waveform') : 'radial'==s ? i18n('Radial') : 'particles'==s ? i18n('Particles') : i18n('Off');
        }
    }
});
}

/* --------------------------------------------------------------------------
 * Full-screen visualizer view (Home > Extras > Visualizer).
 *   lyrionVisualizerOpen()  - open it (also used by the Extras entry)
 *   lyrionVisualizerClose() - close it
 * Mounted on demand into .lms-app (no index.html / main.js dialog slot), so
 * it costs nothing until opened. It registers with the store's dialog stack,
 * so Back / Esc close it like any Material dialog. While open it is the only
 * instance that draws (np-bar instance is paused through setSolo).
 * ------------------------------------------------------------------------ */
const LYRION_VIS_EXTRA_ID = 'extras:lyrion-visualizer';
// Our own URL (incl. ?r= revision) so visualizer-3d.js can be loaded lazily next to it.
const LYRION_VIS_SRC = (document.currentScript && document.currentScript.src) || '';
const LYRION_VIS_FULL_3D_KEY = 'visualizerFull3d'; // full view only: 'terrain'|'tunnel'|'sphere'|'cloud'|'rings'|false; np-bar pref stays 2D
const LYRION_VIS_3D_SCENES = ['terrain', 'tunnel', 'sphere', 'cloud', 'rings'];
var lyrionVis3dLoading = undefined;
function lyrionVisualizerLoad3D() {
    if (typeof LyrionVisualizer3D!=='undefined') {
        return Promise.resolve(true);
    }
    if (!lyrionVis3dLoading) {
        lyrionVis3dLoading = new Promise(function(resolve) {
            let src = LYRION_VIS_SRC && /visualizer\.js/.test(LYRION_VIS_SRC)
                ? LYRION_VIS_SRC.replace(/visualizer\.js/, 'visualizer-3d.js')
                : 'html/js/visualizer-3d.js';
            src += (src.indexOf('?')>=0 ? '&' : '?') + 'v3d=1';
            let el = document.createElement('script');
            el.src = src;
            el.onload = function() { resolve(typeof LyrionVisualizer3D!=='undefined'); };
            el.onerror = function() { lyrionVis3dLoading = undefined; resolve(false); };
            document.body.appendChild(el);
        });
    }
    return lyrionVis3dLoading;
}
function lyrionVisLsGet(key) {
    try { return typeof getLocalStorageVal==='function' ? getLocalStorageVal(key, undefined) : window.localStorage.getItem(key); } catch (e) { return undefined; }
}
function lyrionVisLsSet(key, val) {
    try { if (typeof setLocalStorageVal==='function') { setLocalStorageVal(key, val); } else { window.localStorage.setItem(key, val); } } catch (e) { }
}
var lyrionVisNp = { title: undefined, artist: undefined, playing: true };
if (typeof Vue!=='undefined' && typeof bus!=='undefined') {
    bus.$on('playerStatus', function(ps) {
        if (!ps) { return; }
        lyrionVisNp.playing = !!ps.isplaying;
        if (ps.current) {
            lyrionVisNp.title = ps.current.title;
            lyrionVisNp.artist = ps.current.artist || ps.current.trackartist || ps.current.albumartist;
        }
        if (lyrionVisualizerViewInst) { lyrionVisualizerViewInst.syncStatus(); }
    });
}
var lyrionVisualizerViewInst = undefined;

/** Home > Extras entry (added client-side next to the server's extras). */
function lyrionVisualizerExtraItem() {
    return { type: 'extra', id: LYRION_VIS_EXTRA_ID, title: i18n('Visualizer'), icon: 'graphic_eq', svg: undefined, isLocalVisualizer: true };
}

function lyrionVisualizerOpen() {
    if (lyrionVisualizerViewInst || typeof Vue==='undefined') {
        return;
    }
    let host = document.querySelector('.lms-app') || document.body;
    let el = document.createElement('div');
    host.appendChild(el);
    lyrionVisualizerViewInst = new (Vue.component('lms-visualizer-view'))({ store: (typeof store!=='undefined' ? store : undefined) });
    lyrionVisualizerViewInst.$mount(el);
}

function lyrionVisualizerClose() {
    if (lyrionVisualizerViewInst) {
        lyrionVisualizerViewInst.close();
    }
}
window.lyrionVisualizerOpen = lyrionVisualizerOpen;
window.lyrionVisualizerClose = lyrionVisualizerClose;

if (typeof Vue!=='undefined') {
Vue.component('lms-visualizer-view', {
    template: `
<div class="msk-viz-view" v-bind:class="{'msk-viz-shown':shown, 'msk-viz-ios':isIos, 'msk-viz-mac':isMac}" role="dialog" :aria-label="i18n('Visualizer')" @keydown.esc="close">
 <div class="msk-viz-bg"></div>
 <div class="msk-viz-header">
  <button class="msk-viz-btn msk-viz-back" @click.stop="close" :title="i18n('Close')"><i class="material-icons">{{backIcon}}</i></button>
  <div class="msk-viz-title">{{i18n('Visualizer')}}</div>
  <div class="msk-viz-spacer"></div>
  <div class="msk-viz-menu-host">
   <button class="msk-viz-btn msk-viz-style" @click.stop="menuOpen=!menuOpen" :aria-expanded="menuOpen ? 'true' : 'false'" aria-haspopup="listbox">
    <span class="msk-viz-style-label">{{styleName(style)}}</span><i class="material-icons">{{menuOpen ? 'arrow_drop_up' : 'arrow_drop_down'}}</i>
   </button>
   <div v-if="menuOpen" class="msk-viz-menu" role="listbox">
    <template v-for="s in styles">
     <div v-if="s=='3d:terrain'" :key="'hdr3d'" class="msk-viz-menu-group" role="presentation">{{i18n('3D')}}</div>
     <div :key="s" class="msk-viz-menu-item" v-bind:class="{'msk-viz-menu-sel':s==style}" role="option" :aria-selected="s==style ? 'true' : 'false'" @click.stop="pick(s)">{{styleName(s)}}</div>
    </template>
   </div>
  </div>
  <button class="msk-viz-btn msk-viz-settings" @click.stop="openSettings" :title="i18n('Settings')"><i class="material-icons">settings</i></button>
 </div>
 <div class="msk-viz-stage" @click="menuOpen=false">
  <canvas ref="canvas" v-show="!is3d" class="msk-viz-canvas" v-bind:class="{'msk-viz-canvas-on':active && !is3d}" aria-hidden="true"></canvas>
  <canvas ref="canvas3d" v-if="is3d" key="c3d" class="msk-viz-canvas msk-viz-canvas-3d" v-bind:class="{'msk-viz-canvas-on':active}" aria-hidden="true"></canvas>
  <div v-if="!active" class="msk-viz-wait">{{i18n('Waiting for audio data — LyrPlay or browser playback')}}</div>
 </div>
 <div class="msk-viz-track" v-if="title">
  <div class="msk-viz-track-title">{{title}}</div>
  <div class="msk-viz-track-artist" v-if="artist">{{artist}}</div>
 </div>
</div>`,
    data() {
        return { shown: false, active: false, menuOpen: false, style: 'bars', title: undefined, artist: undefined,
                 styles: LyrionVisualizer.STYLES.concat(LYRION_VIS_3D_SCENES.map(function(n) { return '3d:'+n; })), isIos: typeof IS_IOS!=='undefined' && IS_IOS,
                 isMac: typeof IS_APPLE!=='undefined' && IS_APPLE && !(typeof IS_IOS!=='undefined' && IS_IOS) };
    },
    computed: {
        is3d() {
            return 0==this.style.indexOf('3d:');
        },
        backIcon() {
            return typeof BACK_ICON!=='undefined' ? BACK_ICON : 'arrow_back';
        }
    },
    mounted() {
        let pref = this.$store ? this.$store.state.npVisualizer : undefined;
        this.style = LyrionVisualizer.STYLES.includes(pref) ? pref : 'bars';
        let saved3d = String(lyrionVisLsGet(LYRION_VIS_FULL_3D_KEY));
        if ('true'==saved3d) { saved3d = 'terrain'; } // earlier build stored a boolean
        if (LYRION_VIS_3D_SCENES.includes(saved3d)) {
            this.style = '3d:'+saved3d;
        }
        this.syncStatus();
        this.applyMode();
        this.onCoverAccent = function(hex) {
            if (this.viz) { this.viz.setAccent(hex || this.themeAccent()); }
            if (this.viz3d) { this.viz3d.setAccent(hex || this.themeAccent()); }
        }.bind(this);
        bus.$on('coverAccent', this.onCoverAccent);
        this.onCloseDialog = function(name) { if ('visualizer'==name) { this.close(); } }.bind(this);
        bus.$on('closeDialog', this.onCloseDialog);
        this.onStoreStyle = this.$store ? this.$store.watch(function(st) { return st.npVisualizer; }, function(s) {
            if (LyrionVisualizer.STYLES.includes(s) && s!=this.style && !this.picking) {
                lyrionVisLsSet(LYRION_VIS_FULL_3D_KEY, false);
                this.style = s;
                this.applyMode();
            }
        }.bind(this)) : undefined;
        this.onKey = function(ev) { if ('Escape'==ev.key && this.menuOpen) { this.menuOpen = false; ev.stopPropagation(); } }.bind(this);
        document.addEventListener('keydown', this.onKey, true);
        if (this.$store) { this.$store.commit('dialogOpen', {name:'visualizer', shown:true}); }
        requestAnimationFrame(function() { this.shown = true; }.bind(this));
    },
    beforeDestroy() {
        bus.$off('coverAccent', this.onCoverAccent);
        bus.$off('closeDialog', this.onCloseDialog);
        document.removeEventListener('keydown', this.onKey, true);
        if (this.onStoreStyle) { this.onStoreStyle(); }
        this.destroyed3d = true;
        this.release2d();
        this.release3d();
        LyrionVisualizer.setSolo(undefined); // np-bar resumes
    },
    methods: {
        themeAccent() {
            let c = getComputedStyle(document.documentElement).getPropertyValue('--accent-color');
            return (c && c.trim()) || '#1db954';
        },
        syncStatus() {
            this.title = lyrionVisNp.title;
            this.artist = lyrionVisNp.artist;
            if (this.viz) { this.viz.setPlaying(lyrionVisNp.playing); }
            if (this.viz3d) { this.viz3d.setPlaying(lyrionVisNp.playing); }
        },
        accentNow() {
            return (typeof currentCover!=='undefined' && currentCover && currentCover.coverAccent) || this.themeAccent();
        },
        release2d() {
            if (this.viz) { this.viz.destroy(); this.viz = undefined; } // also clears solo
        },
        release3d() {
            if (this.viz3d) { this.viz3d.destroy(); this.viz3d = undefined; } // deletes GL objects + loseContext()
        },
        // Exactly one renderer exists at a time; it is the solo instance (np-bar paused).
        applyMode() {
            let token = this.modeToken = (this.modeToken || 0)+1;
            this.active = false;
            // hold the np-bar paused while renderers are swapped
            if (!this.soloToken) { this.soloToken = {}; }
            LyrionVisualizer.setSolo(this.soloToken);
            if (this.is3d) {
                let scene = this.style.substring(3);
                this.release2d();
                if (this.viz3d) {
                    // same renderer and GL context, only the scene changes
                    if (this.viz3d.setScene(scene)) { LyrionVisualizer.setSolo(this.viz3d); this.active = this.viz3d.active; this.viz3d._onData(); }
                    else { this.release3d(); this.fallback2d(); }
                    return;
                }
                lyrionVisualizerLoad3D().then(function(ok) {
                    if (token!=this.modeToken || this.destroyed3d) { return; }
                    if (!ok) { this.fallback2d(); return; }
                    this.$nextTick(function() {
                        if (token!=this.modeToken || this.destroyed3d || !this.$refs.canvas3d) { return; }
                        let failed = false;
                        this.release3d();
                        this.viz3d = new LyrionVisualizer3D(this.$refs.canvas3d, {
                            scene: scene, accent: this.accentNow(),
                            onActiveChange: function(a) { this.active = a; }.bind(this),
                            onFail: function() { failed = true; }
                        });
                        if (failed || this.viz3d.failed) { this.viz3d = undefined; this.fallback2d(); return; }
                        this.viz3d.setPlaying(lyrionVisNp.playing);
                        LyrionVisualizer.setSolo(this.viz3d);
                    }.bind(this));
                }.bind(this));
            } else {
                this.release3d();
                if (!this.viz) {
                    this.viz = new LyrionVisualizer(this.$refs.canvas, {
                        mode: 'full', style: this.style, accent: this.accentNow(),
                        onActiveChange: function(a) { this.active = a; }.bind(this)
                    });
                    this.viz.setPlaying(lyrionVisNp.playing);
                    LyrionVisualizer.setSolo(this.viz);
                } else {
                    this.viz.setStyle(this.style);
                }
            }
        },
        fallback2d() {
            lyrionVisLsSet(LYRION_VIS_FULL_3D_KEY, false);
            this.style = 'bars';
            this.applyMode();
            bus.$emit('showMessage', i18n('3D is not available on this device, showing Bars.'), 3000);
        },
        styleName(s) {
            switch (s) {
            case 'bars': return i18n('Bars');
            case 'waveform': return i18n('Waveform');
            case 'radial': return i18n('Radial');
            case 'particles': return i18n('Particles');
            case '3d:terrain': return i18n('Terrain');
            case '3d:tunnel': return i18n('Tunnel');
            case '3d:sphere': return i18n('Sphere');
            case '3d:cloud': return i18n('3D particles');
            case '3d:rings': return i18n('Rings');
            }
            return s;
        },
        pick(s) {
            this.menuOpen = false;
            if (s==this.style) { return; }
            this.style = s;
            let is3d = 0==s.indexOf('3d:');
            lyrionVisLsSet(LYRION_VIS_FULL_3D_KEY, is3d ? s.substring(3) : false);
            if (!is3d && this.$store) {
                // 2D styles: one preference for both views (Settings > Interface shows it).
                // 3D is full-view only and never written to the shared np-bar pref.
                this.picking = true;
                this.$store.commit('setUiSettings', {npVisualizer:s});
                this.picking = false;
            }
            this.applyMode();
        },
        openSettings() {
            this.menuOpen = false;
            bus.$emit('dlg.open', 'uisettings');
            // Scroll to and flash the visualizer setting once the (deferred) dialog has rendered.
            let tries = 0;
            let find = function() {
                let tile = document.getElementById('uisettings-npviz');
                if (tile) {
                    tile.scrollIntoView({block:'center'});
                    tile.classList.add('msk-viz-setting-flash');
                    setTimeout(function() { tile.classList.remove('msk-viz-setting-flash'); }, 1800);
                } else if (++tries<40) {
                    setTimeout(find, 100);
                }
            };
            setTimeout(find, 150);
        },
        close() {
            if (this.closing) { return; }
            this.closing = true;
            this.shown = false;
            if (this.$store) { this.$store.commit('dialogOpen', {name:'visualizer', shown:false}); }
            let self = this;
            setTimeout(function() {
                self.$destroy();
                if (self.$el && self.$el.parentNode) { self.$el.parentNode.removeChild(self.$el); }
                if (lyrionVisualizerViewInst===self) { lyrionVisualizerViewInst = undefined; }
            }, 220);
        }
    }
});
}
