// ==========================================================
// confetti.js — lightweight canvas confetti burst
// ==========================================================
import { prefersReducedMotion } from '../core/utils.js';

const COLORS = ['#5b4bc4', '#8270dc', '#b9a9ff', '#e3b23c', '#f2a7c3', '#2a2563'];
const SAKURA = ['#f2a7c3', '#f7c6d9', '#ffdde8', '#e8799f', '#fff1f5', '#f9b4cb'];
let canvas, ctx, particles = [], raf = null;

function setup() {
  canvas = document.getElementById('confetti');
  ctx = canvas.getContext('2d');
  const resize = () => {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = innerWidth * dpr;
    canvas.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  addEventListener('resize', resize);
}

/**
 * confetti({ x, y, count, spread, power })
 * x / y in viewport pixels (defaults to screen center-top)
 * sakura: true → กลีบซากุระสีชมพู ร่วงช้า ๆ พลิ้ว ๆ
 */
export function confetti({ x = innerWidth / 2, y = innerHeight / 3, count = 40, spread = Math.PI * 2, power = 9, sakura = false } = {}) {
  if (prefersReducedMotion()) return;
  if (!canvas) setup();
  for (let i = 0; i < count; i++) {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * spread;
    const speed = power * (0.45 + Math.random() * 0.75);
    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      w: 5 + Math.random() * 6,
      h: 3 + Math.random() * 5,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.35,
      color: (sakura ? SAKURA : COLORS)[(Math.random() * (sakura ? SAKURA : COLORS).length) | 0],
      life: 0,
      max: (sakura ? 110 : 70) + Math.random() * 50,
      round: !sakura && Math.random() < 0.3,
      petal: sakura,
      sway: Math.random() * Math.PI * 2,
    });
  }
  if (!raf) raf = requestAnimationFrame(tick);
}

export function celebrate() {
  confetti({ x: innerWidth * 0.25, y: innerHeight * 0.55, count: 70, spread: Math.PI / 1.6, power: 15 });
  confetti({ x: innerWidth * 0.75, y: innerHeight * 0.55, count: 70, spread: Math.PI / 1.6, power: 15 });
}

function tick() {
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  particles = particles.filter((p) => p.life < p.max);
  for (const p of particles) {
    p.life++;
    if (p.petal) {
      // กลีบซากุระ: ตกช้า แกว่งซ้ายขวา
      p.vy += 0.09;
      p.vx *= 0.96;
      p.vy *= 0.955;
      p.sway += 0.08;
      p.x += Math.sin(p.sway) * 0.9;
    } else {
      p.vy += 0.28;
      p.vx *= 0.985;
      p.vy *= 0.985;
    }
    p.x += p.vx;
    p.y += p.vy;
    p.r += p.vr;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - p.life / p.max);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.r);
    ctx.fillStyle = p.color;
    if (p.petal) {
      ctx.scale(1, Math.abs(Math.cos(p.sway * 0.7)) * 0.7 + 0.3); // พลิกกลีบ
      ctx.beginPath();
      ctx.moveTo(0, -p.w * 0.75);
      ctx.bezierCurveTo(p.w * 0.85, -p.w * 0.5, p.w * 0.55, p.w * 0.6, 0, p.w * 0.75);
      ctx.bezierCurveTo(-p.w * 0.55, p.w * 0.6, -p.w * 0.85, -p.w * 0.5, 0, -p.w * 0.75);
      ctx.fill();
    } else if (p.round) {
      ctx.beginPath();
      ctx.arc(0, 0, p.w / 2.4, 0, Math.PI * 2);
      ctx.fill();
    } else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    ctx.restore();
  }
  raf = particles.length ? requestAnimationFrame(tick) : null;
  if (!raf) ctx.clearRect(0, 0, innerWidth, innerHeight);
}
