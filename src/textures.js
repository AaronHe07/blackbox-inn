import * as THREE from './vendor/three.module.js';
import { rng } from './terrain.js';

function texture(seed, draw, repeat = true) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  draw(canvas.getContext('2d'), rng(seed), 256);
  const result = new THREE.CanvasTexture(canvas);
  result.colorSpace = THREE.SRGBColorSpace;
  if (repeat) result.wrapS = result.wrapT = THREE.RepeatWrapping;
  result.anisotropy = 4;
  return result;
}
export function makeTextures() {
  return {
    snow: texture(4262, (c, r, s) => {
      c.fillStyle = '#f8fafb'; c.fillRect(0, 0, s, s);
      for (let i = 0; i < 130; i++) {
        const x = r() * s, y = r() * s, w = 4 + r() * 15;
        for (const dx of [-s, 0, s]) for (const dy of [-s, 0, s]) {
          if (x + dx < -w || x + dx > s + w || y + dy < -w || y + dy > s + w) continue;
          const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, w);
          g.addColorStop(0, '#a7b7c433'); g.addColorStop(1, '#a7b7c400'); c.fillStyle = g; c.fillRect(x + dx - w, y + dy - w, w * 2, w * 2);
        }
      }
      for (let i = 0; i < 3200; i++) {
        c.fillStyle = r() < 0.53 ? '#ffffff8c' : '#9aafbd35';
        c.fillRect(r() * s, r() * s, .6 + r() * 1.1, .5 + r() * .8);
      }
      for (let i = 0; i < 94; i++) {
        const x = r() * s, y = r() * s, length = 3 + r() * 9;
        c.strokeStyle = i % 2 ? '#d1dce547' : '#ffffff81'; c.lineWidth = .6;
        c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + length * .52, y - 1, x + length, y + length * .22); c.stroke();
      }
    }),
    wood: texture(78236, (c, r, s) => {
      for (let p = 0; p < 8; p++) {
        const level = 163 + Math.round(r() * 44), y = p * 32;
        c.fillStyle = `rgb(${level},${level - 13},${level - 28})`; c.fillRect(0, y, s, 32);
        c.fillStyle = '#3c261b9c'; c.fillRect(0, y, s, 2);
        c.fillStyle = '#f5dbc080'; c.fillRect(0, y + 2, s, 1);
        for (let n = 0; n < 43; n++) {
          const base = y + 2 + r() * 28; c.strokeStyle = r() < 0.55 ? '#49342741' : '#ffe9cb64'; c.lineWidth = 0.4 + r() * 0.8;
          c.beginPath(); c.moveTo(0, base); c.bezierCurveTo(80, base + r() * 5, 180, base - r() * 5, s, base); c.stroke();
        }
        const x = 17 + r() * 222, at = y + 9 + r() * 14;
        for (let k = 1; k < 4; k++) { c.strokeStyle = '#553b2a66'; c.beginPath(); c.ellipse(x, at, k * 4, k * 1.8, 0.05, 0, Math.PI * 2); c.stroke(); }
      }
    }),
    stone: texture(9371, (c, r, s) => {
      c.fillStyle = '#636c74'; c.fillRect(0, 0, s, s);
      for (let j = 0; j < 8; j++) {
        const y = j * 32, shift = (j % 2) * 32;
        for (let i = 0; i < 4; i++) {
          const x = i * 64 + shift, v = 139 + Math.round(r() * 66);
          for (const ox of [0, -s]) {
            if (x + ox < -63) continue;
            const a = x + ox; c.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
            c.beginPath(); c.moveTo(a + 3, y + 6); c.lineTo(a + 13, y + 2); c.lineTo(a + 59, y + 4); c.lineTo(a + 63, y + 13); c.lineTo(a + 56, y + 30); c.lineTo(a + 8, y + 29); c.closePath(); c.fill();
            c.strokeStyle = '#e5edf350'; c.lineWidth = 1.8;
            c.beginPath(); c.moveTo(a + 5, y + 9); c.lineTo(a + 13, y + 4); c.lineTo(a + 56, y + 6); c.stroke();
            c.strokeStyle = '#303b466e'; c.lineWidth = 1.4;
            c.beginPath(); c.moveTo(a + 10, y + 28); c.lineTo(a + 55, y + 29); c.lineTo(a + 62, y + 14); c.stroke();
          }
        }
      }
      for (let i = 0; i < 3700; i++) { c.fillStyle = r() < 0.5 ? '#ffffff2e' : '#28323c36'; c.fillRect(s * r(), s * r(), 1 + r() * 3, 1 + r() * 2); }
    }),
    ice: texture(629473, (c, r, s) => {
      const g = c.createRadialGradient(114, 112, 6, 124, 124, 183); g.addColorStop(0, '#7eacbf'); g.addColorStop(0.63, '#a6cbd5'); g.addColorStop(1, '#d6e0e1'); c.fillStyle = g; c.fillRect(0, 0, s, s);
      for (let i = 0; i < 440; i++) { c.fillStyle = r() < 0.5 ? '#e5f8fb2d' : '#53758c21'; c.fillRect(r() * s, r() * s, 1 + r() * 7, 0.5 + r() * 2); }
      for (let j = 0; j < 17; j++) {
        let x = r() * s, y = r() * s; const heading = r() * Math.PI * 2; const points = [[x, y]];
        for (let i = 0; i < 8; i++) { const a = heading + (r() - 0.5) * 1.5, l = 3 + r() * 18; x += Math.cos(a) * l; y += Math.sin(a) * l; points.push([x, y]); }
        for (const [offset, color, width] of [[0, '#55798d73', 1.3], [1, '#effcfc94', 0.6]]) {
          c.strokeStyle = color; c.lineWidth = width; c.beginPath(); points.forEach(([px, py], i) => i ? c.lineTo(px + offset, py) : c.moveTo(px + offset, py)); c.stroke();
        }
      }
    }, false),
  };
}
