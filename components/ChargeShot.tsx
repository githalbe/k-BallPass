'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';

/* ---------------------------------------------------------------
   K-차지샷: 누르고 있는 동안 힘이 차고(끝까지 가면 다시 내려온다),
   떼는 순간 그 힘으로 공을 쏜다. 공은 중력을 받아 포물선으로 날아간다.
   화면 좌표는 960×540 논리 좌표로 계산하고 캔버스 크기에 맞춰 늘린다.
   --------------------------------------------------------------- */

const W = 960;
const H = 540;
const GROUND = 480;
const LX = 112; // 발사대 회전축
const LY = GROUND - 30;
const BARREL = 56;
const BALL_R = 11;
const GRAVITY = 980;
const V_MIN = 260;
const V_MAX = 1060;
const CHARGE_PERIOD = 1.7; // 0 → 100% → 0 한 번 왕복하는 데 걸리는 초
const TOTAL_BALLS = 10;
const ANGLE_MIN = 10;
const ANGLE_MAX = 80;
const SETTLE_SEC = 1.0;
const BEST_KEY = 'kchargeshot.best';

type Phase = 'aim' | 'charging' | 'flying' | 'settle' | 'over';

interface Vec { x: number; y: number }
interface Ball extends Vec { vx: number; vy: number }
interface Target extends Vec { r: number }
interface Particle extends Vec { vx: number; vy: number; life: number; max: number; color: string; size: number }
interface Popup extends Vec { text: string; sub: string; color: string; life: number }

interface GameState {
  phase: Phase;
  angle: number;
  power: number;
  chargeStart: number;
  ball: Ball | null;
  stuck: Vec | null;
  trail: Vec[];
  lastTrail: Vec[];
  target: Target;
  wind: number;
  settleUntil: number;
  lastHit: boolean;
  particles: Particle[];
  popups: Popup[];
  score: number;
  balls: number;
  streak: number;
  hits: number;
  shots: number;
  best: number;
}

interface Hud { score: number; balls: number; streak: number; best: number; over: boolean; newBest: boolean }

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
// 힘 0 → 청록, 0.5 → 라임, 0.7 → 호박, 1 → 장미
const powerColor = (p: number, a = 1) => `hsla(${190 - p * 200}, 90%, 58%, ${a})`;

function makeTarget(hits: number): Target {
  return { x: rand(520, 880), y: rand(GROUND - 330, GROUND - 95), r: Math.max(28, 50 - hits * 1.6) };
}

function makeWind(hits: number) {
  if (hits < 3) return 0;
  const strength = Math.min(170, 40 + hits * 14);
  return Math.round(rand(-1, 1) * strength);
}

function freshState(best: number): GameState {
  return {
    phase: 'aim', angle: 42, power: 0, chargeStart: 0,
    ball: null, stuck: null, trail: [], lastTrail: [],
    target: makeTarget(0), wind: 0, settleUntil: 0, lastHit: false,
    particles: [], popups: [],
    score: 0, balls: TOTAL_BALLS, streak: 0, hits: 0, shots: 0, best,
  };
}

const now = () => performance.now() / 1000;

export default function ChargeShot() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const logoRef = useRef<HTMLSpanElement>(null);
  const st = useRef<GameState>(freshState(0));
  const fontRef = useRef('sans-serif');
  const fsRef = useRef(1); // 좁은 화면에서 캔버스 글자를 키우는 배율
  const [hud, setHud] = useState<Hud>({ score: 0, balls: TOTAL_BALLS, streak: 0, best: 0, over: false, newBest: false });
  const [charging, setCharging] = useState(false);

  const syncHud = useCallback((newBest = false) => {
    const s = st.current;
    setHud({ score: s.score, balls: s.balls, streak: s.streak, best: s.best, over: s.phase === 'over', newBest });
  }, []);

  /* ---------- 조작 ---------- */

  const startCharge = useCallback(() => {
    const s = st.current;
    if (s.phase !== 'aim') return;
    s.phase = 'charging';
    s.chargeStart = now();
    s.power = 0;
    setCharging(true);
  }, []);

  const release = useCallback(() => {
    const s = st.current;
    if (s.phase !== 'charging') return;
    setCharging(false);
    const rad = (s.angle * Math.PI) / 180;
    const v = V_MIN + s.power * (V_MAX - V_MIN);
    s.ball = {
      x: LX + Math.cos(rad) * BARREL,
      y: LY - Math.sin(rad) * BARREL,
      vx: Math.cos(rad) * v,
      vy: -Math.sin(rad) * v,
    };
    s.trail = [];
    s.stuck = null;
    s.balls -= 1;
    s.shots += 1;
    s.phase = 'flying';
    // 발사 불꽃
    for (let i = 0; i < 14; i++) {
      const a = rad + rand(-0.5, 0.5);
      const sp = rand(80, 260);
      s.particles.push({ x: s.ball.x, y: s.ball.y, vx: Math.cos(a) * sp, vy: -Math.sin(a) * sp, life: 0, max: rand(0.25, 0.5), color: powerColor(s.power), size: rand(2, 4) });
    }
    syncHud();
  }, [syncHud]);

  const cancelCharge = useCallback(() => {
    const s = st.current;
    if (s.phase !== 'charging') return;
    s.phase = 'aim';
    s.power = 0;
    setCharging(false);
  }, []);

  const nudgeAngle = useCallback((d: number) => {
    const s = st.current;
    s.angle = clamp(s.angle + d, ANGLE_MIN, ANGLE_MAX);
  }, []);

  const restart = useCallback(() => {
    st.current = freshState(st.current.best);
    setCharging(false);
    syncHud();
  }, [syncHud]);

  /* ---------- 결과 처리 ---------- */

  const finishShot = useCallback((hit: boolean) => {
    const s = st.current;
    s.lastTrail = s.trail.slice();
    s.lastHit = hit;
    s.phase = 'settle';
    s.settleUntil = now() + SETTLE_SEC;
    syncHud();
  }, [syncHud]);

  const burst = (x: number, y: number, colors: string[], n: number, speed: number) => {
    const s = st.current;
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(speed * 0.3, speed);
      s.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: rand(0.4, 0.9), color: colors[i % colors.length], size: rand(2, 4.5) });
    }
  };

  const onHit = useCallback((yc: number, dy: number) => {
    const s = st.current;
    const t = s.target;
    let base = 20, label = 'GOOD', ko = '좋아요', color = '#22D3EE';
    if (dy <= t.r * 0.33 + 3) { base = 100; label = 'PERFECT'; ko = '정중앙!'; color = '#FACC15'; }
    else if (dy <= t.r * 0.66) { base = 50; label = 'GREAT'; ko = '훌륭해요'; color = '#A3E635'; }
    s.streak += 1;
    s.hits += 1;
    const bonus = (s.streak - 1) * 10;
    s.score += base + bonus;
    s.stuck = { x: t.x - 3, y: yc };
    s.ball = null;
    s.popups.push({ x: t.x, y: t.y - t.r - 18, text: `${label} +${base + bonus}`, sub: bonus ? `${ko} · ${s.streak}연속 보너스 +${bonus}` : ko, color, life: 0 });
    burst(t.x, yc, [color, '#EEF2FA', '#F43F5E'], base === 100 ? 46 : 28, base === 100 ? 420 : 300);
    finishShot(true);
  }, [finishShot]);

  const onMiss = useCallback((x: number, y: number, text: string, sub: string) => {
    const s = st.current;
    s.streak = 0;
    s.ball = null;
    s.popups.push({ x: clamp(x, 120, W - 120), y: clamp(y - 30, 80, GROUND - 40), text, sub, color: '#F43F5E', life: 0 });
    burst(clamp(x, 0, W), clamp(y, 0, GROUND), ['#6D7894', '#AAB4CB'], 16, 180);
    finishShot(false);
  }, [finishShot]);

  const nextBall = useCallback(() => {
    const s = st.current;
    s.stuck = null;
    if (s.balls <= 0) {
      s.phase = 'over';
      let newBest = false;
      if (s.score > s.best) {
        s.best = s.score;
        newBest = true;
        try { localStorage.setItem(BEST_KEY, String(s.best)); } catch { /* 저장 못 해도 게임은 계속 */ }
      }
      syncHud(newBest);
      return;
    }
    if (s.lastHit) {
      s.target = makeTarget(s.hits);
      s.wind = makeWind(s.hits);
      s.lastTrail = [];
    }
    s.phase = 'aim';
    s.power = 0;
    syncHud();
  }, [syncHud]);

  /* ---------- 한 프레임 진행 ---------- */

  const step = useCallback((dt: number) => {
    const s = st.current;
    const t = now();

    if (s.phase === 'charging') {
      const half = CHARGE_PERIOD / 2;
      const k = (t - s.chargeStart) % CHARGE_PERIOD;
      s.power = k < half ? k / half : 2 - k / half;
    }

    if (s.phase === 'flying' && s.ball) {
      const b = s.ball;
      const px = b.x, py = b.y;
      b.vx += s.wind * dt;
      b.vy += GRAVITY * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      s.trail.push({ x: b.x, y: b.y });
      if (s.trail.length > 240) s.trail.shift();

      const tg = s.target;
      if (px !== b.x && (px - tg.x) * (b.x - tg.x) <= 0) {
        const k = (tg.x - px) / (b.x - px);
        const yc = py + (b.y - py) * k;
        const dy = Math.abs(yc - tg.y);
        if (dy <= tg.r + BALL_R * 0.5) onHit(yc, dy);
        else if (yc > tg.y + tg.r && yc < GROUND) onMiss(tg.x, yc, 'MISS', '아깝다! 받침대에 맞았어요');
      }
      if (s.phase === 'flying' && s.ball) {
        if (b.y + BALL_R >= GROUND) onMiss(b.x, GROUND, 'MISS', b.x < tg.x ? '조금 더 세게!' : '너무 멀리 갔어요');
        else if (b.x > W + 80 || b.x < -80) onMiss(b.x, b.y, 'OUT', '화면 밖으로 나갔어요');
      }
    }

    if (s.phase === 'settle' && t >= s.settleUntil) nextBall();

    for (const p of s.particles) {
      p.life += dt;
      p.vy += 500 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    s.particles = s.particles.filter((p) => p.life < p.max);
    for (const p of s.popups) { p.life += dt; p.y -= 28 * dt; }
    s.popups = s.popups.filter((p) => p.life < 1.4);

    // 로고도 지금 힘만큼 차오른다
    const logo = logoRef.current;
    if (logo) {
      const live = s.phase === 'charging' || s.phase === 'flying' || s.phase === 'settle';
      logo.dataset.live = String(live);
      if (live) logo.style.setProperty('--fill', s.power.toFixed(3));
      else logo.style.removeProperty('--fill');
    }
  }, [nextBall, onHit, onMiss]);

  /* ---------- 그리기 ---------- */

  const draw = useCallback((ctx: CanvasRenderingContext2D) => {
    const s = st.current;
    const font = fontRef.current;
    const fs = fsRef.current;
    const t = now();

    // 하늘
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND);
    sky.addColorStop(0, '#0A1022');
    sky.addColorStop(1, '#121B33');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // 격자
    ctx.strokeStyle = 'rgba(170,180,203,0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 48) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, GROUND); }
    for (let y = GROUND; y >= 0; y -= 48) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
    ctx.stroke();

    // 땅
    const gr = ctx.createLinearGradient(0, GROUND, 0, H);
    gr.addColorStop(0, '#1A2540');
    gr.addColorStop(1, '#0B1020');
    ctx.fillStyle = gr;
    ctx.fillRect(0, GROUND, W, H - GROUND);
    ctx.fillStyle = 'rgba(34,211,238,0.55)';
    ctx.fillRect(0, GROUND, W, 2);
    // 거리 눈금
    ctx.fillStyle = 'rgba(170,180,203,0.45)';
    ctx.font = `500 ${11 * fs}px ${font}`;
    ctx.textAlign = 'center';
    for (let x = LX + 100, m = 10; x < W; x += 100, m += 10) {
      ctx.fillRect(x, GROUND + 2, 1, 8);
      ctx.fillText(`${m}m`, x, GROUND + 24);
    }

    // 바람
    if (s.wind !== 0) {
      const dir = Math.sign(s.wind);
      const cx = W / 2, cy = 34;
      ctx.fillStyle = 'rgba(238,242,250,0.85)';
      ctx.font = `600 ${13 * fs}px ${font}`;
      ctx.textAlign = 'center';
      ctx.fillText(`바람 WIND ${(Math.abs(s.wind) / 50).toFixed(1)}`, cx, cy - 10);
      const len = 30 + Math.abs(s.wind) * 0.4;
      const off = ((t * 60) % 16) * dir;
      ctx.strokeStyle = 'rgba(34,211,238,0.9)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cx - (len / 2) * dir + off * 0.2, cy + 6);
      ctx.lineTo(cx + (len / 2) * dir + off * 0.2, cy + 6);
      ctx.lineTo(cx + (len / 2 - 8) * dir + off * 0.2, cy);
      ctx.moveTo(cx + (len / 2) * dir + off * 0.2, cy + 6);
      ctx.lineTo(cx + (len / 2 - 8) * dir + off * 0.2, cy + 12);
      ctx.stroke();
    }

    // 지난 궤적(희미하게)
    if (s.lastTrail.length > 1 && s.phase !== 'flying') {
      ctx.fillStyle = 'rgba(170,180,203,0.22)';
      for (let i = 0; i < s.lastTrail.length; i += 3) {
        const p = s.lastTrail[i];
        ctx.beginPath(); ctx.arc(p.x, p.y, 2, 0, Math.PI * 2); ctx.fill();
      }
    }

    // 과녁: 받침대 + 살짝 비스듬한 원판
    const tg = s.target;
    ctx.fillStyle = '#2A3656';
    ctx.fillRect(tg.x - 3, tg.y + tg.r - 4, 6, GROUND - (tg.y + tg.r - 4));
    ctx.fillRect(tg.x - 16, GROUND - 5, 32, 5);
    const rings: [number, string][] = [[1, '#EEF2FA'], [0.8, '#F43F5E'], [0.62, '#EEF2FA'], [0.44, '#F43F5E'], [0.26, '#FACC15']];
    ctx.save();
    ctx.shadowColor = 'rgba(244,63,94,0.45)';
    ctx.shadowBlur = 18;
    for (const [k, c] of rings) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.ellipse(tg.x, tg.y, tg.r * k * 0.38, tg.r * k, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(170,180,203,0.7)';
    ctx.font = `500 ${11 * fs}px ${font}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round((tg.x - LX) / 10)}m`, tg.x, GROUND + 38);

    // 꽂힌 공
    if (s.stuck) drawBall(ctx, s.stuck.x, s.stuck.y, s.power);

    // 날아가는 공 + 꼬리
    if (s.ball) {
      const tr = s.trail;
      for (let i = Math.max(0, tr.length - 22); i < tr.length; i++) {
        const a = (i - (tr.length - 22)) / 22;
        ctx.fillStyle = powerColor(s.power, a * 0.5);
        ctx.beginPath(); ctx.arc(tr[i].x, tr[i].y, BALL_R * a * 0.9, 0, Math.PI * 2); ctx.fill();
      }
      drawBall(ctx, s.ball.x, s.ball.y, s.power);
    }

    // 발사대
    const rad = (s.angle * Math.PI) / 180;
    const p = s.phase === 'charging' ? s.power : 0;
    // 조준선
    if (s.phase === 'aim' || s.phase === 'charging') {
      const len = 70 + p * 150;
      ctx.save();
      ctx.setLineDash([4, 8]);
      ctx.lineDashOffset = -t * 40;
      ctx.strokeStyle = s.phase === 'charging' ? powerColor(p, 0.9) : 'rgba(238,242,250,0.4)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(LX + Math.cos(rad) * BARREL, LY - Math.sin(rad) * BARREL);
      ctx.lineTo(LX + Math.cos(rad) * (BARREL + len), LY - Math.sin(rad) * (BARREL + len));
      ctx.stroke();
      ctx.restore();
    }
    // 포신
    ctx.save();
    ctx.translate(LX, LY);
    ctx.rotate(-rad);
    const shake = s.phase === 'charging' ? (Math.random() - 0.5) * p * 2.4 : 0;
    ctx.translate(0, shake);
    ctx.fillStyle = '#2A3656';
    roundRect(ctx, -6, -11, BARREL + 8, 22, 9);
    ctx.fill();
    ctx.fillStyle = powerColor(p, s.phase === 'charging' ? 1 : 0.5);
    roundRect(ctx, -2, -7, (BARREL + 2) * Math.max(0.08, p), 14, 6);
    ctx.fill();
    ctx.restore();
    // 받침
    ctx.fillStyle = '#1F2A47';
    ctx.beginPath(); ctx.arc(LX, GROUND, 34, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = 'rgba(34,211,238,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(LX, GROUND, 34, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = '#EEF2FA';
    ctx.beginPath(); ctx.arc(LX, LY, 7, 0, Math.PI * 2); ctx.fill();
    // 장전된 공
    if (s.phase === 'aim' || s.phase === 'charging') {
      drawBall(ctx, LX + Math.cos(rad) * (BARREL + 2), LY - Math.sin(rad) * (BARREL + 2), p);
    }
    // 힘 고리
    if (s.phase === 'charging') {
      ctx.strokeStyle = powerColor(p);
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(LX, LY, 46, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); ctx.stroke();
      ctx.lineCap = 'butt';
    }
    // 각도 표시
    ctx.fillStyle = 'rgba(238,242,250,0.75)';
    ctx.font = `600 ${12 * fs}px ${font}`;
    ctx.textAlign = 'left';
    ctx.fillText(`각도 ${Math.round(s.angle)}°`, LX + 42, GROUND - 8);

    // 힘 게이지 (왼쪽 세로 막대)
    drawGauge(ctx, s.phase === 'charging' || s.phase === 'flying' || s.phase === 'settle' ? s.power : 0, font, s.phase === 'charging', fs);

    // 파편
    for (const pt of s.particles) {
      ctx.globalAlpha = 1 - pt.life / pt.max;
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 점수 글자
    for (const pu of s.popups) {
      const a = pu.life < 1 ? 1 : 1 - (pu.life - 1) / 0.4;
      const sc = pu.life < 0.15 ? 0.7 + (pu.life / 0.15) * 0.3 : 1;
      ctx.save();
      ctx.globalAlpha = Math.max(0, a);
      ctx.translate(clamp(pu.x, 110 * fs, W - 110 * fs), pu.y);
      ctx.scale(sc, sc);
      ctx.textAlign = 'center';
      ctx.font = `${30 * fs}px ${font}`;
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(7,10,18,0.85)';
      ctx.strokeText(pu.text, 0, 0);
      ctx.fillStyle = pu.color;
      ctx.fillText(pu.text, 0, 0);
      ctx.font = `600 ${13 * fs}px ${font}`;
      ctx.lineWidth = 4;
      ctx.strokeText(pu.sub, 0, 24 * fs);
      ctx.fillStyle = '#EEF2FA';
      ctx.fillText(pu.sub, 0, 24 * fs);
      ctx.restore();
    }

    // 첫 공 안내
    if (s.shots === 0 && s.phase === 'aim') {
      const a = 0.6 + Math.sin(t * 4) * 0.25;
      ctx.globalAlpha = a;
      ctx.fillStyle = '#EEF2FA';
      ctx.textAlign = 'center';
      ctx.font = `${22 * fs}px ${font}`;
      ctx.fillText('꾹 눌러 힘을 모으고, 떼는 순간 발사!', W / 2 + 40, 150);
      ctx.font = `600 ${13 * fs}px ${font}`;
      ctx.fillStyle = '#AAB4CB';
      ctx.fillText('HOLD SPACE / 버튼 · RELEASE TO SHOOT · ↑↓ 각도', W / 2 + 40, 150 + 28 * fs);
      ctx.globalAlpha = 1;
    }
  }, []);

  /* ---------- 루프 · 크기 맞추기 · 입력 연결 ---------- */

  useEffect(() => {
    let best = 0;
    try { best = Number(localStorage.getItem(BEST_KEY)) || 0; } catch { /* 무시 */ }
    st.current.best = best;
    syncHud();
    const fam = getComputedStyle(document.documentElement).getPropertyValue('--font-black-han').trim();
    const sans = getComputedStyle(document.documentElement).getPropertyValue('--font-plex-sans').trim();
    fontRef.current = [fam, sans, 'sans-serif'].filter(Boolean).join(', ');
  }, [syncHud]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = canvas.clientWidth;
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(((cw * H) / W) * dpr);
      fsRef.current = clamp(620 / Math.max(cw, 1), 1, 1.9);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);

    let raf = 0;
    let last = now();
    const loop = () => {
      const t = now();
      const dt = Math.min(0.033, t - last);
      last = t;
      // 빠른 공이 과녁을 건너뛰지 않도록 잘게 나눠 진행
      const sub = 3;
      for (let i = 0; i < sub; i++) step(dt / sub);
      const k = canvas.width / W;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      draw(ctx);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [draw, step]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        if (st.current.phase === 'over') { if (!e.repeat) restart(); return; }
        if (!e.repeat) startCharge();
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); nudgeAngle(1); }
      else if (e.code === 'ArrowDown' || e.code === 'KeyS') { e.preventDefault(); nudgeAngle(-1); }
      else if ((e.code === 'Enter' || e.code === 'KeyR') && st.current.phase === 'over') restart();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') { e.preventDefault(); release(); }
    };
    const blur = () => cancelCharge();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [cancelCharge, nudgeAngle, release, restart, startCharge]);

  // 각도 버튼은 누르고 있으면 계속 움직인다
  const repeatRef = useRef<number | null>(null);
  const holdAngle = (d: number) => (e: RPointerEvent) => {
    e.preventDefault();
    nudgeAngle(d);
    stopAngle();
    repeatRef.current = window.setInterval(() => nudgeAngle(d), 60);
  };
  const stopAngle = () => {
    if (repeatRef.current !== null) { clearInterval(repeatRef.current); repeatRef.current = null; }
  };
  useEffect(() => stopAngle, []);

  const pressDown = (e: RPointerEvent<HTMLElement>) => {
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* 잡을 수 없는 포인터면 그냥 둔다 */ }
    startCharge();
  };
  const pressUp = (e: RPointerEvent<HTMLElement>) => {
    e.preventDefault();
    release();
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[1040px] flex-col gap-4 px-3 py-5 sm:px-6 sm:py-8">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <p className="mb-2 font-mono text-[11px] tracking-[0.3em] text-ink-3">HOLD · CHARGE · RELEASE</p>
          <h1 className="font-display text-[40px] sm:text-[56px]">
            <span ref={logoRef} className="logo" data-live="false" role="img" aria-label="K-CHARGE SHOT">
              <span className="logo-base" aria-hidden>K-CHARGE SHOT</span>
              <span className="logo-fill" aria-hidden>K-CHARGE SHOT</span>
              <span className="logo-bar" aria-hidden />
            </span>
          </h1>
          <p className="mt-4 text-sm text-ink-2">K-차지샷 · 누른 만큼 힘이 모이고, 떼는 순간 발사!</p>
        </div>
        <dl className="grid grid-cols-4 gap-2 text-center">
          <Stat label="점수" en="SCORE" value={hud.score} accent />
          <Stat label="연속" en="STREAK" value={hud.streak} />
          <Stat label="최고" en="BEST" value={hud.best} />
          <div className="rounded-xl border border-line bg-panel px-3 py-2">
            <dt className="text-[11px] text-ink-3">남은 공 <span className="font-mono">BALLS</span></dt>
            <dd className="mt-1 font-mono text-xl tabular-nums">{hud.balls}<span className="text-sm text-ink-3">/{TOTAL_BALLS}</span></dd>
          </div>
        </dl>
      </header>

      <div className="flex gap-1" aria-hidden>
        {Array.from({ length: TOTAL_BALLS }, (_, i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors ${i < hud.balls ? 'bg-amber' : 'bg-line'}`} />
        ))}
      </div>

      <section className="relative overflow-hidden rounded-2xl border border-line bg-panel shadow-[0_20px_60px_-20px_rgba(0,0,0,0.7)]">
        <canvas
          ref={canvasRef}
          className="block aspect-[16/9] w-full touch-none select-none"
          onPointerDown={pressDown}
          onPointerUp={pressUp}
          onPointerCancel={pressUp}
          onContextMenu={(e) => e.preventDefault()}
          aria-label="게임 화면: 누르고 있으면 힘이 모이고 떼면 공이 날아갑니다"
        />
        {hud.over && (
          <div className="fixed inset-0 z-20 grid place-items-center bg-ground/75 backdrop-blur-sm">
            <div className="mx-4 w-full max-w-sm rounded-2xl border border-line bg-panel p-6 text-center">
              <p className="font-mono text-xs tracking-[0.3em] text-ink-3">GAME OVER</p>
              <p className="mt-1 text-lg">게임 끝!</p>
              <p className="mt-4 font-display text-6xl text-amber tabular-nums">{hud.score}</p>
              <p className="mt-2 text-sm text-ink-2">
                {hud.newBest ? '🎉 새 최고 기록! NEW BEST' : `최고 기록 BEST ${hud.best}`}
              </p>
              <button
                type="button"
                onClick={restart}
                className="mt-6 w-full rounded-xl bg-gradient-to-r from-cyan via-lime to-amber px-4 py-3 font-display text-lg text-ground transition hover:brightness-110 active:scale-[0.98]"
              >
                다시하기 RETRY
              </button>
              <p className="mt-2 text-xs text-ink-3">Space · Enter · R</p>
            </div>
          </div>
        )}
      </section>

      <div className="grid grid-cols-[auto_1fr] items-stretch gap-3">
        <div className="flex flex-col gap-2">
          <AngleButton label="각도 올리기" onDown={holdAngle(1)} onUp={stopAngle}>▲</AngleButton>
          <AngleButton label="각도 내리기" onDown={holdAngle(-1)} onUp={stopAngle}>▼</AngleButton>
        </div>
        <button
          type="button"
          onPointerDown={pressDown}
          onPointerUp={pressUp}
          onPointerCancel={pressUp}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => { if (e.code === 'Space' || e.code === 'Enter') e.preventDefault(); }}
          disabled={hud.over}
          className={`relative touch-none select-none overflow-hidden rounded-2xl border px-4 font-display text-2xl transition active:scale-[0.99] disabled:opacity-40 ${charging ? 'border-amber bg-panel-2 text-amber' : 'border-line bg-panel text-ink hover:border-cyan/60'}`}
        >
          {charging ? '떼면 발사! RELEASE' : '꾹 눌러 모으기 HOLD'}
          <span className="block font-sans text-xs text-ink-3">키보드는 스페이스바 · 각도는 ↑ ↓</span>
        </button>
      </div>

      <footer className="mt-auto pt-2 text-center text-xs text-ink-3">
        정중앙 100 · 안쪽 50 · 바깥 20 · 연속으로 맞히면 보너스 · 3번 맞힌 뒤부터 바람이 불어요
      </footer>
    </main>
  );
}

function Stat({ label, en, value, accent }: { label: string; en: string; value: number; accent?: boolean }) {
  return (
    <div className="rounded-xl border border-line bg-panel px-3 py-2">
      <dt className="text-[11px] text-ink-3">{label} <span className="font-mono">{en}</span></dt>
      <dd className={`mt-1 font-mono text-xl tabular-nums ${accent ? 'text-amber' : ''}`}>{value}</dd>
    </div>
  );
}

function AngleButton({ label, onDown, onUp, children }: { label: string; onDown: (e: RPointerEvent) => void; onUp: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={onDown}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onPointerLeave={onUp}
      onContextMenu={(e) => e.preventDefault()}
      className="grid h-14 w-16 touch-none select-none place-items-center rounded-xl border border-line bg-panel text-lg text-ink-2 transition hover:border-cyan/60 hover:text-ink active:bg-panel-2"
    >
      {children}
    </button>
  );
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawBall(ctx: CanvasRenderingContext2D, x: number, y: number, p: number) {
  const g = ctx.createRadialGradient(x - 4, y - 4, 1, x, y, BALL_R);
  g.addColorStop(0, '#FFFFFF');
  g.addColorStop(0.45, '#FDE68A');
  g.addColorStop(1, '#F59E0B');
  ctx.save();
  ctx.shadowColor = powerColor(p, 0.8);
  ctx.shadowBlur = 14;
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, BALL_R, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawGauge(ctx: CanvasRenderingContext2D, p: number, font: string, live: boolean, fs: number) {
  const x = 26, top = 96, bottom = 420, w = 20;
  const h = bottom - top;
  ctx.fillStyle = 'rgba(15,21,36,0.85)';
  roundRect(ctx, x - 8, top - 34, w + 16, h + 66, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(35,46,72,1)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#1A2338';
  roundRect(ctx, x, top, w, h, 8);
  ctx.fill();
  if (p > 0) {
    const g = ctx.createLinearGradient(0, bottom, 0, top);
    g.addColorStop(0, '#22D3EE');
    g.addColorStop(0.5, '#A3E635');
    g.addColorStop(0.72, '#FACC15');
    g.addColorStop(1, '#F43F5E');
    ctx.save();
    roundRect(ctx, x, top, w, h, 8);
    ctx.clip();
    ctx.fillStyle = g;
    ctx.fillRect(x, bottom - h * p, w, h * p);
    ctx.restore();
    if (live) {
      ctx.fillStyle = '#EEF2FA';
      ctx.fillRect(x - 4, bottom - h * p - 1.5, w + 8, 3);
    }
  }
  ctx.fillStyle = 'rgba(238,242,250,0.18)';
  for (let i = 1; i < 10; i++) ctx.fillRect(x + w - 6, top + (h * i) / 10, 6, 1);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#AAB4CB';
  ctx.font = `600 ${10 * fs}px ${font}`;
  ctx.fillText('POWER', x + w / 2, top - 16);
  ctx.fillStyle = p > 0 ? powerColor(p) : '#6D7894';
  ctx.font = `${15 * fs}px ${font}`;
  ctx.fillText(`${Math.round(p * 100)}`, x + w / 2, bottom + 12 + 10 * fs);
}
