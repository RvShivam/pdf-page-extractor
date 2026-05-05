/**
 * generate-icons.js — PDF Page Selector
 *
 * Generates the 4 required extension icons using Node.js + canvas.
 * Run once: node generate-icons.js
 * Output: icons/icon{16,32,48,128}.png
 *
 * Install dependency first: npm install canvas
 */

const { createCanvas } = require('canvas');
const fs = require('fs');
const path = require('path');

const SIZES = [16, 32, 48, 128];
const OUT_DIR = path.join(__dirname, 'icons');

if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR);

SIZES.forEach(size => {
  const canvas = createCanvas(size, size);
  const ctx    = canvas.getContext('2d');

  const r = size * 0.1; // corner radius

  // Background — rounded rect, primary blue
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.lineTo(size - r, 0);
  ctx.quadraticCurveTo(size, 0, size, r);
  ctx.lineTo(size, size - r);
  ctx.quadraticCurveTo(size, size, size - r, size);
  ctx.lineTo(r, size);
  ctx.quadraticCurveTo(0, size, 0, size - r);
  ctx.lineTo(0, r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.closePath();
  ctx.fillStyle = '#4a90e2';
  ctx.fill();

  // Page body (white rectangle)
  const pw = size * 0.50;
  const ph = size * 0.62;
  const px = (size - pw) / 2;
  const py = (size - ph) / 2 - size * 0.04;
  const pr = size * 0.04;

  ctx.beginPath();
  ctx.moveTo(px + pr, py);
  ctx.lineTo(px + pw - pr, py);
  ctx.quadraticCurveTo(px + pw, py, px + pw, py + pr);
  ctx.lineTo(px + pw, py + ph - pr);
  ctx.quadraticCurveTo(px + pw, py + ph, px + pw - pr, py + ph);
  ctx.lineTo(px + pr, py + ph);
  ctx.quadraticCurveTo(px, py + ph, px, py + ph - pr);
  ctx.lineTo(px, py + pr);
  ctx.quadraticCurveTo(px, py, px + pr, py);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // Lines inside the page (representing text / content)
  if (size >= 32) {
    const lineW   = pw * 0.60;
    const lineH   = Math.max(1, size * 0.04);
    const lineX   = px + pw * 0.18;
    const lineGap = ph * 0.18;
    const startY  = py + ph * 0.25;
    const lines   = size >= 48 ? 4 : 3;

    ctx.fillStyle = '#4a90e2';
    for (let i = 0; i < lines; i++) {
      // Last line is shorter to look natural
      const w = i === lines - 1 ? lineW * 0.65 : lineW;
      ctx.fillRect(lineX, startY + i * lineGap, w, lineH);
    }
  }

  // Small arrow overlay (bottom-right of page) for larger sizes
  if (size >= 48) {
    const ax = px + pw * 0.62;
    const ay = py + ph * 0.62;
    const as = size * 0.22;

    // Circle backdrop
    ctx.beginPath();
    ctx.arc(ax, ay, as * 0.62, 0, Math.PI * 2);
    ctx.fillStyle = '#28a745';
    ctx.fill();

    // Down arrow
    ctx.fillStyle = '#ffffff';
    const aw = as * 0.45;
    const ah = as * 0.30;
    const arrowX = ax - aw / 2;
    const arrowY = ay - ah * 0.7;
    ctx.fillRect(arrowX + aw * 0.35, arrowY, aw * 0.30, ah * 1.1);
    ctx.beginPath();
    ctx.moveTo(ax - aw * 0.5, arrowY + ah * 0.75);
    ctx.lineTo(ax + aw * 0.5, arrowY + ah * 0.75);
    ctx.lineTo(ax, arrowY + ah * 1.5);
    ctx.closePath();
    ctx.fill();
  }

  const buffer   = canvas.toBuffer('image/png');
  const outPath  = path.join(OUT_DIR, `icon${size}.png`);
  fs.writeFileSync(outPath, buffer);
  console.log(`✓  icons/icon${size}.png  (${buffer.length} bytes)`);
});

console.log('\nAll icons generated successfully.');
