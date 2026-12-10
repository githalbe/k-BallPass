/* ---------------------------------------------------------------
   긴장감 있는 배경 음악 (직접 만든 곡, 음원 파일 없이 브라우저에서 합성)
   - 낮게 깔리는 지속음 + 심장 박동 + 째깍 소리 + 반음으로 조여 오는 저음 반복
   - 달리는 동안 소리가 다 들어오고, 공이 벽에 가까울수록 소리가 밝아지며 떨리는 고음이 커진다
   - 오래 버틸수록, 벽에 가까울수록 빨라진다. 날카로운 현 소리와 밀려오는 바람 소리가 조여 온다
   --------------------------------------------------------------- */

export type MusicMood = 'ready' | 'play' | 'crash' | 'clear';

const BPM_READY = 92; // 출발 전 (분당 박자 수)
const BPM_PLAY = 122; // 출발 직후
const BPM_TIME = 26; // 버틴 시간에 따라 더해지는 빠르기
const BPM_DANGER = 10; // 벽에 닿기 직전에 더해지는 빠르기
const RAMP = 40; // 이만큼(초) 버티면 가장 빨라진다
const AHEAD = 0.25; // 이만큼 앞서 예약해 두어 화면이 잠깐 버벅여도 끊기지 않게 한다
const VOLUME = 0.5;

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

// 8마디 반복. 마디마다 뿌리음(미디 번호): 레 레 미♭ 레 시♭ 시♭ 라 도♯
const ROOTS = [50, 50, 51, 50, 46, 46, 45, 49];
// 한 마디(16칸) 저음 반복: 뿌리음에서 몇 반음 위인지, null 은 쉼
const RIFF: (number | null)[] = [0, null, 0, 1, null, 0, null, 3, 0, null, 0, 1, null, 6, 5, null];
// 날카롭게 긁는 현 소리가 들어오는 칸 (앞 네 마디 / 뒤 네 마디)
const STABS_A = [6, 14];
const STABS_B = [3, 6, 11, 14];
// 드문드문 울리는 높은 종소리: [마디, 칸, 음]
const BELLS: [number, number, number][] = [[0, 8, 81], [1, 12, 80], [2, 8, 82], [3, 4, 77], [4, 8, 81], [5, 12, 77], [6, 8, 76], [7, 4, 80], [7, 12, 79]];

export class SuspenseMusic {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private layers!: GainNode; // 달릴 때만 들어오는 소리 (저음 반복 · 째깍 · 종)
  private tone!: BiquadFilterNode; // 벽에 가까울수록 열리는 필터
  private shiver!: GainNode; // 벽에 가까울 때 커지는 떨리는 고음
  private echo!: DelayNode;
  private noise!: AudioBuffer;
  private timer = 0;
  private next = 0;
  private pos = 0;
  private enabled = true;
  private mood: MusicMood = 'ready';
  private danger = 0;
  private playAt = 0; // 달리기 시작한 때

  /** 브라우저는 사용자가 누르기 전에는 소리를 막으므로, 키 · 버튼을 누를 때 부른다 */
  unlock() {
    if (!this.enabled) return;
    if (!this.ctx) {
      try { this.build(); } catch { this.ctx = null; return; }
    }
    if (this.ctx && this.ctx.state !== 'running' && !document.hidden) void this.ctx.resume().catch(() => {});
  }

  /** start 가 false 면 켜짐/꺼짐만 기억하고 소리는 첫 입력 때 시작한다 */
  setEnabled(on: boolean, start = true) {
    this.enabled = on;
    if (on && start) this.unlock();
    if (this.ctx) this.master.gain.setTargetAtTime(on ? VOLUME : 0, this.ctx.currentTime, 0.08);
  }

  setMood(mood: MusicMood) {
    if (mood === this.mood) return;
    this.mood = mood;
    if (!this.ctx) return;
    this.applyMood();
    if (mood === 'crash') this.hit();
  }

  /** 0 = 벽에서 멀다, 1 = 닿기 직전 */
  setDanger(d: number) {
    if (!this.ctx || Math.abs(d - this.danger) < 0.03) return; // 거의 그대로면 예약을 쌓지 않는다
    this.danger = d;
    const t = this.ctx.currentTime;
    this.tone.frequency.setTargetAtTime(750 + d * 2600, t, 0.15);
    this.shiver.gain.setTargetAtTime(d * 0.075, t, 0.12);
  }

  /** 순간 이동: 빠르게 솟구치는 소리 */
  warp() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(1600, t + 0.45);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.65);
  }

  /** 등불을 먹었을 때: 맑은 종소리 두 번 */
  chime() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    this.note(this.master, 'sine', hz(81), ctx.currentTime, 0.5, 0.2);
    this.note(this.master, 'sine', hz(86), ctx.currentTime + 0.1, 0.7, 0.2);
  }

  /** 탭을 가리면 멈추고, 돌아오면 이어서 튼다 */
  setHidden(hidden: boolean) {
    if (!this.ctx) return;
    if (hidden) void this.ctx.suspend().catch(() => {});
    else if (this.enabled) void this.ctx.resume().catch(() => {});
  }

  dispose() {
    window.clearInterval(this.timer);
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }

  /** 0 = 막 출발, 1 = RAMP 초 넘게 버팀 */
  private heat(t: number) {
    return this.mood === 'play' ? Math.min(1, Math.max(0, (t - this.playAt) / RAMP)) : 0;
  }

  /** 16분음표 하나의 길이(초) */
  private stepLen(t: number) {
    const bpm = this.mood === 'play' ? BPM_PLAY + BPM_TIME * this.heat(t) + BPM_DANGER * this.danger : BPM_READY;
    return 60 / bpm / 4;
  }

  private applyMood() {
    if (this.mood === 'play') {
      // 출발하면 첫 마디부터 쿵 하고 시작
      this.playAt = this.ctx!.currentTime;
      this.pos = 0;
    }
    const level = this.mood === 'play' ? 1 : this.mood === 'ready' ? 0.3 : 0.08;
    this.layers.gain.setTargetAtTime(level, this.ctx!.currentTime, this.mood === 'play' ? 0.25 : 0.12);
  }

  private build() {
    const ctx = new AudioContext();
    this.ctx = ctx;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.gain.setTargetAtTime(VOLUME, ctx.currentTime, 0.5);
    this.master.connect(comp);

    this.layers = ctx.createGain();
    this.layers.gain.value = 0;
    this.layers.connect(this.master);

    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 750;
    this.tone.Q.value = 4;
    this.tone.connect(this.layers);

    // 종소리 메아리
    this.echo = ctx.createDelay(1);
    this.echo.delayTime.value = 0.36;
    const back = ctx.createGain();
    back.gain.value = 0.45;
    this.echo.connect(back).connect(this.echo);
    this.echo.connect(this.layers);

    // 지속음: 살짝 어긋난 톱니파가 서로 부딪히며 일렁인다
    const droneLp = ctx.createBiquadFilter();
    droneLp.type = 'lowpass';
    droneLp.frequency.value = 260;
    const drone = ctx.createGain();
    drone.gain.value = 0.1;
    droneLp.connect(drone).connect(this.master);
    for (const [note, cents] of [[38, -7], [38, 7], [45, 4]]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = hz(note);
      o.detune.value = cents;
      o.connect(droneLp);
      o.start();
    }
    const sway = ctx.createOscillator();
    const swayAmt = ctx.createGain();
    sway.frequency.value = 0.11;
    swayAmt.gain.value = 130;
    sway.connect(swayAmt).connect(droneLp.frequency);
    sway.start();

    // 떨리는 고음: 반음 차이 두 음
    this.shiver = ctx.createGain();
    this.shiver.gain.value = 0;
    const trem = ctx.createGain();
    trem.gain.value = 0.6;
    const lfo = ctx.createOscillator();
    const lfoAmt = ctx.createGain();
    lfo.frequency.value = 9;
    lfoAmt.gain.value = 0.4;
    lfo.connect(lfoAmt).connect(trem.gain);
    lfo.start();
    trem.connect(this.shiver).connect(this.layers);
    for (const note of [81, 82]) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = hz(note);
      o.connect(trem);
      o.start();
    }

    this.noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 2), ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    this.pos = 0;
    this.next = ctx.currentTime + 0.1;
    this.applyMood();
    this.timer = window.setInterval(() => this.schedule(), 60);
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    if (this.next < ctx.currentTime) this.next = ctx.currentTime + 0.05; // 밀린 음을 한꺼번에 쏟지 않는다
    while (this.next < ctx.currentTime + AHEAD) {
      this.playStep(this.pos, this.next);
      this.pos = (this.pos + 1) % (ROOTS.length * 16);
      this.next += this.stepLen(this.next);
    }
  }

  private playStep(pos: number, t: number) {
    const bar = Math.floor(pos / 16);
    const i = pos % 16;

    const heat = this.heat(t);
    const playing = this.mood === 'play';
    const bars = this.stepLen(t) * 16; // 한 마디 길이(초)

    // 심장 박동: 쿵-쿵 … 쿵-쿵
    if (i % 8 === 0) this.thump(t, 0.8);
    if (i % 8 === 2) this.thump(t, 0.5);

    if (playing) {
      // 네 마디마다 낮고 거친 한 방, 그 앞 한 마디는 바람 소리가 밀려온다
      if (bar % 4 === 0 && i === 0) this.boom(t, ROOTS[bar]);
      if (bar % 4 === 3 && i === 0) this.riser(t, bars);
      if ((bar < 4 ? STABS_A : STABS_B).includes(i)) this.stab(t, ROOTS[bar], 0.05 + heat * 0.03);
    }

    const r = RIFF[i];
    if (r !== null) this.note(this.tone, 'sawtooth', hz(ROOTS[bar] + r), t, 0.17, i % 8 === 0 ? 0.3 : 0.2);

    // 째깍째깍
    if (i % 4 === 0) this.tick(t, i % 8 === 0 ? 5200 : 3900, 0.16);
    else if (i % 2 === 0) this.tick(t, 6500, 0.08);
    else if (heat > 0.4) this.tick(t, 7600, 0.05); // 오래 버티면 더 촘촘하게

    for (const [b, s, n] of BELLS) {
      if (b === bar && s === i) {
        this.note(this.layers, 'sine', hz(n), t, 1.4, 0.09);
        this.note(this.echo, 'sine', hz(n), t, 0.7, 0.07);
      }
    }
  }

  private note(to: AudioNode, type: OscillatorType, freq: number, t: number, len: number, vol: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(to);
    o.start(t);
    o.stop(t + len + 0.02);
  }

  private thump(t: number, vol: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.11);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.25);
  }

  private tick(t: number, freq: number, vol: number) {
    const ctx = this.ctx!;
    const n = ctx.createBufferSource();
    const bp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    n.buffer = this.noise;
    bp.type = 'bandpass';
    bp.frequency.value = freq;
    bp.Q.value = 6;
    g.gain.setValueAtTime(vol * 3, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    n.connect(bp).connect(g).connect(this.layers);
    n.start(t);
    n.stop(t + 0.06);
  }

  /** 반음씩 붙은 음을 짧게 긁는 현 소리 */
  private stab(t: number, root: number, vol: number) {
    for (const n of [24, 25, 30]) this.note(this.layers, 'sawtooth', hz(root + n), t, 0.11, vol);
  }

  /** 낮고 거칠게 울리는 한 방: 뿌리음과 반음 위 음이 부딪힌다 */
  private boom(t: number, root: number) {
    for (const n of [-12, -11, 0]) this.note(this.tone, 'sawtooth', hz(root + n), t, 1.5, 0.22);
  }

  /** 다음 마디로 밀려 올라가는 바람 소리 */
  private riser(t: number, len: number) {
    const ctx = this.ctx!;
    const n = ctx.createBufferSource();
    const bp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    n.buffer = this.noise;
    n.loop = true;
    bp.type = 'bandpass';
    bp.Q.value = 3;
    bp.frequency.setValueAtTime(300, t);
    bp.frequency.exponentialRampToValueAtTime(4200, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + len * 0.97);
    g.gain.linearRampToValueAtTime(0, t + len);
    n.connect(bp).connect(g).connect(this.layers);
    n.start(t);
    n.stop(t + len + 0.02);
  }

  /** 부딪힌 순간: 아래로 떨어지는 묵직한 한 방 */
  private hit() {
    const ctx = this.ctx!;
    if (ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(36, t + 0.7);
    g.gain.setValueAtTime(0.4, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.95);
  }
}
