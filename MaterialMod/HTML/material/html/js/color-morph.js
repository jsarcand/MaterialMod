/**
 * LMS-Material
 *
 * Copyright (c) 2018-2026 Craig Drummond <craig.p.drummond@gmail.com>
 * MIT license.
 */
'use strict';

function morphRgb2Hex(rgb) {
    let hex = "#";
    for (let i = 0; i < 3; ++i) {
        let hv = Math.round(rgb[i]).toString(16);
        hex += (hv.length == 1 ? "0" : "") + hv;
    }
    return hex;
}

var colorMorph = {
    rafId: undefined,
    reducedMotion: false,
    lerpFactor: 0.14,
    snapThreshold: 0.4,
    toolbarEmitCounter: 0,
    morphingTheme: false,
    onComplete: undefined,
    target: undefined,
    /* Glass page mesh. null follows now-playing (--np-bar-palette-*). An array pins the page to browse artwork. */
    pageMeshOn: false,
    pageMeshWritten: false,
    pageMeshTarget: null,
    /* Glass top chrome: near-black text once the veiled mesh is too light. */
    glassFgDark: false,
    current: {
        palette1: [38, 48, 54],
        palette2: [24, 32, 36],
        palette3: [52, 64, 72],
        palette4: [44, 38, 62],
        palette5: [28, 48, 46],
        primary: [25, 118, 210],
        accent: [25, 118, 210],
        highlight: [25, 118, 210],
        tint: [25, 118, 210]
    },

    init() {
        this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    },

    cloneRgb(rgb) {
        return [rgb[0], rgb[1], rgb[2]];
    },

    setTargets(targets, onComplete) {
        this.target = targets;
        this.onComplete = onComplete;
        this.morphingTheme = undefined != targets.primary;
        this.toolbarEmitCounter = 0;

        if (this.reducedMotion) {
            for (let key in targets) {
                this.current[key] = this.cloneRgb(targets[key]);
            }
            this.apply();
            this.finishPalette();
            return;
        }

        if (undefined == this.rafId) {
            this.rafId = requestAnimationFrame(this.tick.bind(this));
        }
    },

    /* colors: 5 rgb arrays from extractPalette, or null to ease back to the now-playing palette. */
    setPageMesh(colors) {
        if (colors && colors.length && colors[0]) {
            this.pageMeshTarget = [
                colors[0],
                colors[1] || colors[0],
                colors[2] || colors[1] || colors[0],
                colors[3] || colors[0],
                colors[4] || colors[2] || colors[0]
            ];
            if (!this.pageMeshOn) {
                this.current.mesh1 = this.cloneRgb(this.current.palette1);
                this.current.mesh2 = this.cloneRgb(this.current.palette2);
                this.current.mesh3 = this.cloneRgb(this.current.palette3);
                this.current.mesh4 = this.cloneRgb(this.current.palette4 || this.current.palette1);
                this.current.mesh5 = this.cloneRgb(this.current.palette5 || this.current.palette2);
                this.pageMeshOn = true;
            }
        } else {
            this.pageMeshTarget = null;
            if (!this.pageMeshOn) {
                return;
            }
        }
        if (this.reducedMotion) {
            this.stepPageMesh(true);
            this.apply();
            return;
        }
        if (undefined == this.rafId) {
            this.rafId = requestAnimationFrame(this.tick.bind(this));
        }
    },

    lerpRgb(from, to) {
        let out = [];
        let done = true;
        for (let i = 0; i < 3; ++i) {
            let diff = to[i] - from[i];
            if (Math.abs(diff) >= this.snapThreshold) {
                done = false;
                out.push(from[i] + (diff * this.lerpFactor));
            } else {
                out.push(to[i]);
            }
        }
        return { rgb: out, done: done };
    },

    tick() {
        let paletteBusy = undefined != this.target;
        let paletteDone = true;
        if (paletteBusy) {
            for (let key in this.target) {
                let result = this.lerpRgb(this.current[key], this.target[key]);
                this.current[key] = result.rgb;
                if (!result.done) {
                    paletteDone = false;
                }
            }
        }
        let meshDone = this.stepPageMesh(false);
        this.apply();
        if (paletteBusy && paletteDone) {
            this.finishPalette();
        }
        if (undefined == this.target && meshDone) {
            this.rafId = undefined;
            this.morphingTheme = false;
            return;
        }
        this.rafId = requestAnimationFrame(this.tick.bind(this));
    },

    finishPalette() {
        this.target = undefined;
        this.morphingTheme = false;
        if (undefined != this.onComplete) {
            let cb = this.onComplete;
            this.onComplete = undefined;
            cb();
        }
    },

    stepPageMesh(snap) {
        if (!this.pageMeshOn && !this.pageMeshTarget) {
            return true;
        }
        let keys = ['mesh1', 'mesh2', 'mesh3', 'mesh4', 'mesh5'];
        let pals = ['palette1', 'palette2', 'palette3', 'palette4', 'palette5'];
        let done = true;
        for (let i = 0; i < 5; ++i) {
            if (!this.current[keys[i]]) {
                this.current[keys[i]] = this.cloneRgb(this.current[pals[i]]);
            }
            let to = (this.pageMeshTarget && this.pageMeshTarget[i]) ? this.pageMeshTarget[i] : this.current[pals[i]];
            if (snap) {
                this.current[keys[i]] = this.cloneRgb(to);
            } else {
                let result = this.lerpRgb(this.current[keys[i]], to);
                this.current[keys[i]] = result.rgb;
                if (!result.done) {
                    done = false;
                }
            }
        }
        if (done && !this.pageMeshTarget) {
            this.pageMeshOn = false;
        } else if (this.pageMeshTarget) {
            this.pageMeshOn = true;
        }
        return done;
    },

    apply() {
        let c = this.current;
        document.documentElement.style.setProperty('--np-bar-palette-1', morphRgb2Hex(c.palette1));
        document.documentElement.style.setProperty('--np-bar-palette-2', morphRgb2Hex(c.palette2));
        document.documentElement.style.setProperty('--np-bar-palette-3', morphRgb2Hex(c.palette3));
        document.documentElement.style.setProperty('--np-bar-palette-4', morphRgb2Hex(c.palette4 || c.palette1));
        document.documentElement.style.setProperty('--np-bar-palette-5', morphRgb2Hex(c.palette5 || c.palette2));

        /* Page mesh only. Now-playing chrome keeps --np-bar-palette-*. */
        if (this.pageMeshOn) {
            document.documentElement.style.setProperty('--glass-mesh-1', morphRgb2Hex(c.mesh1));
            document.documentElement.style.setProperty('--glass-mesh-2', morphRgb2Hex(c.mesh2));
            document.documentElement.style.setProperty('--glass-mesh-3', morphRgb2Hex(c.mesh3));
            document.documentElement.style.setProperty('--glass-mesh-4', morphRgb2Hex(c.mesh4 || c.mesh1));
            document.documentElement.style.setProperty('--glass-mesh-5', morphRgb2Hex(c.mesh5 || c.mesh2));
            this.pageMeshWritten = true;
        } else if (this.pageMeshWritten) {
            document.documentElement.style.removeProperty('--glass-mesh-1');
            document.documentElement.style.removeProperty('--glass-mesh-2');
            document.documentElement.style.removeProperty('--glass-mesh-3');
            document.documentElement.style.removeProperty('--glass-mesh-4');
            document.documentElement.style.removeProperty('--glass-mesh-5');
            this.pageMeshWritten = false;
        }

        if (this.morphingTheme || undefined != this.target && undefined != this.target.primary) {
            document.documentElement.style.setProperty('--primary-color', morphRgb2Hex(c.primary));
            document.documentElement.style.setProperty('--accent-color', morphRgb2Hex(c.accent));
            document.documentElement.style.setProperty('--highlight-rgb', Math.round(c.highlight[0]) + "," + Math.round(c.highlight[1]) + "," + Math.round(c.highlight[2]));
            document.documentElement.style.setProperty('--tint-color', morphRgb2Hex(c.tint));

            if (this.morphingTheme) {
                ++this.toolbarEmitCounter;
                if (0 == (this.toolbarEmitCounter % 4) && undefined != store) {
                    emitToolbarColorsFromState(store.state);
                }
            }
        }
        this.syncGlassForeground();
    },

    /* --glass-bg-veil is the black sheet over the mesh. Cached; cleared when leaving glass. */
    glassVeilAlpha() {
        if (this._veilAlpha != null) {
            return this._veilAlpha;
        }
        let alpha = 0.5;
        try {
            let raw = getComputedStyle(document.documentElement).getPropertyValue('--glass-bg-veil') || '';
            let m = /rgba?\([^)]*,\s*([0-9.]+)\s*\)/i.exec(raw);
            if (m) {
                let a = parseFloat(m[1]);
                if (isFinite(a) && a >= 0 && a <= 1) {
                    alpha = a;
                    this._veilAlpha = alpha;
                }
            }
        } catch (e) {}
        return alpha;
    },

    /* Top band is the two upper blobs (mesh 1 left, mesh 2 right) plus a little of the centre,
       then the uniform black veil. Left-weighted because the title sits there. */
    glassTopRgb(cols, veil) {
        let c1 = cols[0] || [7, 8, 12];
        let c2 = cols[1] || c1;
        let c5 = cols[4] || c1;
        let mesh = [
            c1[0] * 0.62 + c2[0] * 0.28 + c5[0] * 0.10,
            c1[1] * 0.62 + c2[1] * 0.28 + c5[1] * 0.10,
            c1[2] * 0.62 + c2[2] * 0.28 + c5[2] * 0.10
        ];
        let keep = 1 - veil;
        return [mesh[0] * keep, mesh[1] * keep, mesh[2] * keep];
    },

    syncGlassForeground() {
        let root = document.documentElement;
        let glass = false;
        try {
            glass = root.classList.contains('theme-glass');
        } catch (e) {
            return;
        }
        if (!glass) {
            this._veilAlpha = undefined;
            if (this.glassFgDark) {
                this.glassFgDark = false;
                this._glassFgHex = '';
                root.classList.remove('glass-fg-dark');
                root.style.removeProperty('--glass-top-fg');
                root.style.removeProperty('--glass-top-fg-dim');
                root.style.removeProperty('--glass-top-icon');
            }
            return;
        }
        if (typeof contrastRatio !== 'function') {
            return;
        }
        let c = this.current;
        let cols = this.pageMeshOn
            ? [c.mesh1, c.mesh2, c.mesh3, c.mesh4 || c.mesh1, c.mesh5 || c.mesh2]
            : [c.palette1, c.palette2, c.palette3, c.palette4 || c.palette1, c.palette5 || c.palette2];
        let bg = this.glassTopRgb(cols, this.glassVeilAlpha());
        let light = [245, 245, 247];
        let dark = [17, 17, 19];
        let lightRatio = contrastRatio(light, bg);
        let darkRatio = contrastRatio(dark, bg);
        /* Enter dark text when light text drops below 4.5:1 and near-black reads better.
           Leave only once light text clears 5.1, so the lerp does not flicker. */
        let want = this.glassFgDark;
        if (this.glassFgDark) {
            want = !(lightRatio >= 5.1 && lightRatio + 0.15 >= darkRatio);
        } else {
            want = lightRatio < 4.5 && darkRatio + 0.05 >= lightRatio;
        }
        let hex = morphRgb2Hex(dark);
        if (want === this.glassFgDark && (!want || hex === this._glassFgHex)) {
            return;
        }
        this.glassFgDark = want;
        root.classList.toggle('glass-fg-dark', want);
        if (want) {
            this._glassFgHex = hex;
            let r = Math.round(dark[0]);
            let g = Math.round(dark[1]);
            let b = Math.round(dark[2]);
            root.style.setProperty('--glass-top-fg', hex);
            root.style.setProperty('--glass-top-icon', hex);
            root.style.setProperty('--glass-top-fg-dim', 'rgba(' + r + ',' + g + ',' + b + ',0.72)');
        } else {
            this._glassFgHex = '';
            root.style.removeProperty('--glass-top-fg');
            root.style.removeProperty('--glass-top-fg-dim');
            root.style.removeProperty('--glass-top-icon');
        }
    }
};

colorMorph.init();