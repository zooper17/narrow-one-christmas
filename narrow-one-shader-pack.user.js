// ==UserScript==
// @name         Narrow One Shader Pack
// @namespace    narrow-one-shader-pack
// @version      1.5
// @author       zooper
// @description  Sky shaders: northern lights, black sky, blood moon, eclipse, galaxy, sunset, golden hour. Screen shaders: Glow, Frost, Movie, Pixel, Noir, Comic, VHS, Dream, Neon. Works alone or together with Narrow One Christmas. Click Shaders in the main menu for the settings. F7: sky on or off, Shift+F7: next sky, F8: colours, F9: screen shader.
// @match        https://narrow.one/*
// @match        https://*.narrow.one/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(() => {
  'use strict';
  if (window.__northernLights) return;
  window.__northernLights = true;

  const TOGGLE_KEY = 'F7';     // sky on or off, with Shift: next sky
  const COLOR_KEY = 'F8';      // next colours
  const SCREEN_KEY = 'F9';     // next screen shader

  // Bottom, middle and top of the curtains.
  const COLORS = {
    'Classic': [[0.10, 0.95, 0.45], [0.08, 0.60, 0.60], [0.45, 0.18, 0.75]],
    'Christmas': [[0.06, 0.90, 0.25], [0.75, 0.22, 0.12], [1.70, 0.08, 0.14]],
    'Ice': [[0.35, 0.90, 1.00], [0.15, 0.45, 0.95], [0.30, 0.25, 0.80]],
    'Candy': [[1.00, 0.35, 0.65], [0.70, 0.25, 0.85], [0.25, 0.30, 0.95]],
  };
  const NAMES = Object.keys(COLORS);
  const SCREENS = ['Off', 'Glow', 'Frost', 'Movie', 'Pixel', 'Noir', 'Comic', 'VHS', 'Dream', 'Neon'];
  const BLURRY = ['Glow', 'Frost', 'Movie', 'Dream', 'Neon'];   // these need the small blurry copies of the picture
  const SKIES = ['Northern lights', 'Black sky', 'Blood moon', 'Eclipse', 'Galaxy', 'Sunset', 'Golden hour'];
  const LOOKS = { auto: 'Automatic', light: 'Light', grey: 'Grey', dark: 'Dark', xmas: 'Xmas' };
  const DEFAULTS = { on: true, sky: 'Northern lights', color: 'Classic', screen: 'Glow', bright: 100, amount: 100, lights: 200, stars: true, look: 'auto' };
  const saved = { ...DEFAULTS };
  try { Object.assign(saved, JSON.parse(localStorage.getItem('northernLights') || '{}')); } catch (e) {}
  if (!COLORS[saved.color]) saved.color = 'Classic';
  if (!SCREENS.includes(saved.screen)) saved.screen = 'Glow';
  if (!SKIES.includes(saved.sky)) saved.sky = SKIES[0];
  if (!LOOKS[saved.look]) saved.look = 'auto';
  for (const k of ['bright', 'amount', 'lights']) if (!Number.isFinite(saved[k])) saved[k] = DEFAULTS[k];
  const save = () => { try { localStorage.setItem('northernLights', JSON.stringify(saved)); } catch (e) {} };

  const uniforms = {
    time: { value: 0 }, strength: { value: 1 }, alone: { value: 0 }, kind: { value: 0 }, stars: { value: 1 },
    low: { value: null }, mid: { value: null }, high: { value: null },
  };
  const setColors = () => ['low', 'mid', 'high'].forEach((k, i) => { uniforms[k].value = COLORS[saved.color][i]; });
  setColors();

  const VERTEX = `
    varying vec3 vDirection;
    void main() {
      vDirection = position;
      gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + position * 595.0, 1.0);
      gl_Position.z = gl_Position.w * 0.99996;   // behind everything, so only open sky is drawn
    }`;
  const FRAGMENT = `
    precision highp float;
    uniform float time;
    uniform float strength;
    uniform float alone;
    uniform float stars;
    uniform vec3 low;
    uniform vec3 mid;
    uniform vec3 high;
    varying vec3 vDirection;

    float dots(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * 0.1031);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
    float soft(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(dots(i), dots(i + vec2(1.0, 0.0)), f.x), mix(dots(i + vec2(0.0, 1.0)), dots(i + vec2(1.0, 1.0)), f.x), f.y);
    }

    // Seen from above, the northern lights are thin winding lines.
    float ribbon(vec2 p) {
      float n = soft(vec2(p.x * 0.55, p.y * 1.3) + vec2(time * 0.018, time * 0.03));
      float line = 1.0 - abs(2.0 * n - 1.0);
      line *= line; line *= line;
      return line * line;
    }

    // Standing the lines upright: look through them at rising heights and add everything up.
    vec3 curtains(vec3 dir) {
      if (dir.y < 0.03) return vec3(0.0);
      vec2 flat_ = dir.xz / (dir.y + 0.16);
      vec2 bend = vec2(soft(flat_ * 1.1 + time * 0.03), soft(flat_ * 1.1 + 31.0 - time * 0.025)) - 0.5;
      float shake = dots(gl_FragCoord.xy);
      vec3 sum = vec3(0.0);
      for (int i = 0; i < 9; i++) {
        float h = (float(i) + 0.35 + 0.3 * shake) / 9.0;
        vec2 p = flat_ * (1.0 + h * 0.75) + bend * 1.3 + 20.0;
        vec3 color = h < 0.45 ? mix(low, mid, h / 0.45) : mix(mid, high, (h - 0.45) / 0.55);
        sum += color * ribbon(p) * exp(-2.1 * h) * smoothstep(0.0, 0.12, h);
      }
      // Fine rays that run up the curtains.
      vec2 around = normalize(dir.xz + 0.0001);
      float rays = 0.65 + 0.35 * soft(around * 24.0 + bend * 7.0 + time * 0.12);
      float pulse = 0.75 + 0.25 * sin(time * 0.21 + around.x * 3.0);
      return sum * 0.45 * rays * pulse * smoothstep(0.03, 0.26, dir.y);
    }

    // One shooting star every few seconds, always somewhere else.
    float shooting(vec3 dir) {
      float round_ = floor(time / 7.0), t = (time - round_ * 7.0) * 1.1;
      if (t > 1.0) return 0.0;
      vec2 at = dir.xz / (dir.y + 0.35);
      vec2 from = (vec2(dots(vec2(round_, 3.0)), dots(vec2(round_, 8.0))) - 0.5) * 2.2;
      float a = dots(vec2(round_, 5.0)) * 6.283;
      vec2 way = vec2(cos(a), sin(a)), d = at - from;
      float along = dot(d, way), head = t * 1.1, side = abs(dot(d, vec2(-way.y, way.x)));
      float tail = smoothstep(head - 0.45, head, along) * step(along, head);
      return tail * (1.0 - smoothstep(0.0, 0.006, side)) * (1.0 - t);
    }

    // Only used without the Christmas mod, which brings its own stars and moon.
    vec3 ownSky(vec3 dir) {
      vec3 sky = mix(vec3(0.035, 0.055, 0.12), vec3(0.006, 0.010, 0.035), pow(clamp(dir.y, 0.0, 1.0), 0.55));
      vec2 at = dir.xz / (abs(dir.y) + 0.35) * 42.0, cell = floor(at);
      float pick = dots(cell + 91.0);
      if (pick > 0.86) {
        vec2 spot = 0.2 + 0.6 * vec2(dots(cell + 7.0), dots(cell + 53.0));
        float size = 0.05 + 0.09 * fract(pick * 71.0);
        float shine = 1.0 - smoothstep(0.0, size, length(at - cell - spot));
        sky += shine * (0.7 + 0.3 * sin(time * 1.7 + pick * 400.0)) * smoothstep(0.0, 0.12, dir.y) * vec3(0.9, 0.95, 1.0);
      }
      // A crescent moon: one disc with a second one cut out of it.
      vec3 moon = normalize(vec3(-0.55, 0.5, 0.67));
      float near = distance(dir, moon);
      float disc = 1.0 - smoothstep(0.048, 0.050, near);
      float cut = 1.0 - smoothstep(0.044, 0.047, distance(dir, normalize(moon + vec3(0.026, 0.012, 0.008))));
      sky += vec3(1.0, 0.97, 0.88) * disc * (1.0 - cut) + vec3(0.30, 0.36, 0.5) * exp(-near * 9.0) * 0.35;
      return sky;
    }

    void main() {
      vec3 dir = normalize(vDirection);
      vec3 color = curtains(dir) * strength;
      color = 1.0 - exp(-color * 1.5);   // bright spots stay soft
      color += vec3(0.9, 0.95, 1.0) * shooting(dir) * stars;
      if (alone > 0.5) color += ownSky(dir);
      gl_FragColor = vec4(color, 1.0);
    }`;

  // ---- The other skies. They cover the whole sky, also the Christmas mod's moon and clouds, but not its Santa. ----
  const helper = (from, to) => FRAGMENT.slice(FRAGMENT.indexOf(from), FRAGMENT.indexOf(to));
  const SKY_FRAGMENT = `
    precision highp float;
    uniform float time;
    uniform float strength;
    uniform float stars;
    uniform float kind;
    varying vec3 vDirection;
    ${helper('float dots(', '// Seen from above')}
    ${helper('float shooting(', '// Only used without')}
    float cloudy(vec2 p) { return soft(p) * 0.5 + soft(p * 2.1 + 7.0) * 0.27 + soft(p * 4.3 + 19.0) * 0.15 + soft(p * 8.7 + 31.0) * 0.08; }
    float starry(vec3 dir, float scale, float share) {
      vec2 at = dir.xz / (abs(dir.y) + 0.35) * scale, cell = floor(at);
      float pick = dots(cell + 91.0);
      if (pick > share) return 0.0;
      vec2 spot = 0.2 + 0.6 * vec2(dots(cell + 7.0), dots(cell + 53.0));
      float size = 0.06 + 0.11 * dots(cell + 23.0);
      return (1.0 - smoothstep(0.0, size, length(at - cell - spot))) * (0.7 + 0.3 * sin(time * 1.7 + pick * 4000.0)) * smoothstep(0.0, 0.12, dir.y);
    }
    // Where dir is on a disc around "middle": (0, 0) is its centre, length 1 its edge.
    vec2 onDisc(vec3 dir, vec3 middle, float radius) {
      if (dot(dir, middle) < 0.0) return vec2(99.0);
      vec3 right = normalize(cross(middle, vec3(0.0, 1.0, 0.0)));
      return vec2(dot(dir, right), dot(dir, cross(right, middle))) / radius;
    }
    void main() {
      vec3 dir = normalize(vDirection), moon = normalize(vec3(0.5, 0.66, -0.56));   // the same place as in the Christmas mod
      float up = clamp(dir.y, 0.0, 1.0);
      vec2 flat_ = dir.xz / (up + 0.3);
      vec3 color;
      float shoot = 1.0;
      if (kind < 1.5) {                 // Black sky
        vec2 m = onDisc(dir, moon, 0.095);
        float d = length(m);
        color = vec3(starry(dir, 42.0, 0.14) + starry(dir, 90.0, 0.10) * 0.6) * vec3(0.92, 0.95, 1.0);
        float disc = 1.0 - smoothstep(0.985, 1.01, d);
        color = mix(color, vec3(0.97, 0.97, 0.95) - 0.16 * smoothstep(0.45, 0.75, cloudy(m * 1.6 + 11.0)), disc);
        color += vec3(0.5, 0.55, 0.65) * exp(-max(d - 1.0, 0.0) * 2.2) * 0.16 * (1.0 - disc);
      } else if (kind < 2.5) {          // Blood moon
        vec2 m = onDisc(dir, moon, 0.135);
        float d = length(m), disc = 1.0 - smoothstep(0.985, 1.01, d);
        color = mix(vec3(0.34, 0.035, 0.03), vec3(0.055, 0.004, 0.012), pow(up, 0.5));
        color += vec3(1.0, 0.45, 0.35) * starry(dir, 42.0, 0.09) * 0.7;
        float rough = cloudy(m * 2.0 + 4.0), shade = smoothstep(-1.1, 0.9, dot(m, vec2(0.6, 0.55)));
        color = mix(color, mix(vec3(0.42, 0.03, 0.02), vec3(1.0, 0.27, 0.10), shade) * (0.62 + 0.6 * rough), disc);
        color += vec3(0.95, 0.12, 0.05) * exp(-max(d - 1.0, 0.0) * 1.3) * 0.42 * (1.0 - disc);
        float cloud = smoothstep(0.48, 0.80, cloudy(flat_ * 1.6 + vec2(time * 0.014, time * 0.006) + 40.0)) * smoothstep(0.02, 0.25, dir.y);
        color = mix(color, vec3(0.13, 0.012, 0.016) + vec3(0.40, 0.05, 0.03) * exp(-d * 0.55), cloud * 0.72);
      } else if (kind < 3.5) {          // Eclipse
        vec2 m = onDisc(dir, moon, 0.10);
        float d = length(m), out_ = max(d - 1.0, 0.0);
        color = mix(vec3(0.62, 0.27, 0.13), vec3(0.10, 0.06, 0.15), smoothstep(0.0, 0.30, up));
        color = mix(color, vec3(0.018, 0.014, 0.045), smoothstep(0.15, 0.8, up));
        color += starry(dir, 42.0, 0.10) * vec3(0.9, 0.92, 1.0) * smoothstep(0.1, 0.4, up);
        vec2 way = m / max(d, 0.001);
        float rays = 0.45 + 0.9 * soft(way * 3.5 + 9.0 + time * 0.02) * soft(way * 9.0 + 30.0 - time * 0.03);
        vec3 corona = vec3(1.0, 0.93, 0.85) * (exp(-out_ * 9.0) + exp(-out_ * 1.9 / rays) * 0.55 * rays);
        color = mix(color + corona, vec3(0.004, 0.003, 0.008), 1.0 - smoothstep(0.985, 1.01, d));
        float spark = length(m - vec2(0.72, 0.70));   // the last bit of sun
        color += vec3(1.0, 0.95, 0.88) * (exp(-spark * 9.0) * 1.2 + exp(-spark * 2.6) * 0.25);
      } else if (kind < 4.5) {          // Galaxy
        float across = dot(dir, normalize(vec3(0.62, 0.42, 0.66)));
        float n = cloudy(flat_ * 1.7 + 60.0), fine = cloudy(flat_ * 4.2 + 15.0 + n * 2.0);
        float band = exp(-pow((across + (n - 0.5) * 0.30) * 3.2, 2.0));
        color = mix(vec3(0.075, 0.035, 0.15), vec3(0.012, 0.012, 0.05), pow(up, 0.5));
        color += mix(vec3(0.30, 0.16, 0.75), vec3(0.95, 0.35, 0.65), smoothstep(0.35, 0.65, n)) * band * (0.22 + 0.75 * fine) * 0.85;
        color += vec3(0.95, 0.80, 0.75) * pow(band, 5.0) * fine * 0.35;
        color += vec3(0.10, 0.40, 0.60) * smoothstep(0.5, 0.8, cloudy(flat_ * 1.1 + 5.0)) * 0.35;
        color *= 1.0 - 0.75 * smoothstep(0.50, 0.68, cloudy(flat_ * 3.0 + 80.0)) * pow(band, 2.0);   // dust
        color += vec3(0.95, 0.93, 1.0) * (starry(dir, 42.0, 0.13) + starry(dir, 85.0, 0.08 + 0.22 * band) * 0.75);
        // A planet with a ring, half in front and half behind.
        vec2 m = onDisc(dir, moon, 0.075);
        float d = length(m), disc = 1.0 - smoothstep(0.98, 1.015, d);
        vec2 t = vec2(m.x * 0.93 + m.y * 0.37, m.y * 0.93 - m.x * 0.37);
        float stripes = soft(vec2(t.x * 0.8, t.y * 6.0) + 3.0), light = smoothstep(-1.0, 0.8, dot(m, vec2(-0.5, 0.6)));
        color = mix(color, mix(vec3(0.85, 0.48, 0.38), vec3(0.98, 0.80, 0.58), stripes) * (0.18 + 0.85 * light), disc);
        float r = length(vec2(t.x, t.y * 3.6));
        float ring = smoothstep(1.35, 1.42, r) * (1.0 - smoothstep(2.05, 2.15, r)) * (0.55 + 0.45 * sin(r * 26.0));
        color = mix(color, vec3(0.90, 0.78, 0.85), ring * 0.75 * (t.y > 0.0 ? 1.0 - disc : 1.0));
      } else if (kind < 5.5) {          // Sunset
        color = mix(vec3(1.0, 0.50, 0.22), vec3(0.92, 0.22, 0.45), smoothstep(0.0, 0.22, up));
        color = mix(color, vec3(0.36, 0.10, 0.48), smoothstep(0.15, 0.50, up));
        color = mix(color, vec3(0.07, 0.03, 0.20), smoothstep(0.42, 0.95, up));
        color += starry(dir, 42.0, 0.12) * smoothstep(0.35, 0.7, up);
        vec2 m = onDisc(dir, normalize(vec3(0.5, 0.22, -0.56)), 0.20);
        float d = length(m), disc = 1.0 - smoothstep(0.99, 1.005, d);
        float gap = step(fract(m.y * 5.0 + 0.2), clamp(0.10 - m.y * 0.55, 0.0, 0.7)) * step(m.y, 0.15);   // the stripes of a retro sun
        color += vec3(1.0, 0.35, 0.30) * exp(-max(d - 1.0, 0.0) * 1.8) * 0.35;
        color = mix(color, mix(vec3(1.0, 0.25, 0.50), vec3(1.0, 0.86, 0.35), smoothstep(-0.8, 0.8, m.y)), disc * (1.0 - gap));
        shoot = 0.5;
      } else {                          // Golden hour
        vec3 sun = normalize(vec3(0.5, 0.15, -0.56));
        float d = distance(dir, sun), close = exp(-d * 1.5);
        color = mix(vec3(1.0, 0.66, 0.27), vec3(0.97, 0.47, 0.20), smoothstep(0.0, 0.18, up));
        color = mix(color, vec3(0.80, 0.42, 0.32), smoothstep(0.12, 0.42, up));
        color = mix(color, vec3(0.36, 0.34, 0.50), smoothstep(0.35, 0.95, up));
        color += vec3(0.95, 0.50, 0.14) * close * 0.55;
        // Long thin clouds, bright gold near the sun.
        vec2 p = vec2(flat_.x * 0.8 + flat_.y * 0.5, flat_.y * 2.4 - flat_.x * 1.6) + vec2(time * 0.008, 20.0);
        float n = cloudy(p), cloud = smoothstep(0.46, 0.74, n) * smoothstep(0.03, 0.20, dir.y);
        vec3 lit = mix(vec3(0.62, 0.30, 0.30), vec3(1.0, 0.74, 0.38), clamp(close * 1.5, 0.0, 1.0));
        color = mix(color, lit + vec3(0.25, 0.15, 0.05) * (1.0 - smoothstep(0.46, 0.60, n)), cloud * 0.75);
        color += vec3(1.0, 0.80, 0.45) * exp(-d * 7.0) * 0.55;
        color = mix(color, vec3(1.0, 0.96, 0.80), 1.0 - smoothstep(0.075, 0.092, d));
        shoot = 0.0;
      }
      color = 1.0 - (1.0 - min(color, 1.0)) * (1.0 - vec3(0.9, 0.95, 1.0) * shooting(dir) * stars * shoot);
      gl_FragColor = vec4(color * mix(1.0, strength, 0.6), 1.0);
    }`;

  // ---- Screen shader: takes the finished picture and draws it again with an effect ----
  const picture = { isTexture: true, version: 0 };   // stands in for a three.js texture, filled below
  const screenUniforms = {
    picture: { value: picture }, size: { value: [1, 1] }, mode: { value: 1 }, amount: { value: 1 }, night: { value: 1 }, time: uniforms.time, tint: uniforms.low,
  };
  const SCREEN_VERTEX = `
    varying vec2 vUv;
    void main() {
      vUv = position.xy * 0.5 + 0.5;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }`;
  const SCREEN_FRAGMENT = `
    precision highp float;
    uniform sampler2D picture;
    uniform vec2 size;
    uniform float mode;
    uniform float amount;
    uniform float night;   // 1 at night, 0 by day: bright snow and sky would turn white
    uniform float time;
    uniform vec3 tint;
    varying vec2 vUv;

    float dots(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * 0.1031);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
    // The small copies of the picture (mipmaps) are already blurry, so a few samples make a wide glow.
    vec3 blurry(float level) {
      vec2 o = exp2(level) * 0.6 / size;
      return 0.25 * (texture2D(picture, vUv + o, level).rgb + texture2D(picture, vUv - o, level).rgb +
        texture2D(picture, vUv + vec2(o.x, -o.y), level).rgb + texture2D(picture, vUv + vec2(-o.x, o.y), level).rgb);
    }
    vec3 bright(vec3 c) { return c * smoothstep(0.45, 1.0, max(c.r, max(c.g, c.b))); }
    vec3 glow() { return (bright(blurry(2.0)) * 0.40 + bright(blurry(3.5)) * 0.35 + bright(blurry(5.0)) * 0.30) * (0.12 + 0.88 * night); }
    // Christmas lights are too small for the wide glow, so find what stands out from its surroundings, colourful things most.
    vec3 halo() {
      vec3 around = blurry(4.2);
      vec3 c = max(blurry(1.6) - around - 0.02, 0.0) + max(blurry(2.8) - around - 0.02, 0.0) * 1.3;
      float most = max(c.r, max(c.g, c.b)), least = min(c.r, min(c.g, c.b));
      return c * (0.25 + 3.2 * (most - least) / (most + 0.04)) * night;
    }
    vec3 colorful(vec3 c, float amount) { return mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, amount); }
    // Ice needles: the borders between scattered points.
    float ice(vec2 p) {
      vec2 cell = floor(p), f = fract(p);
      float a = 9.0, b = 9.0;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 o = vec2(float(x), float(y));
        float d = length(o + vec2(dots(cell + o), dots(cell + o + 37.0)) - f);
        if (d < a) { b = a; a = d; } else if (d < b) b = d;
      }
      return 1.0 - smoothstep(0.0, 0.16, b - a);
    }

    void main() {
      vec3 color;
      vec2 middle = (vUv - 0.5) * 2.0;
      float edge = dot(middle, middle) * 0.5;   // 0 in the middle, 1 in the corners
      if (mode > 3.5 && mode < 4.5) {           // Pixel
        float block = max(2.0, floor(size.y / mix(480.0, 270.0, amount) + 0.01));
        color = texture2D(picture, (floor(vUv * size / block) + 0.5) * block / size, -8.0).rgb;
        float pattern = dots(mod(floor(vUv * size / block), 4.0)) - 0.5;
        color = floor(colorful(color, 1.2) * 14.0 + 0.5 + pattern * 0.6) / 14.0;
      } else {
        color = texture2D(picture, vUv, -8.0).rgb;
        vec3 plain = color;
        float light = dot(color, vec3(0.299, 0.587, 0.114)), grain = dots(gl_FragCoord.xy + floor(time * 24.0) * 17.0) - 0.5;
        if (mode > 8.5) {                       // Neon
          vec3 neon = mix(vec3(0.50, 0.14, 1.0), vec3(1.0, 0.30, 0.72), smoothstep(0.10, 0.50, light));
          neon = mix(neon, vec3(0.45, 1.0, 1.0), smoothstep(0.50, 0.95, light));
          color = mix(color, neon * light * 1.35, 0.62);
          color = 1.0 - (1.0 - min(color, 1.0)) * (1.0 - min(glow() * 0.6 + halo() * 0.8, 0.9));
          color *= 1.0 - 0.35 * edge * edge;
        } else if (mode > 7.5) {                // Dream
          color = mix(color, blurry(2.0), 0.30);
          color = 1.0 - (1.0 - color) * (1.0 - min(blurry(4.0) * (0.10 + 0.20 * night) + halo() * 0.6, 0.9));
          color *= mix(vec3(1.0), vec3(1.05, 0.95, 1.06), 0.8);
          color = mix(color, blurry(3.5) * vec3(1.06, 0.96, 1.08), smoothstep(0.35, 1.0, edge) * 0.7);
        } else if (mode > 6.5) {                // VHS
          float row = floor(vUv.y * 240.0), roll = smoothstep(0.06, 0.0, abs(fract(vUv.y + time * 0.07) - 0.5));
          float shift = (dots(vec2(row, floor(time * 15.0))) - 0.5) * (0.0012 + 0.006 * roll);
          vec2 at = vUv + vec2(shift, 0.0);
          color = vec3(texture2D(picture, at + vec2(0.0022, 0.0), -8.0).r, texture2D(picture, at, -8.0).g, texture2D(picture, at - vec2(0.0022, 0.0), -8.0).b);
          color = colorful(color, 1.18) * (0.93 + 0.07 * sin(vUv.y * 240.0 * 6.283));
          color += (grain + 0.15 * roll) * 0.09;
          color *= 1.0 - 0.35 * edge * edge;
        } else if (mode > 5.5) {                // Comic
          color = floor(colorful(color, 1.35) * 7.0 + 0.5) / 7.0;
          vec2 p = mat2(0.8, -0.6, 0.6, 0.8) * gl_FragCoord.xy / max(4.0, size.y / 170.0);
          float ink = (1.0 - light) * 0.55;
          color *= 1.0 - 0.28 * (1.0 - smoothstep(ink - 0.12, ink + 0.06, length(fract(p) - 0.5)));
        } else if (mode > 4.5) {                // Noir
          color = vec3(mix(light, smoothstep(0.0, 1.0, light), 0.55)) * vec3(1.0, 0.985, 0.96);
          color += grain * 0.06;
          color *= 1.0 - 0.55 * edge * edge;
        } else if (mode > 2.5) {                // Movie
          vec2 o = middle * edge * 1.6 / size;
          color = vec3(texture2D(picture, vUv + o, -8.0).r, color.g, texture2D(picture, vUv - o, -8.0).b);
          color = 1.0 - (1.0 - color) * (1.0 - glow() * 0.35);
          light = dot(color, vec3(0.299, 0.587, 0.114));
          color *= mix(vec3(0.86, 0.98, 1.06), vec3(1.06, 1.0, 0.90), smoothstep(0.15, 0.75, light));
          color += grain * 0.035;
          color *= 1.0 - 0.45 * edge * edge;
        } else if (mode > 1.5) {                // Frost, only at the edges
          float wide = size.x / size.y;
          vec2 p = vec2(vUv.x * wide, vUv.y);
          float reach = smoothstep(0.50, 1.05, edge + 0.16 * ice(p * 5.0));
          float needles = reach > 0.0 ? ice(p * 17.0) * 0.6 + ice(p * 41.0) * 0.4 : 0.0;
          color = 1.0 - (1.0 - color) * (1.0 - min(glow() * 0.45 + halo() * 0.45, 0.9));
          color = mix(color, color * vec3(0.90, 0.98, 1.08), 0.7);
          color = mix(color, blurry(3.0) * 0.75 + vec3(0.16, 0.21, 0.27), reach * 0.6);
          color += vec3(0.55, 0.75, 0.9) * needles * reach * 0.45;
        } else {                                // Glow
          color = 1.0 - (1.0 - color) * (1.0 - min(glow() * 0.75 + halo() * 0.8, 0.9));
          color = colorful(color, 1.12);
          color = mix(color, color * (0.75 + 0.5 * tint), 0.45 * edge * night);
          color *= 1.0 - 0.28 * edge * edge;
        }
        color = mix(plain, color, amount);
      }
      gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
    }`;
  const viewport = { copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; this.w = v.w; return this; } };
  let copied = null;
  // Runs right before the effect is drawn, when the rest of the match is already on the screen.
  function takePicture(renderer) {
    const gl = renderer.getContext();
    renderer.getCurrentViewport(viewport);
    const x = Math.round(viewport.x), y = Math.round(viewport.y), w = Math.round(viewport.z), h = Math.round(viewport.w);
    const isNew = !copied || copied.gl !== gl || copied.w !== w || copied.h !== h;
    if (isNew) {
      if (copied && copied.gl === gl) gl.deleteTexture(copied.texture);
      copied = { gl, w, h, texture: gl.createTexture() };
      renderer.properties.get(picture).__webglTexture = copied.texture;
      screenUniforms.size.value = [w, h];
    }
    renderer.state.bindTexture(gl.TEXTURE_2D, copied.texture);
    if (isNew) {
      gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, h))) + 1, gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, x, y, w, h);
    if (BLURRY.includes(saved.screen)) gl.generateMipmap(gl.TEXTURE_2D);
  }
  function makeScreen(sky) {
    const Geometry = baseClass(sky.geometry, 'isBufferGeometry'), Mesh = baseClass(sky, 'isMesh');
    const Attribute = baseClass(sky.geometry.attributes.position, 'isBufferAttribute');
    const Material = baseClass([].concat(sky.material)[0], 'isShaderMaterial');
    const geometry = new Geometry();
    geometry.setAttribute('position', new Attribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const screen = new Mesh(geometry, new Material({
      uniforms: screenUniforms, vertexShader: SCREEN_VERTEX, fragmentShader: SCREEN_FRAGMENT,
      transparent: true, blending: 0, depthTest: false, depthWrite: false, side: 2,
    }));
    screen.name = 'northern_lights_screen';
    screen.frustumCulled = false;
    screen.renderOrder = 1e6;   // after everything else
    screen.raycast = () => {};
    screen.onBeforeRender = takePicture;
    return screen;
  }

  // ---- Extra glow for the lights of the Christmas mod, at night ----
  // Draws that mod's own glow spots once more, bigger and added as light. Only real lights have them, so players never glow.
  const lightUniforms = { wide: { value: 1 }, power: { value: 1 } };
  const LIGHT_FRAGMENT = `
    precision highp float;
    uniform float power;
    varying vec2 vCorner;
    varying vec3 vTint;
    varying float vPower;
    varying float vFar;
    void main() {
      float d = length(vCorner);
      if (d > 1.0) discard;
      float light = pow(1.0 - d, 2.6) * 0.75 + pow(1.0 - d, 9.0) * 0.8;
      light = 1.0 - exp(-light * vPower * power * (1.0 - 0.45 * vFar));
      gl_FragColor = vec4(vTint * light, light * 0.85);   // covers a little of what is behind, so many lights together stay colourful instead of white
    }`;
  const bulbs = new WeakMap();
  let hasLights = false;
  function lightUp(scene, glow, sky, on) {
    let light = bulbs.get(scene);
    if (!glow || !on) { if (light) light.visible = false; return; }
    if (!light) {
      const from = glow.material, wider = from.vertexShader.replace('view.xy += corner *', 'view.xy += wide * corner *');
      if (wider === from.vertexShader) return;   // another version of the mod
      const Mesh = baseClass(sky, 'isMesh'), Material = baseClass([].concat(sky.material)[0], 'isShaderMaterial');
      light = new Mesh(glow.geometry, new Material({
        uniforms: { time: from.uniforms.time, mode: from.uniforms.mode, ...lightUniforms },
        vertexShader: 'uniform float wide;\n' + wider, fragmentShader: LIGHT_FRAGMENT, transparent: true, depthWrite: false, side: 2,
        blending: 5, blendSrc: 201, blendDst: 205,   // own blending: one, one minus alpha
      }));
      light.name = 'northern_glow';
      light.frustumCulled = false;
      light.matrixAutoUpdate = false;
      light.renderOrder = 1;
      light.raycast = () => {};
      bulbs.set(scene, light);
    }
    light.geometry = glow.geometry;   // a new one after the map or the number of lights changes
    light.matrix.copy(glow.matrixWorld);
    light.matrixWorld.copy(glow.matrixWorld);
    if (light.parent !== scene) scene.add(light);
    light.visible = glow.visible;
  }

  // ---- Finding the game's sky ----
  // three.js announces every new scene through this hook. The Christmas mod uses it too, so pass everything on.
  const scenes = [], domes = new WeakMap(), covers = new WeakMap(), screens = new WeakMap();
  const previous = window.__THREE_DEVTOOLS__;
  window.__THREE_DEVTOOLS__ = {
    dispatchEvent(event) {
      try { if (previous && previous.dispatchEvent) previous.dispatchEvent(event); } catch (e) {}
      const scene = event && event.detail;
      if (scene && scene.isScene) scenes.push(new WeakRef(scene));
    },
  };
  function baseClass(object, flag) {
    for (let p = Object.getPrototypeOf(object); p; p = Object.getPrototypeOf(p)) {
      if (Object.prototype.hasOwnProperty.call(p, flag)) return p.constructor;
    }
    return object.constructor;
  }
  function makeDome(sky, fragmentShader, name, order) {
    const Geometry = baseClass(sky.geometry, 'isBufferGeometry'), Mesh = baseClass(sky, 'isMesh');
    const Attribute = baseClass(sky.geometry.attributes.position, 'isBufferAttribute');
    const Material = baseClass([].concat(sky.material)[0], 'isShaderMaterial');
    const position = [], index = [], AROUND = 32, UP = 12;
    for (let j = 0; j <= UP; j++) for (let i = 0; i <= AROUND; i++) {
      const a = (i / AROUND) * 6.28319, up = -0.35 + (j / UP) * (1.5708 + 0.35);
      position.push(Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up));
      if (i < AROUND && j < UP) {
        const k = j * (AROUND + 1) + i;
        index.push(k, k + 1, k + AROUND + 1, k + 1, k + AROUND + 2, k + AROUND + 1);
      }
    }
    const geometry = new Geometry();
    geometry.setAttribute('position', new Attribute(new Float32Array(position), 3));
    geometry.setIndex(new Attribute(new Uint32Array(index), 1));
    const dome = new Mesh(geometry, new Material({
      uniforms, vertexShader: VERTEX, fragmentShader, transparent: true, depthWrite: false, side: 2,
    }));
    dome.name = name;
    dome.frustumCulled = false;
    dome.renderOrder = order;
    dome.raycast = () => {};
    return dome;
  }

  // ---- Colours of the map and the fog for every sky. Fog distance is never touched. ----
  const WORLD = {
    'Black sky': [[0.34, 0.36, 0.42], [0.0005, 0.0005, 0.001], [0.002, 0.002, 0.003], [0.005, 0.005, 0.007]],
    'Blood moon': [[0.70, 0.22, 0.21], [0.012, 0.001, 0.002], [0.050, 0.005, 0.006], [0.095, 0.010, 0.009]],
    'Eclipse': [[0.46, 0.36, 0.44], [0.006, 0.004, 0.014], [0.040, 0.020, 0.040], [0.200, 0.070, 0.035]],
    'Galaxy': [[0.42, 0.38, 0.66], [0.004, 0.003, 0.018], [0.018, 0.009, 0.045], [0.030, 0.013, 0.065]],
    'Sunset': [[0.78, 0.47, 0.62], [0.030, 0.008, 0.090], [0.330, 0.045, 0.170], [0.700, 0.170, 0.090]],
    'Golden hour': [[1.00, 0.64, 0.36], [0.110, 0.090, 0.200], [0.700, 0.230, 0.080], [0.950, 0.390, 0.090]],
  };
  // The northern lights change the map only without the Christmas mod, which has its own night. The fog takes on a little of their colour.
  function worldColors(christmas) {
    if (saved.sky !== SKIES[0]) return WORLD[saved.sky];
    if (christmas) return null;
    const c = COLORS[saved.color][0];
    return [[0.40, 0.47, 0.70], [0.006, 0.010, 0.035],
      [0.018 + c[0] * 0.014, 0.028 + c[1] * 0.014, 0.068 + c[2] * 0.014], [0.030 + c[0] * 0.035, 0.045 + c[1] * 0.035, 0.095 + c[2] * 0.035]];
  }
  const COLOR_NAMES = ['colorMultiplier', 'skyHighCol', 'skyMidCol', 'skyLowCol'];
  // The colours are swapped in right before a scene is drawn and put back right after, so the game and the Christmas mod never notice.
  const worlds = new WeakMap();
  function colorScene(scene, materials, colors) {
    let world = worlds.get(scene);
    if (!world) {
      world = { materials: new Set(), colors: null, changed: [] };
      worlds.set(scene, world);
      const putBack = () => { for (const [c, r, g, b] of world.changed) { c.r = r; c.g = g; c.b = b; } world.changed.length = 0; };
      const before = scene.onBeforeRender, after = scene.onAfterRender;
      scene.onBeforeRender = function () {
        if (before) before.apply(this, arguments);
        putBack();
        if (!world.colors) return;
        const seen = new Set();   // materials can share one colour
        for (const u of world.materials) COLOR_NAMES.forEach((name, i) => {
          const c = u[name] && u[name].value;
          if (!c || !c.isColor || seen.has(c)) return;
          seen.add(c);
          world.changed.push([c, c.r, c.g, c.b]);
          [c.r, c.g, c.b] = world.colors[i];
        });
      };
      scene.onAfterRender = function () { putBack(); if (after) after.apply(this, arguments); };
    }
    world.materials = materials;
    world.colors = colors;
  }
  let waiting = false;   // the northern lights are on, but it is day in the Christmas mod
  function update() {
    uniforms.strength.value = saved.bright / 100;
    uniforms.stars.value = saved.stars ? 1 : 0;
    screenUniforms.amount.value = saved.amount / 100;
    uniforms.kind.value = SKIES.indexOf(saved.sky);
    const level = saved.lights / 100;
    lightUniforms.wide.value = 1.9 + level * 0.55;
    lightUniforms.power.value = 0.5 * Math.pow(level, 0.8);
    waiting = hasLights = false;
    let world = null;
    const hands = [];   // the bow and hands are drawn as a scene of their own
    for (let i = scenes.length - 1; i >= 0; i--) {
      const scene = scenes[i].deref();
      if (!scene) { scenes.splice(i, 1); continue; }
      let sky = null, stars = null, glow = null;
      const colored = new Set();
      scene.traverse((o) => {
        if (o.name === 'skydome' && o.isMesh) sky = o;
        else if (o.name === 'christmas_stars') stars = o;
        else if (o.name === 'christmas_glow') glow = o;
        for (const m of o.material ? [].concat(o.material) : []) if (m.uniforms && m.uniforms.colorMultiplier) colored.add(m.uniforms);
      });
      if (!sky) {
        if (scene.children.some((o) => o.name === 'FirstPersonObjContainer')) hands.push([scene, colored]);
        continue;
      }
      let dome = domes.get(scene), cover = covers.get(scene), screen = screens.get(scene);
      if (!dome) {
        dome = makeDome(sky, FRAGMENT, 'northern_lights', -0.6);       // before the Christmas mod's stars, clouds, moon and Santa
        cover = makeDome(sky, SKY_FRAGMENT, 'northern_sky', -0.35);    // after its clouds, before its Santa
        screen = makeScreen(sky);
        domes.set(scene, dome); covers.set(scene, cover); screens.set(scene, screen);
      }
      for (const o of [dome, cover, screen]) if (o.parent !== scene) scene.add(o);
      screen.visible = saved.screen !== 'Off';
      screenUniforms.mode.value = SCREENS.indexOf(saved.screen);
      // With the Christmas mod, its night mode (F3) decides when it is night. It may need a moment to decorate a new map.
      const christmas = stars || window.__christmasMod || document.getElementById('christmasButton');
      const dark = !!(christmas ? stars && stars.visible : saved.on), shown = saved.on && dark, lights = saved.sky === SKIES[0];
      dome.visible = shown && lights;
      cover.visible = shown && !lights;
      if (glow) hasLights = true;
      lightUp(scene, glow, sky, stars && stars.visible && saved.lights > 0);
      waiting = saved.on && !dark;
      screenUniforms.night.value = dark ? (!saved.on ? 1 : saved.sky === 'Sunset' ? 0.5 : saved.sky === 'Golden hour' ? 0.3 : 1) : 0;
      dome.material.blending = christmas ? 2 : 1;   // added to the sky, or the whole sky
      uniforms.alone.value = christmas ? 0 : 1;
      if (shown) world = worldColors(christmas);
      colorScene(scene, colored, shown ? world : null);
    }
    for (const [scene, colored] of hands) colorScene(scene, colored, world);
  }  setInterval(() => { try { update(); } catch (e) { console.warn('[Shader Pack]', e); } }, 400);
  (function frame() {
    requestAnimationFrame(frame);
    uniforms.time.value = (performance.now() / 1000) % 7000;
  })();

  // ---- Keys ----
  let note = null, hide = 0;
  function say(text) {
    if (!document.body) return;
    if (!note) {
      note = document.createElement('div');
      note.className = 'blueNight whiteBigText';
      note.style.cssText = 'position:fixed;left:50%;top:14%;transform:translateX(-50%);z-index:9999;pointer-events:none;color:#fff;font-size:26px;' +
        'text-shadow:0 2px 6px #000;transition:opacity .4s';
      document.body.append(note);
    }
    note.textContent = text;
    note.style.opacity = 1;
    clearTimeout(hide);
    hide = setTimeout(() => { note.style.opacity = 0; }, 2000);
  }
  // Applies the settings. Used by the keys and the window.
  function apply() {
    setColors();
    save();
    update();
    drawPanel();
  }

  // ---- Button in the main menu and settings window ----
  // They use the game's own classes: paper look, BlueNight font, light and dark mode. "Automatic" keeps all of that,
  // also when a Christmas menu theme changes it. The other looks set their own colours, on this window only.
  const paint = (bg, row, text, border, top, chosen, chosenText, scheme) => `--default-ui-bg-color: ${bg}; --secondary-ui-bg-color: ${row};
      --default-text-color: ${text}; --default-wrinkled-paper-border-color: ${border}; --default-wrinkled-paper-top-color-extra: ${top};
      --wrinkled-paper-color: ${bg}; --chosen: ${chosen}; --chosen-text: ${chosenText}; color-scheme: ${scheme};
      --icon-filter: ${scheme === 'dark' ? 'invert(100%)' : 'none'};`;
  const LOOK_COLORS = {
    light: paint('#ffffff', '#e1e1e1', '#000000', '#353535', '#e2e2e2', '#1f9d63', '#ffffff', 'light'),
    grey: paint('#454545', '#5d5d5d', '#ffffff', '#a5a5a5', '#606060', '#2fae74', '#ffffff', 'dark'),
    dark: paint('#15171c', '#262a33', '#eef2f8', '#4a5262', '#1f232b', '#22d39a', '#06130e', 'dark'),
    xmas: paint('#0d3324', '#1c5a42', '#fff6e0', '#f2c75c', '#071f16', '#f2c75c', '#3b1206', 'dark'),
  };
  const P = '#northernPanel#northernPanel';   // twice, so it wins against the menu themes
  const PANEL_CSS = `
    ${P} { left: 50%; top: 50%; right: auto; bottom: auto; margin: 0; transform: translate(-50%, -50%); z-index: 601; box-sizing: border-box;
      width: min(480px, 94vw); max-height: 92vh; padding: 24px 26px; display: flex; flex-direction: column;
      color: var(--default-text-color, #000); user-select: none; cursor: default; --chosen: #1f9d63; --chosen-text: #fff; }
    ${P}[hidden] { display: none; }
    ${P} h2 { margin: 0 0 6px; text-align: center; }
    ${P} .list { flex: 1; min-height: 0; overflow-y: auto; padding-right: 6px; font-size: 20px; }
    ${P} .part { margin: 12px 0 5px; font-size: 25px; }
    ${P} .row { display: flex; align-items: center; gap: 10px; min-height: 36px; margin-top: 5px; padding: 3px 12px; border-radius: 4px;
      background: var(--secondary-ui-bg-color, #e1e1e1); }
    ${P}.other[data-look=auto] .row { background: rgba(0, 0, 0, .22); }
    ${P} .row > span:first-child { flex: 1; line-height: 1; }
    ${P} .value { width: 62px; text-align: right; line-height: 1; }
    ${P} input[type=range] { width: 150px; margin: 0; }
    ${P} .choices, ${P} .buttons { display: flex; flex-wrap: wrap; gap: 6px; }
    ${P} .buttons { justify-content: center; margin-top: 14px; }
    ${P} button { min-width: 0; margin: 0; padding: 7px 13px; font-size: 19px; color: var(--default-text-color); }
    ${P} .choices button { flex: 1 1 auto; }
    ${P} button[aria-pressed=true] { background: var(--chosen) !important; color: var(--chosen-text) !important; border-radius: 4px; }
    ${P} .swatch { display: block; height: 7px; margin-top: 5px; border-radius: 4px; }
    ${P} .hint { font-size: 17px; }
    ${Object.entries(LOOK_COLORS).map(([look, colors]) => `${P}[data-look=${look}] { ${colors} background: var(--default-ui-bg-color) !important;
      background: paint(wrinkledPaper) !important; box-shadow: none !important; border-radius: 0 !important; color: var(--default-text-color) !important; }
    ${P}[data-look=${look}] :is(h2, .part) { color: ${look === 'xmas' ? '#ffd96f' : 'var(--default-text-color)'} !important; text-shadow: none !important; }
    ${P}[data-look=${look}] button:not([aria-pressed=true]) { --wrinkled-paper-color: ${look === 'xmas' ? '#b3202e' : 'var(--default-ui-bg-color)'};
      background: var(--wrinkled-paper-color) !important; background: paint(wrinkledPaper) !important; box-shadow: none !important; color: var(--default-text-color) !important; }`).join('\n')}
    ${P}[data-look=xmas] { background: linear-gradient(135deg, #1b5a41, #0a2c20) !important; border-radius: 10px !important;
      box-shadow: inset 0 0 0 3px #f2c75c, inset 0 0 0 7px #b3202e !important; }`;

  const css = (c) => `rgb(${c.map((x) => Math.round(Math.min(1, x) * 255)).join()})`;
  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    if (/wrinkledPaper/.test(className)) el.style.setProperty('--wrinkled-paper-seed', Math.floor(Math.random() * 99999) + 1);
    return el;
  };
  let panel = null, open = false;
  const redraw = [];   // one function for every control, shows the current setting

  function buildPanel() {
    const style = make('style', '', PANEL_CSS), list = make('div', 'list');
    panel = make('div', 'dialog blueNight wrinkledPaper');
    panel.id = 'northernPanel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Shaders');
    // Keep clicks and keys in the window, so the game does not react to them.
    for (const type of ['mousedown', 'mouseup', 'click', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'wheel', 'keyup', 'contextmenu']) {
      panel.addEventListener(type, (e) => e.stopPropagation());
    }
    const part = (text) => { const el = make('div', 'part', text); list.append(el); return el; };
    const choices = (key, options, paintButton) => {
      const box = make('div', 'choices');
      for (const [id, name] of options) {
        const b = make('button', 'dialog-button blueNight wrinkledPaper', name);
        b.type = 'button';
        if (paintButton) paintButton(b, id);
        b.onclick = () => { saved[key] = id; apply(); };
        redraw.push(() => b.setAttribute('aria-pressed', saved[key] === id));
        box.append(b);
      }
      list.append(box);
      return box;
    };
    const toggle = (key, text) => {
      const row = make('label', 'row'), input = make('input', 'dialog-checkbox-input wrinkledPaper');
      input.type = 'checkbox';
      input.onchange = () => { saved[key] = input.checked; apply(); };
      redraw.push(() => { input.checked = saved[key]; });
      row.append(make('span', '', text), input);
      list.append(row);
    };
    const slider = (key, text, min, max) => {
      const row = make('label', 'row'), input = make('input', 'dialog-range-input'), value = make('span', 'value');
      Object.assign(input, { type: 'range', min, max, step: 5 });
      input.oninput = () => { saved[key] = Number(input.value); apply(); };
      redraw.push(() => { input.value = saved[key]; value.textContent = saved[key] + '%'; });
      row.append(make('span', '', text), input, value);
      list.append(row);
      return row;
    };

    part('Screen shader (F9)');
    choices('screen', SCREENS.map((x) => [x, x]));
    slider('amount', 'Strength', 10, 100);
    part('Sky (Shift + F7)');
    choices('sky', SKIES.map((x) => [x, x]));
    toggle('on', 'Sky on (F7)');
    toggle('stars', 'Shooting stars');
    slider('bright', 'Brightness', 20, 200);
    const colorPart = [part('Colours (F8)')];
    colorPart.push(choices('color', NAMES.map((x) => [x, x]), (b, id) => {
      const bar = make('span', 'swatch');
      bar.style.background = `linear-gradient(90deg, ${COLORS[id].map(css).join()})`;
      b.append(bar);
    }));
    redraw.push(() => { for (const el of colorPart) el.style.display = saved.sky === SKIES[0] ? '' : 'none'; });   // only the northern lights have them
    const hint = make('div', 'row hint'), night = make('button', 'dialog-button blueNight wrinkledPaper', 'Make it night');
    night.type = 'button';
    // The Christmas mod's own key for night mode.
    night.onclick = () => { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F3' })); update(); drawPanel(); };
    hint.append(make('span', '', 'It is day in the Christmas mod. Skies only show at night.'), night);
    redraw.push(() => { hint.style.display = waiting ? '' : 'none'; });
    list.append(hint);
    const lights = [part('Christmas lights'), slider('lights', 'Extra glow at night', 0, 400)];
    redraw.push(() => { for (const el of lights) el.style.display = hasLights ? '' : 'none'; });
    part('Window look');
    choices('look', Object.entries(LOOKS));

    const buttons = make('div', 'buttons');
    for (const [text, action] of [['Reset', () => { Object.assign(saved, DEFAULTS); apply(); }], ['Close', () => setOpen(false)]]) {
      const b = make('button', 'dialog-button blueNight wrinkledPaper', text);
      b.type = 'button';
      b.onclick = action;
      buttons.append(b);
    }
    panel.append(style, make('h2', 'dialogTitle blueNight', 'Shader pack'), list, buttons);
    (document.getElementById('gameWrapper') || document.body).append(panel);
  }
  function drawPanel() {
    if (!document.body || (!panel && !open)) return;
    if (!panel) buildPanel();
    panel.hidden = !open;
    panel.dataset.look = saved.look;
    panel.classList.toggle('other', !!document.getElementById('ap11-x5'));   // the "Christmas UI" script by ocean man
    if (open) for (const draw of redraw) draw();
  }
  function setOpen(on) {
    open = on;
    if (on && document.pointerLockElement) document.exitPointerLock();
    drawPanel();
  }

  const MENU_ICON = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><path d='M5 40C9 20 17 14 25 21s14 9 20 0 10-13 14-11v24c-5-3-9 0-14 7s-13 8-20 2-13-6-20-3z'/><path d='M10 49h3v8h-3zM19 48h3v11h-3zM28 51h3v9h-3zM37 53h3v7h-3zM46 49h3v10h-3zM54 45h3v9h-3z'/><path d='M14 4l1.700 4.300L20 10l-4.300 1.700L14 16l-1.700-4.300L8 10l4.300-1.700z'/></svg>`;
  function addButton() {
    if (document.getElementById('northernButton')) return;
    const rows = [...document.querySelectorAll('.main-menu-button-container')];
    const before = document.getElementById('christmasButton') || rows.find((x) => /^shop/i.test(x.textContent.trim())) || rows[rows.length - 1];
    if (!before) return;
    const box = make('div', 'main-menu-button-container'), button = make('button', 'main-menu-button wrinkledPaper'), icon = make('div', 'buttonImage');
    box.id = 'northernButton';
    button.type = 'button';
    button.setAttribute('aria-label', 'Shaders');
    icon.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(MENU_ICON)}")`;
    icon.style.backgroundSize = '70%';
    button.append(icon);
    button.addEventListener('click', () => setOpen(!open));
    box.append(button, make('div', 'main-menu-button-text whiteBigText blueNight', 'Shaders'));
    before.after(box);
  }
  setInterval(() => { try { addButton(); if (open) drawPanel(); } catch (e) { console.warn('[Shader Pack]', e); } }, 1000);

  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.altKey || e.ctrlKey) return;
    if (e.code === 'Escape' && open) { e.stopImmediatePropagation(); setOpen(false); return; }
    if (e.code === TOGGLE_KEY && e.shiftKey) { saved.sky = SKIES[(SKIES.indexOf(saved.sky) + 1) % SKIES.length]; saved.on = true; }
    else if (e.code === TOGGLE_KEY) saved.on = !saved.on;
    else if (e.code === COLOR_KEY) saved.color = NAMES[(NAMES.indexOf(saved.color) + 1) % NAMES.length];
    else if (e.code === SCREEN_KEY) saved.screen = SCREENS[(SCREENS.indexOf(saved.screen) + 1) % SCREENS.length];
    else return;
    e.preventDefault();
    apply();
    say(e.code === TOGGLE_KEY ? 'Sky: ' + (saved.on ? saved.sky : 'off') : e.code === COLOR_KEY ? 'Northern lights: ' + saved.color : 'Screen shader: ' + saved.screen);
  }, true);
 const weatherOverrides = {
        'fogAmount': 0.0,
        'fogHeightAmount': 0.0,
        'fogHeightAmountMin': 0.0,
        'fogHeightAmountMax': 0.0,
        'fogHeightDistFalloff': 0.0,
        'lightning': 0.0,
        'cloudsHeight': -50.0,
        'skyHighCol': [1.0, 1.0, 1.0],
        'skyMidCol': [1.0, 1.0, 1.0],
        'skyLowCol': [1.0, 1.0, 1.0],
        'colorMultiplier': [1.0, 1.0, 1.0],
        'colorAdder': [0.0, 0.0, 0.0],
        'saturation': 1.0,
    };

})();
