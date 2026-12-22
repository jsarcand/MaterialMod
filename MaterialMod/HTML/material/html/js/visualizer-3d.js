/**
 * LMS-Material: 3D scenes for the full-screen Visualizer page only.
 * Raw WebGL 1, no library. Loaded lazily by visualizer.js the first time a 3D
 * style is picked; never used by the np-bar.
 *
 * One renderer, one GL context; scenes are swapped inside it (setScene), and
 * the previous scene's program/buffers are deleted on each switch.
 *   terrain - 64 x 32 height-field scrolling with time (frequency x history)
 *   tunnel  - glowing rings flying toward the camera, radius/brightness from bass/mids
 *   sphere  - icosphere (2562 vertices) displaced by the spectrum in the vertex shader
 *   cloud   - 3000 GL points animated entirely in the vertex shader, additive
 *   rings   - concentric rings, one per frequency band, slow tilted camera
 * Per frame the CPU only smooths 64 levels and sets uniforms (plus the
 * terrain's 2048-float height buffer). No textures, no post-processing.
 *
 * API: new LyrionVisualizer3D(canvas, {scene, accent, onActiveChange, onFail})
 *      .setScene(name) -> bool   .setAccent(c)  .setPlaying(b)  .setVisible(b)  .destroy()
 * Data comes from the shared feed through LyrionVisualizer.sampleBins.
 *
 * MIT license.
 */
'use strict';

var LyrionVisualizer3D = (function() {
    const COLS = 64, ROWS = 32, ROW_MS = 50, FADE_MS = 450, NSPEC = 32;
    const SCENES = ['terrain', 'tunnel', 'sphere', 'cloud', 'rings'];

    function reducedMotion() {
        try { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
    }
    function isIOS() {
        let ua = navigator.userAgent || '';
        return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints>1);
    }
    function now() { return performance.now(); }

    /* ---------------- tiny mat4 helpers (column-major, write into out) ---------------- */
    function perspective(out, fovy, aspect, near, far) {
        let f = 1/Math.tan(fovy/2), nf = 1/(near-far);
        out.fill(0);
        out[0] = f/aspect; out[5] = f; out[10] = (far+near)*nf; out[11] = -1; out[14] = 2*far*near*nf;
    }
    function lookAt(out, ex, ey, ez, cx, cy, cz) {
        let zx = ex-cx, zy = ey-cy, zz = ez-cz, l = 1/Math.hypot(zx, zy, zz);
        zx *= l; zy *= l; zz *= l;
        let xx = zz, xy = 0, xz = -zx; l = Math.hypot(xx, xy, xz);
        if (l<1e-5) { xx = 1; xz = 0; } else { xx /= l; xz /= l; }
        let yx = zy*xz - zz*xy, yy = zz*xx - zx*xz, yz = zx*xy - zy*xx;
        out[0]=xx; out[1]=yx; out[2]=zx; out[3]=0;
        out[4]=xy; out[5]=yy; out[6]=zy; out[7]=0;
        out[8]=xz; out[9]=yz; out[10]=zz; out[11]=0;
        out[12]=-(xx*ex+xy*ey+xz*ez); out[13]=-(yx*ex+yy*ey+yz*ez); out[14]=-(zx*ex+zy*ey+zz*ez); out[15]=1;
    }
    function mul(out, a, b) {
        for (let c=0; c<4; ++c) {
            for (let r=0; r<4; ++r) {
                out[c*4+r] = a[r]*b[c*4] + a[4+r]*b[c*4+1] + a[8+r]*b[c*4+2] + a[12+r]*b[c*4+3];
            }
        }
    }
    function rotYX(out, ay, ax) { // model rotation: Y then X
        let cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
        out[0]=cy;     out[1]=sy*sx;  out[2]=-sy*cx; out[3]=0;
        out[4]=0;      out[5]=cx;     out[6]=sx;     out[7]=0;
        out[8]=sy;     out[9]=-cy*sx; out[10]=cy*cx; out[11]=0;
        out[12]=0;     out[13]=0;     out[14]=0;     out[15]=1;
    }

    /* ---------------- colours: accent + derived second colour ---------------- */
    function rgb2hsl(r, g, b) {
        let mx = Math.max(r, g, b), mn = Math.min(r, g, b), h = 0, s = 0, l = (mx+mn)/2;
        if (mx!=mn) {
            let d = mx-mn;
            s = l>0.5 ? d/(2-mx-mn) : d/(mx+mn);
            h = mx==r ? (g-b)/d + (g<b ? 6 : 0) : mx==g ? (b-r)/d + 2 : (r-g)/d + 4;
            h /= 6;
        }
        return [h, s, l];
    }
    function hsl2rgb(h, s, l) {
        function f(p, q, t) { if (t<0) t+=1; if (t>1) t-=1; return t<1/6 ? p+(q-p)*6*t : t<1/2 ? q : t<2/3 ? p+(q-p)*(2/3-t)*6 : p; }
        if (0==s) { return [l, l, l]; }
        let q = l<0.5 ? l*(1+s) : l+s-l*s, p = 2*l-q;
        return [f(p, q, h+1/3), f(p, q, h), f(p, q, h-1/3)];
    }

    /* ---------------- shared GLSL ---------------- */
    const SPEC_GLSL = `
uniform float uSpec[${NSPEC}];
float spec(float x) {
  float f = clamp(x, 0.0, 1.0) * ${NSPEC-1}.0;
  int i = int(floor(f));
  int j = int(min(floor(f) + 1.0, ${NSPEC-1}.0));
  return mix(uSpec[i], uSpec[j], fract(f));
}`;
    const FS_SIMPLE = `
precision mediump float;
varying vec3 vCol;
varying float vA;
void main() { gl_FragColor = vec4(vCol * vA, vA); }`;

    /* ---------------- scenes ---------------- */
    // Each scene: build(r) -> {prog, loc, bufs:[...], ...}; draw(r, s). r = renderer.
    const SCENE_DEFS = {
        terrain: {
            vs: `
attribute vec2 aGrid;
attribute float aH;
uniform mat4 uMVP;
uniform float uScroll;
uniform vec3 uC1;
uniform vec3 uC2;
uniform float uAlpha;
uniform float uLine;
varying vec3 vCol;
varying float vA;
void main() {
  float x = (aGrid.x / ${COLS-1}.0 - 0.5) * 2.2;
  float r = aGrid.y + uScroll;
  float z = -(r / ${ROWS-1}.0) * 2.6 + 1.3;
  gl_Position = uMVP * vec4(x, aH * 0.75, z, 1.0);
  vec3 base = mix(uC1 * 0.18, uC1, smoothstep(0.0, 0.55, aH));
  base = mix(base, uC2, smoothstep(0.55, 1.0, aH));
  vCol = mix(base * 0.75, uC2, uLine * (0.35 + 0.65 * aH));
  float fog = 1.0 - smoothstep(0.15, 1.0, r / ${ROWS-1}.0);
  vA = (uLine > 0.5 ? 0.9 : 0.55 + 0.45 * aH) * fog * uAlpha;
}`,
            attribs: ['aGrid', 'aH'],
            uniforms: ['uMVP', 'uScroll', 'uC1', 'uC2', 'uAlpha', 'uLine'],
            depth: true, blend: 'alpha', fov: [1.15, 0.8],
            build(r, gl, s) {
                let grid = new Float32Array(COLS*ROWS*2);
                for (let y=0, k=0; y<ROWS; ++y) { for (let x=0; x<COLS; ++x) { grid[k++] = x; grid[k++] = y; } }
                s.grid = r._buf(gl.ARRAY_BUFFER, grid, gl.STATIC_DRAW);
                r.heights.fill(0);
                s.h = r._buf(gl.ARRAY_BUFFER, r.heights, gl.DYNAMIC_DRAW);
                let tri = new Uint16Array((COLS-1)*(ROWS-1)*6), t = 0;
                for (let y=0; y<ROWS-1; ++y) {
                    for (let x=0; x<COLS-1; ++x) {
                        let i = y*COLS+x;
                        tri[t++]=i; tri[t++]=i+COLS; tri[t++]=i+1; tri[t++]=i+1; tri[t++]=i+COLS; tri[t++]=i+COLS+1;
                    }
                }
                let lines = new Uint16Array(ROWS*(COLS-1)*2 + (COLS/4)*(ROWS-1)*2), l = 0;
                for (let y=0; y<ROWS; ++y) { for (let x=0; x<COLS-1; ++x) { lines[l++]=y*COLS+x; lines[l++]=y*COLS+x+1; } }
                for (let x=0; x<COLS; x+=4) { for (let y=0; y<ROWS-1; ++y) { lines[l++]=y*COLS+x; lines[l++]=(y+1)*COLS+x; } }
                s.tri = r._buf(gl.ELEMENT_ARRAY_BUFFER, tri, gl.STATIC_DRAW); s.triN = t;
                s.lines = r._buf(gl.ELEMENT_ARRAY_BUFFER, lines, gl.STATIC_DRAW); s.linesN = l;
            },
            update(r, dt) {
                r.rowAcc += dt;
                while (r.rowAcc>=ROW_MS) { r.rowAcc -= ROW_MS; r.heights.copyWithin(COLS, 0, COLS*(ROWS-1)); }
                r.heights.set(r.level, 0);
            },
            camera(r, t) {
                let a0 = r.portrait ? 0.12 : 0.35, sw = r.portrait ? 0.28 : 0.55;
                let ang = a0 + Math.sin(t*0.11)*sw*r.motion, d = r.portrait ? 5.6 : 3.0;
                lookAt(r.view, Math.sin(ang)*d, r.portrait ? 2.2 : 1.25, Math.cos(ang)*d, 0, 0.12, -0.15);
            },
            draw(r, gl, s) {
                r._attr(s.grid, s.loc.aGrid, 2);
                gl.bindBuffer(gl.ARRAY_BUFFER, s.h);
                gl.bufferSubData(gl.ARRAY_BUFFER, 0, r.heights);
                r._attr(s.h, s.loc.aH, 1);
                gl.uniform1f(s.loc.uScroll, r.rowAcc/ROW_MS);
                gl.uniform1f(s.loc.uLine, 0);
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, s.tri);
                gl.drawElements(gl.TRIANGLES, s.triN, gl.UNSIGNED_SHORT, 0);
                gl.uniform1f(s.loc.uLine, 1);
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, s.lines);
                gl.drawElements(gl.LINES, s.linesN, gl.UNSIGNED_SHORT, 0);
            }
        },

        tunnel: {
            // 28 rings x 64 segments, each ring a thin band (2 vertices per segment)
            R: 28, S: 64, SP: 0.42,
            vs: `
attribute vec3 aV;            // segment, ring, side
uniform mat4 uMVP;
uniform float uPhase;
uniform float uTime;
uniform float uBass;
uniform float uMid;
uniform vec3 uC1;
uniform vec3 uC2;
uniform float uAlpha;
${SPEC_GLSL}
varying vec3 vCol;
varying float vA;
void main() {
  float len = 28.0 * 0.42;
  float zr = mod(aV.y * 0.42 + uPhase, len);
  float z = -len + zr;                       // far -> near
  float u = aV.x / 64.0;
  float ang = u * 6.2831853 + aV.y * 0.21 + uTime * 0.15;
  float band = abs(u * 2.0 - 1.0);            // mirrored: bass at the sides
  float s = spec(band);
  float rad = 1.0 * (1.0 + uBass * 0.38) * (1.0 + s * 0.32);
  rad += aV.z * (0.016 + uMid * 0.035 + s * 0.03);
  gl_Position = uMVP * vec4(cos(ang) * rad, sin(ang) * rad, z, 1.0);
  float depth = zr / len;                     // 0 far .. 1 near
  float fog = smoothstep(0.0, 0.55, depth) * (1.0 - smoothstep(0.62, 0.97, depth));
  vCol = mix(uC1, uC2, 0.5 + 0.5 * sin(aV.y * 0.9 + u * 6.2831853));
  vA = (0.22 + uMid * 0.7 + s * 0.55) * fog * uAlpha;
}`,
            fs: FS_SIMPLE,
            attribs: ['aV'],
            uniforms: ['uMVP', 'uPhase', 'uTime', 'uBass', 'uMid', 'uC1', 'uC2', 'uAlpha', 'uSpec'],
            depth: false, blend: 'add', fov: [1.35, 1.1],
            build(r, gl, s) {
                let R = this.R, S = this.S, v = new Float32Array(R*(S+1)*2*3), k = 0;
                for (let ring=0; ring<R; ++ring) {
                    for (let seg=0; seg<=S; ++seg) {
                        v[k++]=seg; v[k++]=ring; v[k++]=-1;
                        v[k++]=seg; v[k++]=ring; v[k++]=1;
                    }
                }
                let idx = new Uint16Array(R*S*6), t = 0;
                for (let ring=0; ring<R; ++ring) {
                    let b = ring*(S+1)*2;
                    for (let seg=0; seg<S; ++seg) {
                        let i = b+seg*2;
                        idx[t++]=i; idx[t++]=i+1; idx[t++]=i+2; idx[t++]=i+2; idx[t++]=i+1; idx[t++]=i+3;
                    }
                }
                s.v = r._buf(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
                s.idx = r._buf(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); s.n = t;
            },
            update(r, dt) {
                r.phase += dt/1000 * (0.55 + r.bass*1.8) * (r.reduced ? 0.3 : 1);
            },
            camera(r, t) {
                let sw = 0.12*r.motion;
                lookAt(r.view, Math.sin(t*0.27)*sw, Math.cos(t*0.21)*sw, 0.4, 0, 0, -6);
            },
            draw(r, gl, s) {
                r._attr(s.v, s.loc.aV, 3);
                gl.uniform1f(s.loc.uPhase, r.phase % (this.R*this.SP));
                gl.uniform1f(s.loc.uTime, r.time*r.motion);
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, s.idx);
                gl.drawElements(gl.TRIANGLES, s.n, gl.UNSIGNED_SHORT, 0);
            }
        },

        sphere: {
            vs: `
attribute vec3 aN;            // unit icosphere vertex
uniform mat4 uMVP;
uniform mat4 uModel;
uniform vec3 uEye;
uniform float uTime;
uniform float uBass;
uniform vec3 uC1;
uniform vec3 uC2;
uniform float uAlpha;
${SPEC_GLSL}
varying vec3 vCol;
varying float vA;
float disp(vec3 n) {
  float lat = abs(n.y);                                   // bass at the equator, treble at the poles
  float lon = fract(atan(n.z, n.x) / 6.2831853 + 0.5 + uTime * 0.03);
  float s = spec(lat) * 0.65 + spec(abs(lon * 2.0 - 1.0)) * 0.35;
  return 1.0 + s * 0.42 + uBass * 0.1;
}
void main() {
  vec3 n = normalize(aN);
  vec3 t1 = normalize(abs(n.y) < 0.99 ? cross(n, vec3(0.0, 1.0, 0.0)) : cross(n, vec3(1.0, 0.0, 0.0)));
  vec3 t2 = cross(n, t1);
  float e = 0.06;
  vec3 n1 = normalize(n + t1 * e), n2 = normalize(n + t2 * e);
  vec3 p0 = n * disp(n), p1 = n1 * disp(n1), p2 = n2 * disp(n2);
  vec3 nrm = normalize(cross(p1 - p0, p2 - p0));
  if (dot(nrm, n) < 0.0) { nrm = -nrm; }
  vec4 wp = uModel * vec4(p0, 1.0);
  vec3 wn = normalize((uModel * vec4(nrm, 0.0)).xyz);
  gl_Position = uMVP * wp;
  vec3 V = normalize(uEye - wp.xyz);
  vec3 L = normalize(vec3(0.5, 0.8, 0.6));
  float diff = max(dot(wn, L), 0.0);
  float rim = pow(1.0 - max(dot(wn, V), 0.0), 2.2);
  float s = disp(n) - 1.0;
  vCol = uC1 * (0.28 + 0.85 * diff) + uC2 * (rim * 1.25 + s * 0.8);
  float fog = 1.0 - smoothstep(2.6, 4.6, gl_Position.w) * 0.6;
  vA = uAlpha * fog;
}`,
            fs: FS_SIMPLE,
            attribs: ['aN'],
            uniforms: ['uMVP', 'uModel', 'uEye', 'uTime', 'uBass', 'uC1', 'uC2', 'uAlpha', 'uSpec'],
            depth: true, blend: 'alpha', fov: [0.9, 0.75], cull: true,
            build(r, gl, s) {
                // icosphere, 4 subdivisions: 2562 vertices, 5120 triangles
                let t = (1+Math.sqrt(5))/2, verts = [], cache = {};
                let add = function(x, y, z) { let l = Math.hypot(x, y, z); verts.push(x/l, y/l, z/l); return verts.length/3-1; };
                [[-1,t,0],[1,t,0],[-1,-t,0],[1,-t,0],[0,-1,t],[0,1,t],[0,-1,-t],[0,1,-t],[t,0,-1],[t,0,1],[-t,0,-1],[-t,0,1]].forEach(function(p) { add(p[0], p[1], p[2]); });
                let faces = [[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],
                             [3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
                let mid = function(a, b) {
                    let key = a<b ? a+'_'+b : b+'_'+a;
                    if (undefined===cache[key]) {
                        cache[key] = add((verts[a*3]+verts[b*3])/2, (verts[a*3+1]+verts[b*3+1])/2, (verts[a*3+2]+verts[b*3+2])/2);
                    }
                    return cache[key];
                };
                for (let lvl=0; lvl<4; ++lvl) {
                    let nf = [];
                    faces.forEach(function(f) {
                        let a = mid(f[0], f[1]), b = mid(f[1], f[2]), c = mid(f[2], f[0]);
                        nf.push([f[0], a, c], [f[1], b, a], [f[2], c, b], [a, b, c]);
                    });
                    faces = nf;
                }
                let idx = new Uint16Array(faces.length*3);
                faces.forEach(function(f, i) { idx[i*3]=f[0]; idx[i*3+1]=f[1]; idx[i*3+2]=f[2]; });
                s.v = r._buf(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
                s.idx = r._buf(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); s.n = idx.length;
                s.nv = verts.length/3;
                s.model = new Float32Array(16);
            },
            camera(r, t) {
                let d = r.portrait ? 5.4 : 4.0;
                r.eye[0] = 0; r.eye[1] = 0.6; r.eye[2] = d;
                lookAt(r.view, r.eye[0], r.eye[1], r.eye[2], 0, 0, 0);
            },
            draw(r, gl, s) {
                rotYX(s.model, r.time*0.18*r.motion, 0.25 + Math.sin(r.time*0.07)*0.15*r.motion);
                gl.uniformMatrix4fv(s.loc.uModel, false, s.model);
                gl.uniform3f(s.loc.uEye, r.eye[0], r.eye[1], r.eye[2]);
                gl.uniform1f(s.loc.uTime, r.time*r.motion);
                r._attr(s.v, s.loc.aN, 3);
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, s.idx);
                gl.drawElements(gl.TRIANGLES, s.n, gl.UNSIGNED_SHORT, 0);
            }
        },

        cloud: {
            N: 3000,
            vs: `
attribute vec4 aSeed;         // theta, phi, radius, band
uniform mat4 uMVP;
uniform float uTime;
uniform float uBass;
uniform float uPx;
uniform vec3 uC1;
uniform vec3 uC2;
uniform float uAlpha;
${SPEC_GLSL}
varying vec3 vCol;
varying float vA;
void main() {
  float s = spec(aSeed.w);
  float th = aSeed.x + uTime * (0.08 + 0.22 / (aSeed.z + 0.35));
  float ph = aSeed.y + sin(uTime * 0.3 + aSeed.x) * 0.08;
  float r = aSeed.z * (1.0 + uBass * 0.45) + s * 0.22;
  vec3 p = vec3(cos(th) * sin(ph), cos(ph), sin(th) * sin(ph)) * r;
  gl_Position = uMVP * vec4(p, 1.0);
  gl_PointSize = clamp((1.8 + s * 5.0 + uBass * 1.5) * uPx / gl_Position.w, 1.5, 48.0);
  float fog = 1.0 - smoothstep(2.4, 5.2, gl_Position.w) * 0.85;
  vCol = mix(uC1, uC2, smoothstep(0.2, 0.9, aSeed.w + s * 0.3));
  vA = (0.4 + s * 0.9 + uBass * 0.3) * fog * uAlpha;
}`,
            fs: `
precision mediump float;
varying vec3 vCol;
varying float vA;
void main() {
  float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
  float a = (1.0 - smoothstep(0.0, 1.0, d));
  a = a * a * vA;
  gl_FragColor = vec4(vCol * a, a);
}`,
            attribs: ['aSeed'],
            uniforms: ['uMVP', 'uTime', 'uBass', 'uPx', 'uC1', 'uC2', 'uAlpha', 'uSpec'],
            depth: false, blend: 'add', fov: [1.0, 0.8],
            build(r, gl, s) {
                let N = this.N, a = new Float32Array(N*4), seed = 1234567;
                let rnd = function() { seed = (seed*1103515245 + 12345) & 0x7fffffff; return seed/0x7fffffff; };
                for (let i=0; i<N; ++i) {
                    a[i*4] = rnd()*6.2831853;
                    a[i*4+1] = Math.acos(2*rnd()-1);
                    a[i*4+2] = 0.25 + Math.pow(rnd(), 0.6)*1.15;
                    a[i*4+3] = rnd();
                }
                s.v = r._buf(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); s.n = N;
            },
            camera(r, t) {
                let ang = t*0.05*r.motion, d = r.portrait ? 5.2 : 3.9;
                lookAt(r.view, Math.sin(ang)*d, 0.9, Math.cos(ang)*d, 0, 0, 0);
            },
            draw(r, gl, s) {
                gl.uniform1f(s.loc.uTime, r.time*r.motion);
                gl.uniform1f(s.loc.uPx, r.canvas.height*0.028);
                r._attr(s.v, s.loc.aSeed, 4);
                gl.drawArrays(gl.POINTS, 0, s.n);
            }
        },

        rings: {
            R: 18, S: 128,
            vs: `
attribute vec3 aV;            // segment, ring, side
uniform mat4 uMVP;
uniform float uTime;
uniform vec3 uC1;
uniform vec3 uC2;
uniform float uAlpha;
${SPEC_GLSL}
varying vec3 vCol;
varying float vA;
void main() {
  float x = aV.y / 17.0;
  float s = spec(x);
  float ang = aV.x / 128.0 * 6.2831853;
  float rad = 0.32 + aV.y * 0.082 + aV.z * (0.006 + s * 0.028);
  float y = s * 0.32 * sin(ang * 3.0 + uTime * 1.4 + aV.y * 0.7);
  gl_Position = uMVP * vec4(cos(ang) * rad, y, sin(ang) * rad, 1.0);
  float fog = 1.0 - smoothstep(3.0, 6.0, gl_Position.w) * 0.7;
  vCol = mix(uC1, uC2, x);
  vA = (0.45 + s * 1.2) * fog * uAlpha;
}`,
            fs: FS_SIMPLE,
            attribs: ['aV'],
            uniforms: ['uMVP', 'uTime', 'uC1', 'uC2', 'uAlpha', 'uSpec'],
            depth: false, blend: 'add', fov: [1.0, 0.8],
            build(r, gl, s) {
                let R = this.R, S = this.S, v = new Float32Array(R*(S+1)*2*3), k = 0;
                for (let ring=0; ring<R; ++ring) {
                    for (let seg=0; seg<=S; ++seg) { v[k++]=seg; v[k++]=ring; v[k++]=-1; v[k++]=seg; v[k++]=ring; v[k++]=1; }
                }
                let idx = new Uint16Array(R*S*6), t = 0;
                for (let ring=0; ring<R; ++ring) {
                    let b = ring*(S+1)*2;
                    for (let seg=0; seg<S; ++seg) { let i = b+seg*2; idx[t++]=i; idx[t++]=i+1; idx[t++]=i+2; idx[t++]=i+2; idx[t++]=i+1; idx[t++]=i+3; }
                }
                s.v = r._buf(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
                s.idx = r._buf(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); s.n = t;
            },
            camera(r, t) {
                let az = 0.3 + t*0.06*r.motion, el = 0.85 + Math.sin(t*0.09)*0.3*r.motion, d = r.portrait ? 6.4 : 3.8;
                lookAt(r.view, Math.sin(az)*Math.cos(el)*d, Math.sin(el)*d, Math.cos(az)*Math.cos(el)*d, 0, 0, 0);
            },
            draw(r, gl, s) {
                gl.uniform1f(s.loc.uTime, r.time*r.motion);
                r._attr(s.v, s.loc.aV, 3);
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, s.idx);
                gl.drawElements(gl.TRIANGLES, s.n, gl.UNSIGNED_SHORT, 0);
            }
        }
    };
    SCENE_DEFS.terrain.fs = FS_SIMPLE;

    class LyrionVisualizer3D {
        constructor(canvas, opts) {
            opts = opts || {};
            this.canvas = canvas;
            this.onActiveChange = opts.onActiveChange;
            this.onFail = opts.onFail;
            this.sceneName = SCENES.includes(opts.scene) ? opts.scene : 'terrain';
            this.reduced = reducedMotion();
            this.motion = this.reduced ? 0 : 1;
            this.frameMs = 1000 / (this.reduced ? 15 : (isIOS() ? 30 : 60));
            this.bins = new Float32Array(COLS);
            this.level = new Float32Array(COLS);
            this.spec = new Float32Array(NSPEC);
            this.heights = new Float32Array(COLS*ROWS);
            this.proj = new Float32Array(16); this.view = new Float32Array(16); this.mvp = new Float32Array(16);
            this.eye = new Float32Array(3);
            this.c1 = [0.1, 0.5, 1]; this.c2 = [0.6, 0.8, 1];
            this.bass = 0; this.mid = 0; this.time = 0; this.phase = 0; this.rowAcc = 0;
            this.playing = true; this.visible = true; this.pageVisible = !document.hidden;
            this.active = false; this.running = false; this.fade = 0;
            this.lastFrame = 0; this.lastTick = 0;
            this.lost = false; this.failed = false;
            this._tick = this._tick.bind(this);
            this._onVis = () => { this.pageVisible = !document.hidden; if (!this.pageVisible) { this._stop(); this.fade = 0; this._setActive(false); } else { this._onData(); } };
            this._onLost = (e) => { e.preventDefault(); this.lost = true; this._stop(); this.scene = undefined; this._setActive(false); };
            this._onRestored = () => { this.lost = false; if (this._initGl() && this.setScene(this.sceneName)) { this._onData(); } else { this._fail(); } };
            canvas.addEventListener('webglcontextlost', this._onLost, false);
            canvas.addEventListener('webglcontextrestored', this._onRestored, false);
            document.addEventListener('visibilitychange', this._onVis);
            if (opts.accent) { this.setAccent(opts.accent); }
            if (!this._initGl() || !this.setScene(this.sceneName)) {
                this._fail();
                return;
            }
            if (typeof ResizeObserver!=='undefined') {
                this._ro = new ResizeObserver(() => { this._resize(); });
                this._ro.observe(canvas);
            }
            if (typeof IntersectionObserver!=='undefined') {
                this._io = new IntersectionObserver((en) => { this.setVisible(en[en.length-1].isIntersecting); });
                this._io.observe(canvas);
            }
            LyrionVisualizer.register(this);
            this._onData();
        }

        static get SCENES() { return SCENES.slice(); }

        /* ---- public ---- */
        setAccent(c) {
            let rgb = LyrionVisualizer.parseColor(c);
            if (!rgb) { return; }
            this.c1 = [rgb[0]/255, rgb[1]/255, rgb[2]/255];
            // second colour: hue shifted ~45 degrees, lighter and a touch more saturated
            let hsl = rgb2hsl(this.c1[0], this.c1[1], this.c1[2]);
            this.c2 = hsl2rgb((hsl[0]+0.125)%1, Math.min(1, hsl[1]*1.1+0.1), Math.min(0.78, hsl[2]*0.55+0.42));
            if (!this.running) { this._render(); }
        }
        setPlaying(p) { this.playing = !!p; this._onData(); }
        setVisible(v) { this.visible = !!v; this._onData(); }
        // Swap scenes inside the same context; the previous scene's GL objects are deleted.
        setScene(name) {
            if (!SCENES.includes(name)) { return false; }
            if (this.scene && name==this.sceneName) { return true; }
            this.sceneName = name;
            if (!this.gl || this.lost) { return !!this.gl; }
            this._releaseScene();
            try {
                this.scene = this._buildScene(name);
            } catch (e) {
                console.info('[visualizer-3d] scene '+name+' failed', e && e.message);
                this._releaseScene();
                return false;
            }
            this.rowAcc = 0; this.phase = 0;
            this.w = 0; this._resize();
            return true;
        }
        destroy() {
            this._stop();
            LyrionVisualizer.unregister(this);
            if (this._ro) { this._ro.disconnect(); }
            if (this._io) { this._io.disconnect(); }
            document.removeEventListener('visibilitychange', this._onVis);
            this.canvas.removeEventListener('webglcontextlost', this._onLost);
            this.canvas.removeEventListener('webglcontextrestored', this._onRestored);
            this._releaseAll();
            this._setActive(false);
        }

        /* ---- GL plumbing ---- */
        _initGl() {
            let gl;
            try {
                gl = this.canvas.getContext('webgl', {alpha:true, antialias:true, depth:true, premultipliedAlpha:true, preserveDrawingBuffer:false, powerPreference:'low-power'}) ||
                     this.canvas.getContext('experimental-webgl');
            } catch (e) { gl = undefined; }
            if (!gl) { return false; }
            this.gl = gl;
            gl.clearColor(0, 0, 0, 0);
            gl.depthFunc(gl.LEQUAL);
            return true;
        }
        _buf(target, data, usage) {
            let gl = this.gl, b = gl.createBuffer();
            gl.bindBuffer(target, b); gl.bufferData(target, data, usage);
            this.scene.bufs.push(b);
            return b;
        }
        _attr(buf, loc, size) {
            let gl = this.gl;
            gl.bindBuffer(gl.ARRAY_BUFFER, buf);
            gl.enableVertexAttribArray(loc);
            gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
        }
        _shader(type, src) {
            let gl = this.gl, sh = gl.createShader(type);
            gl.shaderSource(sh, src); gl.compileShader(sh);
            if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { let m = gl.getShaderInfoLog(sh); gl.deleteShader(sh); throw new Error(m); }
            return sh;
        }
        _buildScene(name) {
            let gl = this.gl, def = SCENE_DEFS[name];
            let s = { def: def, bufs: [], loc: {} };
            this.scene = s; // so _buf can track buffers
            let prog = gl.createProgram();
            s.prog = prog;
            let vs = this._shader(gl.VERTEX_SHADER, def.vs), fs = this._shader(gl.FRAGMENT_SHADER, def.fs);
            gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
            gl.deleteShader(vs); gl.deleteShader(fs);
            if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { throw new Error(gl.getProgramInfoLog(prog)); }
            def.attribs.forEach(function(a) { s.loc[a] = gl.getAttribLocation(prog, a); });
            def.uniforms.forEach(function(u) { s.loc[u] = gl.getUniformLocation(prog, 'uSpec'==u ? 'uSpec[0]' : u); });
            s.attribList = def.attribs.map(function(a) { return s.loc[a]; });
            def.build(this, gl, s);
            return s;
        }
        _releaseScene() {
            let gl = this.gl, s = this.scene;
            this.scene = undefined;
            if (!gl || !s) { return; }
            try {
                if (!gl.isContextLost()) {
                    (s.attribList || []).forEach(function(l) { if (l>=0) { gl.disableVertexAttribArray(l); } });
                    s.bufs.forEach(function(b) { gl.deleteBuffer(b); });
                    if (s.prog) { gl.deleteProgram(s.prog); }
                }
            } catch (e) { }
        }
        _releaseAll() {
            this._releaseScene();
            let gl = this.gl;
            if (!gl) { return; }
            try {
                let ext = gl.getExtension('WEBGL_lose_context');
                if (ext) { ext.loseContext(); }
            } catch (e) { }
            this.gl = undefined;
            this.canvas.width = 1; this.canvas.height = 1;
        }
        _fail() {
            this.failed = true;
            this._releaseAll();
            if (this.onFail) { try { this.onFail(); } catch (e) { } }
        }
        _resize() {
            if (!this.gl) { return; }
            let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
            let w = this.canvas.offsetWidth, h = this.canvas.offsetHeight;
            if (w<=0 || h<=0) { return; }
            if (w==this.w && h==this.h && this.canvas.width>1) { return; }
            this.w = w; this.h = h;
            this.canvas.width = Math.max(1, Math.round(w*dpr));
            this.canvas.height = Math.max(1, Math.round(h*dpr));
            this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
            this.portrait = w<h;
            let def = this.scene ? this.scene.def : SCENE_DEFS.terrain;
            perspective(this.proj, this.portrait ? def.fov[0] : def.fov[1], w/h, 0.05, 30);
            if (!this.running) { this._render(); }
        }

        /* ---- lifecycle ---- */
        _allowed() { return this.playing && this.visible && this.pageVisible && !this.lost && !this.failed && !LyrionVisualizer.isSoloBlocked(this); }
        _onData() {
            if (!this.gl) { return; }
            let live = this._allowed() && LyrionVisualizer.hasData();
            if (live) { this._setActive(true); this._start(); }
            else if (!this.running && this.active) { this._setActive(false); }
        }
        _setActive(a) {
            if (a!=this.active) { this.active = a; if (this.onActiveChange) { try { this.onActiveChange(a); } catch (e) { } } }
        }
        _start() {
            if (!this.running) { this.running = true; this.lastTick = now(); this.lastFrame = 0; this._raf = requestAnimationFrame(this._tick); }
        }
        _stop() {
            this.running = false;
            if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
        }
        _tick(ts) {
            if (!this.running) { return; }
            this._raf = requestAnimationFrame(this._tick);
            if (this.lastFrame && ts-this.lastFrame < this.frameMs-2) { return; }
            this.lastFrame = ts;
            let t = now(), dt = Math.min(100, t-this.lastTick);
            this.lastTick = t;
            this.time += dt/1000;
            let live = this._allowed() && LyrionVisualizer.hasData();
            this.fade = live ? Math.min(1, this.fade+dt/FADE_MS) : Math.max(0, this.fade-dt/FADE_MS);
            if (!live && this.active) { this._setActive(false); }
            LyrionVisualizer.sampleBins(this.bins, COLS);
            let k = dt/16.67, rel = Math.pow(0.88, k), bass = 0, mid = 0;
            for (let i=0; i<COLS; ++i) {
                let tg = this.bins[i], l = this.level[i];
                l = tg>l ? l+(tg-l)*Math.min(1, 0.55*k) : Math.max(tg, l*rel);
                this.level[i] = l;
                if (i<6) { bass += l; } else if (i<28) { mid += l; }
            }
            this.bass = bass/6; this.mid = mid/22;
            for (let i=0; i<NSPEC; ++i) { this.spec[i] = Math.max(this.level[i*2], this.level[i*2+1]); }
            if (this.scene && this.scene.def.update) { this.scene.def.update(this, dt); }
            this._render();
            if (!live && this.fade<=0) { this._stop(); this._clear(); }
        }
        _clear() {
            if (this.gl && !this.lost) { this.gl.clear(this.gl.COLOR_BUFFER_BIT | this.gl.DEPTH_BUFFER_BIT); }
        }
        _render() {
            let gl = this.gl, s = this.scene;
            if (!gl || this.lost || !s) { return; }
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            if (this.fade<=0) { return; }
            let def = s.def, L = s.loc;
            def.camera(this, this.time);
            mul(this.mvp, this.proj, this.view);
            if (def.depth) { gl.enable(gl.DEPTH_TEST); } else { gl.disable(gl.DEPTH_TEST); }
            if (def.cull) { gl.enable(gl.CULL_FACE); } else { gl.disable(gl.CULL_FACE); }
            gl.enable(gl.BLEND);
            if ('add'==def.blend) { gl.blendFunc(gl.ONE, gl.ONE); } else { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
            gl.useProgram(s.prog);
            gl.uniformMatrix4fv(L.uMVP, false, this.mvp);
            gl.uniform3f(L.uC1, this.c1[0], this.c1[1], this.c1[2]);
            gl.uniform3f(L.uC2, this.c2[0], this.c2[1], this.c2[2]);
            gl.uniform1f(L.uAlpha, this.fade);
            if (L.uBass) { gl.uniform1f(L.uBass, this.bass); }
            if (L.uMid) { gl.uniform1f(L.uMid, this.mid); }
            if (L.uSpec) { gl.uniform1fv(L.uSpec, this.spec); }
            def.draw(this, gl, s);
        }
    }
    return LyrionVisualizer3D;
})();
window.LyrionVisualizer3D = LyrionVisualizer3D;
