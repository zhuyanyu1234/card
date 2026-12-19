/**
 * WebAudio 音效合成（出牌/炸弹/王炸/胜负等）与首次交互解锁。
 */
import { storage } from "./dom-cache.js";
import { randomFloats } from "./identity.js";
import { randomFloat } from "../core/utils.js";

export var audioState = { ctx: null, muted: storage.get("ddz_mute") === "1" };

export function getAudioContext() {
  if (!audioState.ctx)
    try {
      audioState.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return null;
    }
  return (
    audioState.ctx.state === "suspended" && audioState.ctx.resume(),
    audioState.ctx
  );
}

export function playTone(
  e,
  {
    freq: t = 440,
    dur: u = 0.15,
    type: n = "sine",
    vol: a = 0.2,
    delay: i = 0,
    slide: l = 0,
  },
) {
  let s = e.currentTime + i,
    o = e.createOscillator(),
    p = e.createGain();
  ((o.type = n),
    o.frequency.setValueAtTime(t, s),
    l && o.frequency.exponentialRampToValueAtTime(Math.max(30, t + l), s + u),
    p.gain.setValueAtTime(a, s),
    p.gain.exponentialRampToValueAtTime(1e-3, s + u),
    o.connect(p).connect(e.destination),
    o.start(s),
    o.stop(s + u + 0.05));
}

export function playNoise(
  e,
  { dur: t = 0.4, vol: u = 0.4, freq: n = 500, delay: a = 0 },
) {
  let i = e.currentTime + a,
    l = Math.floor(e.sampleRate * t),
    s = e.createBuffer(1, l, e.sampleRate),
    o = s.getChannelData(0),
    p = randomFloats(l);
  for (let F = 0; F < l; F++) o[F] = (p[F] * 2 - 1) * (1 - F / l);
  let m = e.createBufferSource();
  m.buffer = s;
  let h = e.createBiquadFilter();
  ((h.type = "lowpass"), (h.frequency.value = n));
  let f = e.createGain();
  ((f.gain.value = u),
    m.connect(h).connect(f).connect(e.destination),
    m.start(i));
}

export function playSfx(e) {
  if (audioState.muted) return;
  let t = getAudioContext();
  if (t)
    try {
      switch (e) {
        case "play":
          playTone(t, {
            freq: 660,
            dur: 0.08,
            type: "triangle",
            vol: 0.15,
            slide: 220,
          });
          break;
        case "pass":
          playTone(t, { freq: 300, dur: 0.1, vol: 0.1 });
          break;
        case "call":
          (playTone(t, { freq: 520, dur: 0.12, vol: 0.15 }),
            playTone(t, { freq: 780, dur: 0.14, vol: 0.15, delay: 0.1 }));
          break;
        case "grab":
          (playTone(t, { freq: 620, dur: 0.1, type: "square", vol: 0.12 }),
            playTone(t, {
              freq: 930,
              dur: 0.12,
              type: "square",
              vol: 0.12,
              delay: 0.09,
            }));
          break;
        case "double":
          (playTone(t, { freq: 400, dur: 0.1, type: "sawtooth", vol: 0.14 }),
            playTone(t, {
              freq: 800,
              dur: 0.16,
              type: "sawtooth",
              vol: 0.14,
              delay: 0.08,
            }));
          break;
        case "ming":
          [784, 1047, 1319].forEach((u, n) =>
            playTone(t, {
              freq: u,
              dur: 0.16,
              type: "triangle",
              vol: 0.13,
              delay: n * 0.08,
            }),
          );
          break;
        case "bomb":
          (playNoise(t, { dur: 0.5, vol: 0.5, freq: 400 }),
            playTone(t, { freq: 90, dur: 0.4, vol: 0.4, slide: -50 }));
          break;
        case "rocket":
          (playNoise(t, { dur: 0.7, vol: 0.6, freq: 600 }),
            playTone(t, { freq: 60, dur: 0.6, vol: 0.5, slide: -30 }),
            playTone(t, {
              freq: 1200,
              dur: 0.5,
              type: "sawtooth",
              vol: 0.12,
              slide: -900,
              delay: 0.05,
            }));
          break;
        case "win":
          [523, 659, 784, 1047].forEach((u, n) =>
            playTone(t, { freq: u, dur: 0.18, vol: 0.18, delay: n * 0.12 }),
          );
          break;
        case "lose":
          [440, 349, 262].forEach((u, n) =>
            playTone(t, { freq: u, dur: 0.25, vol: 0.16, delay: n * 0.16 }),
          );
          break;
        case "spring":
          [784, 988, 1175, 1568].forEach((u, n) =>
            playTone(t, {
              freq: u,
              dur: 0.2,
              type: "triangle",
              vol: 0.12,
              delay: n * 0.09,
            }),
          );
          break;
        case "msg":
          playTone(t, { freq: 880, dur: 0.07, vol: 0.1 });
          break;
        case "deal": {
          let u = t.createBuffer(
              1,
              Math.floor(t.sampleRate * 0.05),
              t.sampleRate,
            ),
            n = u.getChannelData(0),
            a = randomFloats(n.length);
          for (let o = 0; o < n.length; o++)
            n[o] = (a[o] * 2 - 1) * (1 - o / n.length) ** 2;
          let i = t.createBufferSource();
          i.buffer = u;
          let l = t.createBiquadFilter();
          ((l.type = "bandpass"),
            (l.frequency.value = 1700 + randomFloat() * 700),
            (l.Q.value = 1.1));
          let s = t.createGain();
          ((s.gain.value = 0.3),
            i.connect(l).connect(s).connect(t.destination),
            i.start());
          break;
        }
        case "coin":
          (playTone(t, { freq: 988, dur: 0.08, vol: 0.12 }),
            playTone(t, { freq: 1319, dur: 0.1, vol: 0.12, delay: 0.07 }));
          break;
      }
    } catch (u) {
      audioState.warned ||
        ((audioState.warned = true),
        console.warn(
          "[sfx] \u97F3\u6548\u5F02\u5E38\u5DF2\u5FFD\u7565\uFF08\u4E0D\u5F71\u54CD\u5BF9\u5C40\uFF09:",
          (u && u.message) || u,
        ));
    }
}

(function () {
  let e = false,
    t = () => {
      if (e) return;
      e = true;
      let u = getAudioContext();
      u && u.state === "suspended" && u.resume().catch(() => {});
    };
  (window.addEventListener("pointerdown", t, { once: true }),
    window.addEventListener("touchstart", t, { once: true, passive: true }),
    window.addEventListener("keydown", t, { once: true }));
})();
