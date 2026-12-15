'use client';

import {
  useCallback, useEffect, useRef, useState,
  type KeyboardEvent as RKeyboardEvent, type MouseEvent as RMouseEvent, type PointerEvent as RPointerEvent, type ReactNode,
} from 'react';
import Ranking, { RankLine, useRanking, type Run } from './Ranking';
import { SuspenseMusic } from './suspenseMusic';

/* ---------------------------------------------------------------
   간당간당볼(GANDANG BALL, 옛 이름 K-볼패스): 미로 탈출
   - 스페이스바를 누르고 있으면 위로 미는 힘(차지)이 점점 세지고,
     떼면 그 힘이 서서히 빠지면서 중력에 끌려 내려온다.
   - A / D 로 좌우로 움직인다.
   - 벽(또는 화면 끝)에 닿으면 게임 아웃, 출구에 닿으면 탈출 성공.
   화면 좌표는 960×600 논리 좌표로 계산하고 캔버스 크기에 맞춰 늘린다.
   --------------------------------------------------------------- */

const W = 960;
const H = 600;
const BALL_R = 9;
const WALL_HALF = 2.5;
// 조작감: 힘(가속)은 세게, 속도는 빨리 잦아들게 해서 키에 바로 반응하되 너무 빨라지지 않게 한다
const GRAVITY = 420;
const THRUST_MAX = 950; // 힘이 100% 일 때 위로 미는 가속 (약 44% 에서 제자리에 뜬다)
const CHARGE_UP = 7; // 누르면 거의 바로 힘이 찬다
const CHARGE_DOWN = 7; // 떼면 거의 바로 힘이 빠진다
const VY_DRAG = 3.0; // 힘은 세게, 대신 위아래 속도는 빨리 잦아들게 (반응은 빠르고 최고 속도는 낮게)
const VY_UP_MAX = 200;
const VY_DOWN_MAX = 240;
const SIDE_ACCEL = 1000; // A·D 를 누르면 약 0.15초 만에 최고 속도
const SIDE_TURN = 2400; // 반대 방향으로 가던 중 A·D 를 누르면 더 세게 꺾는다 (떨어지는 중에도 바로 방향 전환)
const SIDE_MAX = 150;
const SIDE_DRAG = 5.0; // A·D 를 떼면 옆으로 멈추는 빠르기
const GOAL_R = 22;
const WARP_R = 22; // 보라색 문 반지름
const WARP_WAIT = 0.7; // 순간 이동한 뒤 잠깐 멈춰 있는 시간(초)
const LIGHT_MAX = 240, LIGHT_MIN = 95; // 어두운 판에서 공 둘레가 보이는 거리
const LIGHT_TIME = 13; // 가장 어두워질 때까지 걸리는 시간(초)
const PLATE_H = 12; // 타는 판 두께
const FUEL_MAX = 5; // 판이 있는 스테이지의 연료: 힘 100% 로 5초, 떠 있기만 하면 약 11초
const FUEL_FILL = 0.9; // 판에 타면 이 시간(초) 만에 가득 찬다
const FUEL_DOT = 0.35; // 숫자를 먹으면 채워지는 양 (가득 = 1)
const TIP_TIME = 3; // 시작 안내를 보여 주는 시간(초). 그 뒤에는 사라져 맵이 다 보인다
const DOT_R = 17; // 색 물감·등불 동그라미 반지름
const NUM_R = 21; // 먹어야 하는 숫자 동그라미 반지름
const GLIDE_G = 0.6; // 힘을 빼고 옆으로 가는 동안 걸리는 중력의 비율 (방향을 바꿀 때 폭 떨어지지 않게)
const GLIDE_FALL = 60; // 그동안 떨어지는 속도가 이보다 빠르면 여기까지 부드럽게 늦춘다
const GLIDE_RISE = 60; // 올라가던 속도가 이보다 빠르면 여기까지 바로 줄인다 (위로 가다가 옆으로 꺾을 때 더 솟지 않게)
const PAD_EDGE = 14; // 화면 버튼의 경계에서 이 거리(px) 안을 누르면 양쪽 버튼을 함께 누른 것으로 친다
const HIT_R = BALL_R - 2; // 벽 판정은 보이는 공보다 살짝 작게 (스치는 정도는 봐준다)
const HOVER = GRAVITY / THRUST_MAX; // 이만큼의 힘이면 제자리에 떠 있다
// 저장 이름은 옛 이름(kballpass) 그대로 둔다: 바꾸면 저장된 기록이 사라진다
const MUSIC_KEY = 'kballpass.music'; // 배경 음악을 껐으면 'off'
const STAGE_KEY = 'kballpass.stage'; // 마지막에 고른 스테이지
const BEST_KEY = 'kballpass.best.v4'; // 스테이지 순서대로 저장한다. 순서를 바꾸면 이름도 바꾸고 옛 기록을 옮긴다
const V3_BEST_KEY = 'kballpass.best.v3'; // 익히기 4 가 '왼쪽 → 아래로' 통로이던 때의 기록
const V2_BEST_KEY = 'kballpass.best.v2'; // 도전 2 가 지그재그, 3 이 기둥 숲이던 때의 기록

type Seg = [number, number, number, number];
type Hue = 0 | 1 | 2; // 빨강 · 파랑 · 노랑
const HUES = ['#EF4136', '#2374E1', '#F5B301']; // 물감 색
const HUES_DARK = ['#B3241B', '#1553A8', '#B07B00']; // 같은 색의 진한 테두리
const GATE_HALF = 4; // 색깔 문 두께의 절반
interface Mover {
  box: [number, number, number, number]; // 가운데에 있을 때의 (x, y, 너비, 높이)
  dx: number; dy: number; // 가운데에서 이만큼씩 양쪽으로 오간다
  period: number; // 한 번 오가는 시간(초)
  phase?: number; // 시작 위치 (0~1 바퀴)
}

// 올라타는 판: 좌우로 오가고, 위에서 내려앉으면 같이 움직인다. 아래에서는 뚫고 올라갈 수 있다
interface Plate { x: number; y: number; w: number; amp: number; period: number; phase?: number } // x 는 오가는 길의 가운데, y 는 윗면

interface Level {
  id: string; // 랭킹 표의 이름표. 바꾸면 그 스테이지 랭킹이 새로 시작된다 (길을 크게 고쳤을 때만 바꾼다)
  name: string;
  en: string;
  kind: 'practice' | 'challenge';
  tip: string; // 시작 전 안내 첫 줄
  hint: [number, number]; // 안내 상자 위치
  start: [number, number];
  goal: [number, number]; // 출구 표시 · 성공 불꽃 위치
  zone?: [number, number, number, number]; // 있으면 이 네모(x, y, 너비, 높이)에 들어가면 탈출 성공
  walls: Seg[];
  dots?: [number, number][]; // 순서대로 먹어야 하는 숫자 ①②③ … 다 먹어야 출구가 열린다
  reach?: number; // 숫자를 먹는 거리 (없으면 공이 동그라미에 닿을 때). 있으면 그 범위를 고리로 그린다
  blocks?: [number, number, number, number][]; // 체크무늬 장애물 (x, y, 너비, 높이): 닿으면 아웃
  movers?: Mover[]; // 움직이는 장애물
  goalR?: number; // 출구 동그라미 반지름 (없으면 GOAL_R)
  warp?: { from: [number, number]; to: [number, number] }; // 보라색 문에 닿으면 다른 문으로 나온다
  planets?: { x: number; y: number; r: number }[]; // 속이 찬 행성 그림 (부딪히는 벽은 walls 에 따로 둔다)
  space?: boolean; // 별이 빛나는 우주 배경
  rocks?: [number, number][][]; // 속을 채워 그리는 바위 (부딪히는 벽은 walls 에 따로 둔다)
  plates?: Plate[]; // 올라타서 쉬는 판. 하나에 올라타는 순간 다음 판이 나타난다
  fuel?: boolean; // 연료가 있는 스테이지: 힘을 쓰면 줄고, 판에 타거나 숫자를 먹으면 찬다
  paint?: { gates: [...Seg, Hue][]; pots: [number, number, Hue][] }; // 있으면 밝은 도화지 판: 물감 통에 닿으면 공의 색이 바뀌고, 같은 색 문만 지나간다
  lamps?: [number, number][]; // 있으면 어두운 판: 공 둘레만 보이고 점점 어두워지며, 등불을 먹으면 다시 밝아진다
}

// 둥근 벽: 중심 (cx, cy), 반지름 r 인 원을 a0 → a1 (라디안) 만큼 짧은 선으로 이어 만든다
function arc(cx: number, cy: number, r: number, a0: number, a1: number, n = 10): Seg[] {
  const out: Seg[] = [];
  for (let i = 0; i < n; i++) {
    const p = a0 + ((a1 - a0) * i) / n;
    const q = a0 + ((a1 - a0) * (i + 1)) / n;
    out.push([cx + r * Math.cos(p), cy + r * Math.sin(p), cx + r * Math.cos(q), cy + r * Math.sin(q)]);
  }
  return out;
}

const PI = Math.PI;

// 꺾은선의 이웃한 점들을 이어 벽으로 만든다
const chain = (pts: [number, number][]): Seg[] => pts.slice(1).map(([x, y], i): Seg => [pts[i][0], pts[i][1], x, y]);

// 어둠의 동굴: 바깥 바위 면(위 → 오른쪽 → 아래)과, 왼쪽에서 뻗어 나온 가운데 바위 면
const CAVE_OUT: [number, number][] = [
  [100, 290], [80, 200], [95, 90], [150, 50], [205, 62], [240, 150], [272, 60], [400, 42], [540, 55], [600, 152], [640, 60], [780, 45], [880, 75],
  [905, 190], [885, 300], [910, 420], [890, 520], [800, 552], [640, 545], [480, 552], [430, 455], [385, 550], [240, 545], [90, 555],
];
const CAVE_MID: [number, number][] = [
  [100, 290], [240, 285], [370, 290], [420, 182], [465, 288], [600, 285], [700, 280], [735, 305],
  [700, 330], [640, 328], [600, 422], [560, 325], [430, 322], [300, 326], [260, 420], [215, 328], [150, 335], [90, 385],
];

// 1스테이지는 사용자가 그린 도면을 그대로 옮긴 것. 아래(바닥)에서 출발해 위로 올라가 왼쪽 입구로 빠져나간다
const LEVELS: Level[] = [
  // ---- 익히기: 사용자가 그린 네 가지 꺾인 통로. 통로를 넓게(약 150) 잡아 한 가지 동작만 익힌다 ----
  {
    id: 'up-left', name: '익히기 1', en: 'UP & LEFT', kind: 'practice',
    tip: '스페이스를 꾹 눌러 올라간 뒤, A 로 왼쪽 출구로!',
    hint: [300, 450], start: [635, 515], goal: [200, 195], zone: [150, 125, 100, 140],
    walls: [
      [710, 560, 710, 120], // 오른쪽 바깥 벽
      [250, 120, 710, 120], // 천장
      [560, 560, 560, 270], // 올라가는 통로 왼쪽 벽
      [250, 270, 560, 270], // 왼쪽 통로 바닥
    ],
  },
  {
    id: 'curve-right', name: '익히기 2', en: 'CURVE RIGHT', kind: 'practice',
    tip: '위로 올라가다가 D 로 둥근 길을 따라 오른쪽으로!',
    hint: [740, 450], start: [455, 515], goal: [870, 185], zone: [820, 115, 100, 140],
    walls: [
      [380, 560, 380, 260], // 왼쪽 바깥 벽
      ...arc(530, 260, 150, PI, PI * 1.5, 14), // 바깥 둥근 모서리
      [530, 110, 820, 110], // 천장
      [530, 560, 530, 330], // 오른쪽 안쪽 벽
      ...arc(600, 330, 70, PI, PI * 1.5, 8), // 안쪽 둥근 모서리
      [600, 260, 820, 260], // 오른쪽 통로 바닥
    ],
  },
  {
    id: 'down-left', name: '익히기 3', en: 'DOWN & LEFT', kind: 'practice',
    tip: '↓ 키(S · ▼ 출발)로 내려가요 · 바닥 전에 스페이스로 멈추고 A 로 왼쪽!',
    // 쉽게: 내려가는 길을 짧게(떨어지는 속도가 덜 붙게), 통로를 넓게(200 · 아래 통로 높이 230)
    hint: [420, 470], start: [620, 150], goal: [140, 455], zone: [90, 345, 100, 220],
    walls: [
      [720, 110, 720, 570], // 오른쪽 바깥 벽
      [190, 570, 720, 570], // 바닥
      [520, 110, 520, 340], // 내려가는 통로 왼쪽 벽
      [190, 340, 520, 340], // 왼쪽 통로 천장
    ],
  },
  {
    // 사용자가 그린 T 모양 도면: 아래 왼쪽 S 에서 올라가 ①②③④ 를 차례로 먹고, 칸막이 오른쪽 아래 출구로 내려온다
    id: 't-room', name: '익히기 4', en: 'T ROOM', kind: 'practice',
    tip: '초록 판 위에서는 쉴 수 있어요! ①→④ 차례로 먹고 아래 출구로',
    hint: [490, 300], start: [391, 497], goal: [568, 558], zone: [486, 525, 164, 66], reach: 36,
    dots: [[467, 105], [158, 134], [832, 128], [476, 345]],
    plates: [{ x: 625, y: 190, w: 90, amp: 195, period: 12, phase: 0.75 }], // 쉬는 발판: ① 아래에서 ③ 아래까지 오간다
    walls: [
      [60, 20, 258, 50], [258, 50, 902, 50], // 천장 (왼쪽 끝이 비스듬히 올라간다)
      [60, 20, 60, 214], [60, 214, 311, 214], // 왼쪽 팔
      [902, 50, 902, 209], [694, 209, 902, 209], // 오른쪽 팔
      [311, 214, 311, 522], [694, 209, 694, 522], // 가운데 기둥 칸
      [311, 522, 339, 522], [446, 522, 486, 522], [650, 522, 694, 522], // 바닥 (출발 구멍과 출구)
      [470, 412, 470, 522], // 출발점과 출구 사이 칸막이
      [311, 274, 394, 274], // 왼쪽 선반
      [157, 167, 157, 188], // ② 아래 짧은 막대
      [655, 128, 695, 128], // ③ 왼쪽 선반 (짧게)
    ],
  },
  // ---- 도전 ----
  {
    id: 'first-escape', name: '첫 탈출', en: 'FIRST ESCAPE', kind: 'challenge', tip: '스페이스 꾹 → 위로 · A ← · → D', hint: [392, 410],
    start: [756, 505], goal: [95, 157], zone: [50, 92, 90, 130], // 출구 틈을 빠져나오는 순간 성공
    walls: [
      [145, 52, 891, 52], // 위쪽 벽
      [145, 52, 145, 92], // 출구 위 막대 (출구 틈 105 → 130)
      [411, 52, 411, 130], // 위에서 내려온 칸막이: 짧게 (아래 틈 105 → 132)
      [145, 262, 640, 262], // 통로 아래 벽
      [145, 262, 145, 222], // 출구 아래 막대
      [640, 262, 640, 555], // 내려가는 통로 왼쪽 벽
      [891, 52, 891, 555], // 오른쪽 벽
      [625, 555, 891, 555], // 바닥
      [790, 304, 891, 304], // 오른쪽 벽에서 나온 선반: 짧게 (틈 120 → 150)
      [640, 418, 700, 418], // 왼쪽 벽에서 나온 선반: 짧게
    ],
  },
  {
    id: 'pillars', name: '기둥 숲', en: 'PILLARS', kind: 'challenge', tip: '스페이스 꾹 → 위로 · A ← · → D', hint: [500, 470],
    start: [845, 525], goal: [52, 495], zone: [10, 420, 85, 150],
    walls: [
      [100, 30, 900, 30],
      [100, 30, 100, 420], // 왼쪽 출구 입구를 넓게 (450 → 420)
      [900, 30, 900, 570],
      [100, 570, 900, 570],
      [300, 570, 300, 290], // 기둥을 낮추고(250 → 290)
      [500, 30, 500, 330], // 짧게(360 → 330)
      [700, 570, 700, 260], // 낮추고(220 → 260)
      [830, 330, 900, 330], // 출발 위 선반을 짧게: 기둥과의 틈 90 → 130
    ],
  },
  {
    // 세 줄: 아래에서 오른쪽 → 가운데에서 왼쪽 → 위에서 오른쪽 출구. 줄 높이 약 173, 꺾는 곳 폭 220
    id: 'zigzag', name: '지그재그', en: 'ZIGZAG', kind: 'challenge', tip: '스페이스 꾹 → 위로 · A ← · → D', hint: [440, 300],
    start: [150, 490], goal: [880, 126], zone: [825, 42, 110, 169],
    walls: [
      [60, 40, 820, 40], // 천장
      [60, 40, 60, 560], // 왼쪽 벽
      [60, 560, 820, 560], // 바닥
      [820, 213, 820, 560], // 오른쪽 벽 (맨 위 줄은 출구로 열려 있다)
      [60, 387, 600, 387], // 아래 줄과 가운데 줄 사이
      [280, 213, 820, 213], // 가운데 줄과 위 줄 사이
    ],
  },
  {
    // 사용자가 그린 도면: 아래 S 에서 출발해 ①②③ 을 차례로 먹고 오른쪽 출구로
    id: 'numbers', name: '숫자 먹기', en: 'NUMBERS', kind: 'challenge',
    tip: '①→②→③ 차례로 먹고 출구로! 장애물에도 닿으면 아웃',
    hint: [450, 455], start: [175, 530], goal: [845, 395], zone: [770, 335, 150, 120],
    dots: [[211, 131], [427, 270], [667, 485]],
    blocks: [[524, 265, 30, 45]],
    walls: [
      [120, 44, 338, 44], // ① 칸 천장
      [120, 44, 120, 575], // 왼쪽 바깥 벽
      [120, 575, 338, 575], // 출발점 바닥
      [338, 575, 338, 329], // 왼쪽 통로 오른쪽 벽
      [230, 367, 338, 367], // 왼쪽 통로에 튀어나온 막대
      [338, 329, 562, 329], // ② 통로 바닥
      [562, 329, 562, 542], // ③ 칸 왼쪽 벽
      [562, 542, 766, 542], // ③ 칸 바닥
      [766, 542, 766, 458], // 출구 아래 벽
      [766, 332, 766, 40], // 출구 위 벽
      [766, 40, 554, 40], // 오른쪽 위 천장
      [554, 40, 554, 162], // 가운데 위로 솟은 칸
      [554, 162, 338, 162], // ② 통로 천장
      [338, 162, 338, 44],
    ],
  },
  {
    // 가운데 선반을 위로 돌아 내려온 뒤, 막다른 아래 통로의 ④ 를 먹고 되돌아 나온다
    id: 'numbers-ii', name: '숫자 먹기 2', en: 'NUMBERS II', kind: 'challenge',
    tip: '①부터 ⑤까지 차례로 먹고 출구로! 장애물 2개 조심',
    hint: [440, 335], start: [145, 515], goal: [875, 300], zone: [825, 230, 110, 140],
    dots: [[145, 110], [330, 190], [735, 110], [330, 430], [735, 495]],
    blocks: [[500, 130, 36, 54], [560, 403, 36, 54]],
    walls: [
      [60, 40, 820, 40], // 천장
      [60, 40, 60, 560], // 왼쪽 바깥 벽
      [60, 560, 820, 560], // 바닥
      [820, 40, 820, 230], // 출구 위 벽
      [820, 370, 820, 560], // 출구 아래 벽
      [230, 300, 650, 300], // 가운데 선반
      [230, 300, 230, 560], // 출발 통로와 아래 통로 사이 벽
      [410, 40, 410, 120], // 천장에서 내려온 칸막이
    ],
  },
  {
    // 세 층을 올라가는 길목마다 장애물이 위아래로 움직인다. 비켜난 쪽으로 지나간다
    id: 'moving-blocks', name: '움직이는 장애물', en: 'MOVING BLOCKS', kind: 'challenge',
    tip: '장애물이 비켜날 때 지나가세요! ①부터 ④까지 차례로',
    hint: [440, 300], start: [125, 500], goal: [875, 126], zone: [825, 40, 110, 173],
    dots: [[735, 474], [600, 300], [150, 300], [330, 126]],
    movers: [
      { box: [383, 449, 34, 50], dx: 0, dy: 56, period: 5 },
      { box: [383, 275, 34, 50], dx: 0, dy: 56, period: 4.6, phase: 0.5 },
      { box: [563, 101, 34, 50], dx: 0, dy: 56, period: 4.2 },
    ],
    walls: [
      [60, 40, 820, 40], // 천장
      [60, 40, 60, 560], // 왼쪽 바깥 벽
      [60, 560, 820, 560], // 바닥
      [820, 213, 820, 560], // 오른쪽 벽 (맨 위 층은 출구로 열려 있다)
      [60, 387, 640, 387], // 아래층과 가운데층 사이
      [240, 213, 820, 213], // 가운데층과 위층 사이
    ],
  },
  {
    // 둥근 방 두 개. 왼쪽 행성을 한 바퀴 돌아 보라색 문으로 들어가면 오른쪽 방으로 순간 이동한다
    id: 'planet-warp', name: '행성 워프', en: 'PLANET WARP', kind: 'challenge',
    tip: '행성을 빙 돌아 보라색 문으로! 다른 우주로 순간 이동해요',
    hint: [480, 300], start: [195, 462], goal: [715, 300], goalR: 40, space: true,
    warp: { from: [303, 452], to: [775, 140] },
    planets: [{ x: 245, y: 300, r: 88 }],
    movers: [{ box: [697, 443, 34, 38], dx: 0, dy: 44, period: 5 }],
    walls: [
      ...arc(245, 300, 230, 0, PI * 2, 48), // 왼쪽 방
      ...arc(245, 300, 88, 0, PI * 2, 28), // 행성
      [245, 388, 245, 530], // 출발점과 보라색 문 사이 벽
      ...arc(715, 300, 230, 0, PI * 2, 48), // 오른쪽 방
      ...arc(715, 300, 95, -PI * 0.79, PI * 0.79, 24), // 출구를 감싼 고리 (왼쪽이 열려 있다)
      [715, 70, 715, 205], // 나오는 문 왼쪽 벽
    ],
  },
  {
    // 시작 전에는 동굴이 다 보이고, 출발하면 어두워진다. 위 통로 → 오른쪽 → 아래 통로로 돌아 나온다
    id: 'dark-cave', name: '어둠의 동굴', en: 'DARK CAVE', kind: 'challenge',
    tip: '출발하면 어두워져요! 길을 외우고, 등불로 다시 밝히세요',
    hint: [480, 305], start: [150, 190], goal: [50, 470], zone: [8, 392, 74, 156],
    lamps: [[420, 110], [700, 180], [815, 440], [430, 388]],
    rocks: [
      [...CAVE_OUT, [0, 555], [0, H], [W, H], [W, 0], [0, 0], [0, 290]],
      [...CAVE_MID, [0, 385], [0, 290]],
    ],
    walls: [...chain(CAVE_OUT), ...chain(CAVE_MID)],
  },
  {
    // 그린 도면: 판에 올라타 연료를 채우고, 타는 순간 나타나는 다음 판으로 옮겨 타며 위로 올라간다
    id: 'moving-plates', name: '움직이는 판', en: 'MOVING PLATES', kind: 'challenge',
    fuel: true, tip: '움직이는 판에 올라타 연료를 채우며, ①~⑤ 를 먹고 위로!',
    hint: [480, 235], start: [461, 535], goal: [880, 108], zone: [831, 50, 100, 116],
    reach: 42,
    dots: [[185, 372], [312, 242], [775, 252], [252, 92], [498, 70]],
    plates: [
      { x: 470, y: 496, w: 120, amp: 190, period: 11, phase: 0.5 },
      { x: 575, y: 380, w: 120, amp: 115, period: 8 },
      { x: 615, y: 180, w: 120, amp: 120, period: 8, phase: 0.5 },
    ],
    walls: [
      [130, 25, 829, 25], // 천장
      [130, 25, 130, 575], // 왼쪽 벽
      [829, 25, 829, 48], // 출구 위
      [829, 168, 829, 575], // 출구 아래 오른쪽 벽
      [130, 575, 398, 575], [525, 575, 829, 575], // 바닥 (가운데는 출발 구멍)
      [405, 25, 405, 88], [591, 25, 591, 88], // ⑤ 가 있는 칸
      [205, 146, 300, 146], // ④ 받침
      [203, 297, 392, 297], [392, 245, 392, 297], // ② 를 감싼 ㄴ 모양 벽
      [740, 306, 829, 306], // ③ 받침
      [130, 420, 215, 420], // ① 받침
    ],
  },
  {
    // 여섯 칸을 뱀처럼 돈다. 칸마다 물감 통으로 색을 바꾸고, 엉뚱한 색에 닿으면 다시 칠해야 한다
    id: 'color-doors', name: '색깔 문', en: 'COLOR DOORS', kind: 'challenge',
    tip: '물감에 닿으면 공 색이 바뀌어요. 같은 색 문만 통과!',
    hint: [450, 300], start: [190, 515], goal: [893, 165], zone: [843, 95, 100, 140],
    paint: {
      pots: [[190, 420, 0], [112, 112, 1], [440, 190, 0], [530, 92, 1], [385, 495, 2], [522, 508, 1], [785, 495, 0], [640, 105, 1], [775, 225, 2]],
      gates: [
        [135, 300, 245, 300, 0], [320, 110, 320, 220, 1], [380, 300, 520, 300, 1], [580, 380, 580, 490, 2], [655, 300, 765, 300, 0], [840, 100, 840, 230, 1],
        [320, 380, 320, 490, 2], [580, 110, 580, 220, 2], // 지금 색으로는 못 지나가는 지름길
      ],
    },
    walls: [
      [60, 40, 840, 40], [60, 40, 60, 560], [60, 560, 840, 560], // 바깥
      [840, 40, 840, 100], [840, 230, 840, 560],
      [60, 300, 135, 300], [245, 300, 380, 300], [520, 300, 655, 300], [765, 300, 840, 300], // 위아래 칸 사이
      [320, 40, 320, 110], [320, 220, 320, 380], [320, 490, 320, 560],
      [580, 40, 580, 110], [580, 220, 580, 380], [580, 490, 580, 560],
    ],
  },
];
const PRACTICE_COUNT = LEVELS.filter((l) => l.kind === 'practice').length;

type Phase = 'ready' | 'play' | 'crash' | 'clear';
type Dir = 'up' | 'left' | 'right' | 'down'; // down 은 힘을 주지 않고 출발만 시킨다

interface Vec { x: number; y: number; c?: number } // c: 그때 공의 물감 색
interface Particle extends Vec { vx: number; vy: number; life: number; max: number; color: string; size: number }

interface GameState {
  level: number;
  phase: Phase;
  x: number; y: number; vx: number; vy: number;
  thrust: number;
  holdUp: boolean; holdLeft: boolean; holdRight: boolean;
  lastSide: 1 | -1; // 좌우를 함께 누르고 있으면 나중에 누른 쪽으로 간다
  startedAt: number; elapsed: number;
  trail: Vec[];
  lastTrail: Vec[];
  particles: Particle[];
  got: number; // 먹은 숫자 개수
  lit: number; // 등불을 먹은 뒤(또는 출발한 뒤) 지난 시간
  lamps: number[]; // 먹은 등불 번호
  hue: number; // 공의 물감 색 (-1 이면 아직 색이 없다)
  fuel: number; // 남은 연료 (판이 있는 스테이지만 쓴다)
  ride: number; // 지금 타고 있는 판 번호 (-1 이면 공중)
  shown: number; // 나타난 판 개수
  popAt: number; // 마지막 판이 나타난 시각 (s.clock)
  wait: number; // 순간 이동 뒤 남은 멈춤 시간
  clock: number; // 움직이는 장애물의 시계 (부딪히면 멈춘다)
}

interface Hud { level: number; phase: Phase; time: number; tries: number; best: (number | null)[]; newBest: boolean }

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const now = () => performance.now() / 1000;
// 힘 0 → 청록, 0.5 → 라임, 0.7 → 호박, 1 → 장미
const powerColor = (p: number, a = 1) => `hsla(${190 - p * 200}, 90%, 58%, ${a})`;
const fmt = (t: number) => `${t.toFixed(2)}초`;

// 우주 배경의 별: 항상 같은 자리에 뿌린다 [x, y, 크기, 반짝임 시작]
const STARS = Array.from({ length: 110 }, (_, i): [number, number, number, number] => {
  const f = (k: number) => { const v = Math.sin((i + 1) * k) * 43758.5453; return v - Math.floor(v); };
  return [f(12.9898) * W, f(78.233) * H, 0.6 + f(37.719) * 1.3, f(4.581) * Math.PI * 2];
});

// 지금 시각의 장애물 위치 (고정 + 움직이는 것)
function blocksAt(lv: Level, clock: number): [number, number, number, number][] {
  const moving = (lv.movers ?? []).map(({ box: [x, y, w, h], dx, dy, period, phase = 0 }): [number, number, number, number] => {
    const k = Math.sin((clock / period + phase) * Math.PI * 2);
    return [x + dx * k, y + dy * k, w, h];
  });
  return [...(lv.blocks ?? []), ...moving];
}

// 지금 시각의 판 가운데 x 와 옆으로 가는 빠르기
function plateAt({ x, amp, period, phase = 0 }: Plate, clock: number) {
  const a = (clock / period + phase) * Math.PI * 2;
  return { cx: x + amp * Math.sin(a), vx: ((amp * Math.PI * 2) / period) * Math.cos(a) };
}

function segDist(px: number, py: number, [x1, y1, x2, y2]: Seg) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / len2, 0, 1);
  return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
}

function freshState(level: number): GameState {
  const [x, y] = LEVELS[level].start;
  return {
    level, phase: 'ready', x, y, vx: 0, vy: 0, thrust: HOVER, // 처음엔 제자리에 뜰 만큼 힘을 채워 두고 출발
    holdUp: false, holdLeft: false, holdRight: false, lastSide: 1,
    startedAt: 0, elapsed: 0, trail: [{ x, y }], lastTrail: [], particles: [], got: 0, lit: 0, lamps: [], hue: -1, fuel: FUEL_MAX, ride: -1, shown: 1, popAt: 0, wait: 0, clock: 0,
  };
}

// 스테이지가 바뀐 뒤 처음 열 때 한 번: 옛 기록을 새 자리로 옮긴다
function moveOldRecords() {
  const read = (key: string) => {
    const v: unknown = JSON.parse(localStorage.getItem(key) || '[]');
    return LEVELS.map((_, i) => (Array.isArray(v) && typeof v[i] === 'number' ? (v[i] as number) : null));
  };
  let v = read(V3_BEST_KEY);
  if (localStorage.getItem(V3_BEST_KEY) === null) {
    // v2: 도전 2 와 3 의 순서가 지금과 반대
    const a = PRACTICE_COUNT + 1, b = PRACTICE_COUNT + 2;
    v = read(V2_BEST_KEY);
    [v[a], v[b]] = [v[b], v[a]];
    const last = localStorage.getItem(STAGE_KEY);
    if (last === String(a)) localStorage.setItem(STAGE_KEY, String(b));
    else if (last === String(b)) localStorage.setItem(STAGE_KEY, String(a));
  }
  v[PRACTICE_COUNT - 1] = null; // 익히기 4 는 새 도면으로 바뀌어 옛 기록을 쓰지 않는다
  localStorage.setItem(BEST_KEY, JSON.stringify(v));
}

function loadBest(): (number | null)[] {
  try {
    if (localStorage.getItem(BEST_KEY) === null) moveOldRecords();
    const v: unknown = JSON.parse(localStorage.getItem(BEST_KEY) || '[]');
    if (Array.isArray(v)) return LEVELS.map((_, i) => (typeof v[i] === 'number' ? (v[i] as number) : null));
  } catch { /* 무시 */ }
  return LEVELS.map(() => null);
}

export default function BallPass() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const logoRef = useRef<HTMLSpanElement>(null);
  const gaugeRef = useRef<HTMLDivElement>(null);
  const padsRef = useRef<HTMLDivElement>(null);
  const upPadRef = useRef<HTMLDivElement>(null); // 가운데 칸(힘 버튼): 화면 버튼의 좌우 경계를 잰다
  const touchRef = useRef(new Map<number, Dir[]>()); // 화면을 누르고 있는 손가락마다 눌린 버튼
  const gaugeNumRef = useRef<HTMLSpanElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const st = useRef<GameState>(freshState(0));
  const triesRef = useRef(0);
  const bestRef = useRef<(number | null)[]>(LEVELS.map(() => null));
  const fontRef = useRef('sans-serif');
  const fsRef = useRef(1); // 좁은 화면에서 캔버스 글자를 키우는 배율
  const [hud, setHud] = useState<Hud>({ level: 0, phase: 'ready', time: 0, tries: 0, best: LEVELS.map(() => null), newBest: false });

  const [run, setRun] = useState<Run | null>(null); // 방금 탈출한 판. 랭킹에 올린다
  const ranking = useRanking(LEVELS[hud.level].id, run);
  const nameRef = useRef<HTMLInputElement>(null);
  const rankRef = useRef<HTMLDivElement>(null);

  const musicRef = useRef<SuspenseMusic | null>(null);
  const [musicOn, setMusicOn] = useState(true);

  const syncHud = useCallback((newBest = false) => {
    const s = st.current;
    setHud({ level: s.level, phase: s.phase, time: s.elapsed, tries: triesRef.current, best: bestRef.current.slice(), newBest });
  }, []);

  /* ---------- 조작 ---------- */

  const setKey = useCallback((key: Dir, on: boolean) => {
    const s = st.current;
    if (key === 'up') s.holdUp = on;
    if (key === 'left') { if (on && !s.holdLeft) s.lastSide = -1; s.holdLeft = on; }
    if (key === 'right') { if (on && !s.holdRight) s.lastSide = 1; s.holdRight = on; }
    // 처음 누르는 순간 출발
    if (on && s.phase === 'ready') {
      s.phase = 'play';
      s.startedAt = now();
      syncHud();
    }
  }, [syncHud]);

  const restart = useCallback((level?: number) => {
    const s = st.current;
    const lv = level ?? s.level;
    const keep = s.level === lv ? (s.trail.length > 1 ? s.trail : s.lastTrail) : [];
    if (lv !== s.level) triesRef.current = 0;
    st.current = freshState(lv);
    try { localStorage.setItem(STAGE_KEY, String(lv)); } catch { /* 저장 못 해도 게임은 계속 */ }
    st.current.lastTrail = keep;
    syncHud();
  }, [syncHud]);

  const nextLevel = useCallback(() => {
    restart((st.current.level + 1) % LEVELS.length);
  }, [restart]);

  /* ---------- 한 프레임 진행 ---------- */

  const burst = (x: number, y: number, colors: string[], n: number) => {
    const s = st.current;
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(60, 380);
      s.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: rand(0.5, 1.2), color: colors[i % colors.length], size: rand(2, 4.5) });
    }
  };

  const crash = useCallback(() => {
    const s = st.current;
    s.phase = 'crash';
    s.elapsed = now() - s.startedAt;
    triesRef.current += 1;
    burst(s.x, s.y, ['#F43F5E', '#FACC15', '#EEF2FA'], 40);
    syncHud();
  }, [syncHud]);

  const clear = useCallback(() => {
    const s = st.current;
    s.phase = 'clear';
    s.elapsed = now() - s.startedAt;
    const [gx, gy] = LEVELS[s.level].goal;
    burst(gx, gy, ['#22D3EE', '#A3E635', '#FACC15'], 50);
    const prev = bestRef.current[s.level];
    let newBest = false;
    if (prev === null || s.elapsed < prev) {
      bestRef.current[s.level] = s.elapsed;
      newBest = true;
      try { localStorage.setItem(BEST_KEY, JSON.stringify(bestRef.current)); } catch { /* 저장 못 해도 게임은 계속 */ }
    }
    syncHud(newBest);
    // 화면에 보이는 시간(0.01초 단위) 그대로 올린다
    setRun({ stage: LEVELS[s.level].id, ms: Math.round(Number(s.elapsed.toFixed(2)) * 1000) });
  }, [syncHud]);

  const step = useCallback((dt: number) => {
    const s = st.current;
    const lv = LEVELS[s.level];

    if (s.phase === 'ready' || s.phase === 'play') s.clock += dt;
    if (s.phase === 'play' && s.wait > 0) {
      // 순간 이동 직후: 새 자리를 알아볼 틈을 준다
      s.wait -= dt;
    } else if (s.phase === 'play') {
      // 힘 더하기 / 빼기
      const dry = !!lv.fuel && s.fuel <= 0; // 연료가 없으면 눌러도 힘이 나지 않는다
      s.thrust = clamp(s.thrust + (s.holdUp && !dry ? CHARGE_UP : -CHARGE_DOWN) * dt, 0, 1);
      if (lv.fuel && s.ride < 0) s.fuel = Math.max(0, s.fuel - s.thrust * dt);
      // 판을 타고 있으면 판의 움직임을 빼고 계산한 뒤 다시 더한다 (가만히 있으면 판과 같이 간다)
      const carry = lv.plates && s.ride >= 0 ? plateAt(lv.plates[s.ride], s.clock).vx : 0;
      s.vx -= carry;
      const side = s.holdRight && s.holdLeft ? s.lastSide : (s.holdRight ? 1 : 0) - (s.holdLeft ? 1 : 0);
      const glide = side !== 0 && !s.holdUp && s.ride < 0;
      s.vy += (GRAVITY * (glide ? GLIDE_G : 1) - s.thrust * THRUST_MAX) * dt;
      s.vy *= 1 - VY_DRAG * dt;
      if (glide && s.vy > GLIDE_FALL) s.vy += (GLIDE_FALL - s.vy) * Math.min(1, 10 * dt);
      if (glide && s.vy < -GLIDE_RISE) s.vy += (-GLIDE_RISE - s.vy) * Math.min(1, 20 * dt);
      if (side) s.vx += side * (s.vx * side < 0 ? SIDE_ACCEL + SIDE_TURN : SIDE_ACCEL) * dt;
      else s.vx *= 1 - (s.ride >= 0 ? SIDE_DRAG * 3 : SIDE_DRAG) * dt;
      s.vx = clamp(s.vx, -SIDE_MAX, SIDE_MAX) + carry;
      s.vy = clamp(s.vy, -VY_UP_MAX, VY_DOWN_MAX);
      s.x += s.vx * dt;
      const feet = s.y + BALL_R;
      s.y += s.vy * dt;

      // 판: 위에서 내려오다 윗면에 닿으면 올라탄다. 처음 타는 판이면 다음 판이 나타난다
      if (lv.plates) {
        s.ride = s.vy < 0 ? -1 : lv.plates.findIndex((p, i) => i < s.shown && feet <= p.y + 0.5 && s.y + BALL_R >= p.y
          && Math.abs(s.x - plateAt(p, s.clock).cx) <= p.w / 2 + 3);
        if (s.ride >= 0) {
          s.y = lv.plates[s.ride].y - BALL_R;
          s.vy = 0;
          s.fuel = Math.min(FUEL_MAX, s.fuel + (FUEL_MAX / FUEL_FILL) * dt);
          if (s.ride === s.shown - 1 && s.shown < lv.plates.length) {
            s.shown += 1;
            s.popAt = s.clock;
            const np = lv.plates[s.shown - 1];
            burst(plateAt(np, s.clock).cx, np.y, ['#A3E635', '#22D3EE', '#EEF2FA'], 26);
            musicRef.current?.chime();
          }
        }
      }

      const last = s.trail[s.trail.length - 1];
      if (!last || Math.hypot(last.x - s.x, last.y - s.y) > 3) s.trail.push({ x: s.x, y: s.y, c: s.hue });

      // 힘을 줄 때 아래로 뿜는 불꽃
      if (s.thrust > 0.05 && Math.random() < s.thrust * 0.5) {
        s.particles.push({ x: s.x + rand(-3, 3), y: s.y + BALL_R, vx: rand(-20, 20), vy: rand(60, 160) * s.thrust, life: 0, max: rand(0.2, 0.4), color: powerColor(s.thrust), size: rand(1.5, 3) });
      }

      // 벽 · 화면 끝에 닿으면 아웃, 출구에 닿으면 성공
      const hitWall = lv.walls.some((w) => segDist(s.x, s.y, w) <= HIT_R + WALL_HALF)
        || (lv.paint?.gates.some(([x1, y1, x2, y2, c]) => c !== s.hue && segDist(s.x, s.y, [x1, y1, x2, y2]) <= HIT_R + GATE_HALF) ?? false)
        || blocksAt(lv, s.clock).some(([bx, by, bw, bh]) => Math.hypot(s.x - clamp(s.x, bx, bx + bw), s.y - clamp(s.y, by, by + bh)) <= HIT_R);
      const out = s.x < HIT_R || s.x > W - HIT_R || s.y < HIT_R || s.y > H - HIT_R;
      // 등불: 순서 없이 먹을 수 있고, 먹으면 다시 밝아진다
      s.lit += dt;
      lv.lamps?.forEach(([lx, ly], i) => {
        if (s.lamps.includes(i) || Math.hypot(s.x - lx, s.y - ly) > DOT_R + BALL_R) return;
        s.lamps.push(i);
        s.lit = 0;
        burst(lx, ly, ['#F59E0B', '#FACC15', '#FDBA74'], 26);
        musicRef.current?.chime();
      });
      // 물감 통: 닿으면 공의 색이 바뀐다 (몇 번이고 다시 쓸 수 있다)
      for (const [px, py, c] of lv.paint?.pots ?? []) {
        if (c === s.hue || Math.hypot(s.x - px, s.y - py) > DOT_R + BALL_R) continue;
        s.hue = c;
        burst(s.x, s.y, [HUES[c], HUES[c], HUES_DARK[c]], 34);
        musicRef.current?.chime();
      }
      // 다음 차례 숫자만 먹을 수 있다
      const dots = lv.dots ?? [];
      const nd = dots[s.got];
      if (nd && Math.hypot(s.x - nd[0], s.y - nd[1]) <= (lv.reach ?? NUM_R + BALL_R)) {
        s.got += 1;
        s.fuel = Math.min(FUEL_MAX, s.fuel + FUEL_MAX * FUEL_DOT);
        burst(nd[0], nd[1], ['#FACC15', '#FDE68A', '#EEF2FA'], 24);
      }
      if (hitWall || out) crash();
      else if (lv.warp && Math.hypot(s.x - lv.warp.from[0], s.y - lv.warp.from[1]) <= WARP_R) {
        burst(s.x, s.y, ['#C084FC', '#22D3EE', '#EEF2FA'], 30);
        [s.x, s.y] = lv.warp.to;
        s.vx = 0; s.vy = 0; s.thrust = HOVER; s.wait = WARP_WAIT;
        s.trail.push({ x: NaN, y: NaN }, { x: s.x, y: s.y }); // 지나온 길 선을 끊는다
        burst(s.x, s.y, ['#C084FC', '#22D3EE', '#EEF2FA'], 30);
        musicRef.current?.warp();
      }
      else if (s.got >= dots.length && (lv.zone
        ? s.x >= lv.zone[0] && s.x <= lv.zone[0] + lv.zone[2] && s.y >= lv.zone[1] && s.y <= lv.zone[1] + lv.zone[3]
        : Math.hypot(s.x - lv.goal[0], s.y - lv.goal[1]) <= (lv.goalR ?? GOAL_R) + BALL_R * 0.4)) clear();
    } else if (s.phase === 'crash' || s.phase === 'clear') {
      s.thrust = Math.max(0, s.thrust - CHARGE_DOWN * dt);
    }

    for (const p of s.particles) {
      p.life += dt;
      p.vy += 300 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    s.particles = s.particles.filter((p) => p.life < p.max);
  }, [clear, crash]);

  /* ---------- 그리기 ---------- */

  const draw = useCallback((ctx: CanvasRenderingContext2D) => {
    const s = st.current;
    const lv = LEVELS[s.level];
    const font = fontRef.current;
    const fs = fsRef.current;
    const t = now();

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, lv.paint ? '#FFF6DF' : '#0A1022');
    bg.addColorStop(1, lv.paint ? '#FDEBC4' : '#111A30');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    if (lv.space) {
      for (const [x, y, r, ph] of STARS) {
        ctx.fillStyle = `rgba(220,228,250,${0.4 + Math.sin(t * 1.5 + ph) * 0.25})`;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
    }

    ctx.strokeStyle = lv.paint ? 'rgba(120,90,40,0.08)' : 'rgba(170,180,203,0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 40) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); }
    for (let y = 0; y <= H; y += 40) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
    ctx.stroke();

    // 화면 끝도 벽
    ctx.strokeStyle = 'rgba(244,63,94,0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, W - 2, H - 2);

    // 지나온 길(도면의 연필 선처럼)
    const path = (pts: Vec[], color: string, width: number) => {
      if (pts.length < 2) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        if (Number.isNaN(pts[i].x)) continue;
        if (Number.isNaN(pts[i - 1].x)) ctx.moveTo(pts[i].x, pts[i].y);
        else ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.stroke();
    };
    if (lv.paint) {
      // 공이 지나간 자리가 그 색으로 칠해진다
      const brush = (pts: Vec[], alpha: number) => {
        ctx.save();
        ctx.globalAlpha = alpha;
        for (let i = 0; i < pts.length - 1;) {
          const c = pts[i].c ?? -1;
          let j = i + 1;
          while (j < pts.length - 1 && (pts[j].c ?? -1) === c) j++;
          path(pts.slice(i, j + 1), c < 0 ? '#CDBB93' : HUES[c], c < 0 ? 3 : 10);
          i = j;
        }
        ctx.restore();
      };
      if (s.phase === 'ready') brush(s.lastTrail, 0.18);
      brush(s.trail, 0.42);
    } else {
      if (s.phase === 'ready') path(s.lastTrail, 'rgba(170,180,203,0.22)', 1.5);
      path(s.trail, s.phase === 'crash' ? 'rgba(244,63,94,0.5)' : 'rgba(34,211,238,0.4)', 2);
    }

    // 동굴 바위
    for (const pts of lv.rocks ?? []) {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#2B2431');
      g.addColorStop(1, '#1D1A26');
      ctx.fillStyle = g;
      ctx.beginPath();
      pts.forEach(([x, y], i) => { if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.closePath();
      ctx.fill();
    }

    // 행성
    for (const { x, y, r } of lv.planets ?? []) {
      const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
      g.addColorStop(0, '#6D7BD8');
      g.addColorStop(0.6, '#3B3F94');
      g.addColorStop(1, '#1B1B4B');
      ctx.save();
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.strokeStyle = 'rgba(238,242,250,0.1)';
      ctx.lineWidth = r * 0.13;
      for (const k of [-0.5, -0.08, 0.42]) {
        ctx.beginPath(); ctx.ellipse(x, y + r * k, r * 1.1, r * 0.2, -0.25, 0, Math.PI); ctx.stroke();
      }
      ctx.restore();
    }

    // 벽
    ctx.save();
    ctx.shadowColor = lv.lamps ? 'rgba(251,146,60,0.45)' : 'rgba(34,211,238,0.55)';
    ctx.shadowBlur = lv.paint ? 0 : 12;
    ctx.strokeStyle = lv.paint ? '#3A2E4D' : lv.lamps ? '#D6A77A' : '#7DE3F4';
    ctx.lineJoin = 'round';
    ctx.lineWidth = WALL_HALF * 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of lv.walls) { ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); }
    ctx.stroke();
    ctx.restore();

    // 색깔 문과 물감 통. 색을 가리기 어려운 사람도 알아보게 ●▲■ 모양을 함께 그린다
    if (lv.paint) {
      const mark = (x: number, y: number, c: Hue, k: number) => {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        if (c === 0) ctx.arc(x, y, k * 0.9, 0, Math.PI * 2);
        else if (c === 1) { ctx.moveTo(x, y - k * 1.05); ctx.lineTo(x + k, y + k * 0.75); ctx.lineTo(x - k, y + k * 0.75); ctx.closePath(); }
        else ctx.rect(x - k * 0.8, y - k * 0.8, k * 1.6, k * 1.6);
        ctx.fill();
      };
      for (const [x1, y1, x2, y2, c] of lv.paint.gates) {
        const open = c === s.hue;
        ctx.save();
        ctx.lineCap = 'butt';
        if (open) {
          ctx.globalAlpha = 0.55;
          ctx.setLineDash([6, 9]);
          ctx.lineDashOffset = -t * 18;
        } else {
          ctx.strokeStyle = HUES_DARK[c];
          ctx.lineWidth = GATE_HALF * 2 + 3;
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        }
        ctx.strokeStyle = HUES[c];
        ctx.lineWidth = open ? 4 : GATE_HALF * 2;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.setLineDash([]);
        if (!open) {
          const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
          ctx.fillStyle = HUES[c];
          ctx.strokeStyle = HUES_DARK[c];
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(mx, my, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          mark(mx, my, c, 5.5);
        }
        ctx.restore();
      }
      lv.paint.pots.forEach(([px, py, c], i) => {
        // 물감이 튄 자국 + 물감 방울
        ctx.fillStyle = HUES[c];
        ctx.globalAlpha = 0.16;
        for (let k = 0; k < 7; k++) {
          const a = i * 1.7 + k * 0.9, q = 19 + ((i * 5 + k * 7) % 11);
          ctx.beginPath(); ctx.arc(px + Math.cos(a) * q, py + Math.sin(a) * q, 5 + ((i + k * 3) % 7), 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = c === s.hue ? 0.45 : 1;
        ctx.strokeStyle = HUES_DARK[c];
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(px, py, DOT_R * (c === s.hue ? 1 : 1 + Math.sin(t * 3 + i) * 0.05), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        mark(px, py, c, 7.5);
        ctx.globalAlpha = 1;
      });
    }

    // 순간 이동 문: 들어가는 문은 소용돌이, 나오는 문은 점선 고리
    if (lv.warp) {
      const [ax, ay] = lv.warp.from, [bx, by] = lv.warp.to;
      ctx.save();
      ctx.shadowColor = 'rgba(192,132,252,0.9)';
      ctx.shadowBlur = 18;
      ctx.fillStyle = 'rgba(126,34,206,0.45)';
      ctx.beginPath(); ctx.arc(ax, ay, WARP_R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#C084FC';
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 3; i++) {
        const a = t * 3 + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        for (let k = 0; k <= 12; k++) {
          const r = (WARP_R * k) / 12, q = a + k * 0.22;
          if (k) ctx.lineTo(ax + Math.cos(q) * r, ay + Math.sin(q) * r); else ctx.moveTo(ax, ay);
        }
        ctx.stroke();
      }
      ctx.setLineDash([5, 6]);
      ctx.lineDashOffset = t * 20;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(bx, by, WARP_R, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#D8B4FE';
      ctx.font = `600 ${11 * fs}px ${font}`;
      ctx.textAlign = 'center';
      ctx.fillText('워프 WARP', ax, ay - WARP_R - 8);
    }

    // 올라타는 판: 오가는 길은 점선, 새로 나타난 판은 커지며 나온다
    lv.plates?.slice(0, s.shown).forEach((p, i) => {
      const { cx, vx } = plateAt(p, s.clock);
      const pop = i > 0 && i === s.shown - 1 ? clamp((s.clock - s.popAt) / 0.35, 0.1, 1) : 1;
      const on = s.ride === i, w = p.w * pop;
      ctx.strokeStyle = 'rgba(163,230,53,0.22)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 6]);
      ctx.beginPath(); ctx.moveTo(p.x - p.amp - p.w / 2, p.y + PLATE_H / 2); ctx.lineTo(p.x + p.amp + p.w / 2, p.y + PLATE_H / 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.save();
      ctx.shadowColor = on ? 'rgba(250,204,21,0.9)' : 'rgba(163,230,53,0.7)';
      ctx.shadowBlur = on ? 20 : 12;
      ctx.fillStyle = on ? '#FACC15' : '#A3E635';
      roundRect(ctx, cx - w / 2, p.y, w, PLATE_H, 5);
      ctx.fill();
      ctx.restore();
      // 가는 쪽을 알려 주는 화살촉
      const d = vx < 0 ? -1 : 1;
      ctx.strokeStyle = 'rgba(10,16,34,0.7)';
      ctx.lineWidth = 2;
      for (const k of [-10, 0, 10]) {
        ctx.beginPath(); ctx.moveTo(cx + k * pop - d * 2, p.y + 3); ctx.lineTo(cx + k * pop + d * 2, p.y + 6); ctx.lineTo(cx + k * pop - d * 2, p.y + 9); ctx.stroke();
      }
    });

    // 연료통: 왼쪽 빈자리에 세워 그린다
    if (lv.fuel) {
      const f = s.fuel / FUEL_MAX, x = 52, y = 190, w = 26, h = 230;
      const low = f < 0.3, col = low ? '#F43F5E' : f < 0.6 ? '#FACC15' : '#22D3EE';
      ctx.fillStyle = '#16203A';
      roundRect(ctx, x, y, w, h, 8); ctx.fill();
      ctx.globalAlpha = low ? 0.65 + Math.sin(t * 14) * 0.35 : 1;
      ctx.fillStyle = col;
      if (f > 0.02) { roundRect(ctx, x + 3, y + 3 + (h - 6) * (1 - f), w - 6, (h - 6) * f, Math.min(6, ((h - 6) * f) / 2)); ctx.fill(); }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = low ? '#F43F5E' : 'rgba(170,180,203,0.5)';
      ctx.lineWidth = 1.5;
      roundRect(ctx, x, y, w, h, 8); ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = low ? '#FB7185' : '#AAB4CB';
      ctx.font = `600 ${13 * fs}px ${font}`;
      ctx.fillText('연료', x + w / 2, y - 12);
    }

    // 체크무늬 장애물
    for (const { box: [x, y, w, h], dx, dy } of lv.movers ?? []) {
      // 오가는 길을 점선으로
      ctx.strokeStyle = 'rgba(244,63,94,0.3)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 6]);
      ctx.beginPath(); ctx.moveTo(x + w / 2 - dx, y + h / 2 - dy); ctx.lineTo(x + w / 2 + dx, y + h / 2 + dy); ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const [bx, by, bw, bh] of blocksAt(lv, s.clock)) {
      const c = Math.min(bw, bh) / 2;
      ctx.save();
      ctx.shadowColor = 'rgba(244,63,94,0.6)';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#0A1022';
      ctx.fillRect(bx, by, bw, bh);
      ctx.restore();
      ctx.fillStyle = '#F43F5E';
      for (let r = 0; r * c < bh - 0.5; r++) for (let k = 0; k * c < bw - 0.5; k++) {
        if ((r + k) % 2 === 0) ctx.fillRect(bx + k * c, by + r * c, Math.min(c, bw - k * c), Math.min(c, bh - r * c));
      }
      ctx.strokeStyle = '#F43F5E';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx, by, bw, bh);
    }

    // 숫자: 다음 차례는 반짝이고, 먹은 것은 흐리게 체크
    (lv.dots ?? []).forEach(([dx, dy], i) => {
      const eaten = i < s.got, next = i === s.got;
      if (next && lv.reach) {
        // 공이 이 고리에 닿기만 해도 먹는다
        ctx.strokeStyle = 'rgba(250,204,21,0.6)';
        ctx.fillStyle = 'rgba(250,204,21,0.12)';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(dx, dy, lv.reach - BALL_R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      ctx.save();
      ctx.globalAlpha = eaten ? 0.25 : next ? 1 : 0.55;
      if (next) { ctx.shadowColor = 'rgba(250,204,21,0.8)'; ctx.shadowBlur = 16; }
      ctx.fillStyle = eaten ? '#3A4560' : next ? '#FACC15' : '#AAB4CB';
      ctx.beginPath(); ctx.arc(dx, dy, NUM_R * (next ? 1 + Math.sin(t * 5) * 0.08 : 1), 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.globalAlpha = eaten ? 0.4 : 1;
      ctx.fillStyle = '#0A1022';
      ctx.font = `bold ${22}px ${font}`;
      ctx.textAlign = 'center';
      ctx.fillText(eaten ? '✓' : String(i + 1), dx, dy + 8);
      ctx.globalAlpha = 1;
    });
    const locked = s.got < (lv.dots?.length ?? 0);

    // 출구
    const [gx, gy] = lv.goal;
    const pulse = 1 + Math.sin(t * 4) * 0.08;
    ctx.save();
    ctx.shadowColor = 'rgba(163,230,53,0.7)';
    ctx.shadowBlur = lv.paint ? 0 : 18;
    ctx.strokeStyle = lv.paint ? '#3F8F12' : '#A3E635';
    if (locked) ctx.globalAlpha = 0.35;
    if (lv.zone) {
      // 통로 끝의 출구 칸: 여기로 빠져나가면 성공
      const [zx, zy, zw, zh] = lv.zone;
      ctx.fillStyle = `rgba(163,230,53,${0.12 + Math.sin(t * 4) * 0.05})`;
      ctx.fillRect(zx, zy, zw, zh);
      ctx.setLineDash([6, 6]);
      ctx.lineDashOffset = -t * 20;
      ctx.lineWidth = 2;
      ctx.strokeRect(zx, zy, zw, zh);
      ctx.setLineDash([]);
    } else {
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(gx, gy, (lv.goalR ?? GOAL_R) * pulse, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(163,230,53,0.25)';
      ctx.beginPath(); ctx.arc(gx, gy, (lv.goalR ?? GOAL_R) * 0.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = lv.paint ? '#2F6F0C' : '#A3E635';
    ctx.font = `600 ${11 * fs}px ${font}`;
    ctx.textAlign = 'center';
    if (lv.zone) ctx.fillText('출구 EXIT', lv.zone[0] + lv.zone[2] / 2, lv.zone[1] + lv.zone[3] / 2 + 4);
    else ctx.fillText('출구 EXIT', gx, lv.goalR ? gy + 4 : gy - GOAL_R - 8);
    if (locked && lv.zone) {
      ctx.font = `600 ${10 * fs}px ${font}`;
      ctx.fillText(`🔒 숫자 ${s.got}/${lv.dots!.length}`, lv.zone[0] + lv.zone[2] / 2, lv.zone[1] + lv.zone[3] / 2 + 4 + 16 * fs);
    }
    ctx.globalAlpha = 1;

    // 출발점
    const [sx, sy] = lv.start;
    ctx.strokeStyle = lv.paint ? 'rgba(58,46,77,0.4)' : 'rgba(238,242,250,0.25)';
    ctx.setLineDash([3, 4]);
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(sx, sy, BALL_R + 7, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);

    // 공
    if (s.phase !== 'crash') {
      const g = ctx.createRadialGradient(s.x - 3, s.y - 3, 1, s.x, s.y, BALL_R);
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(0.45, !lv.paint ? '#FDE68A' : s.hue < 0 ? '#F4EFE6' : HUES[s.hue]);
      g.addColorStop(1, !lv.paint ? '#F59E0B' : s.hue < 0 ? '#CFC6B5' : HUES_DARK[s.hue]);
      ctx.save();
      ctx.shadowColor = powerColor(s.thrust, 0.9);
      ctx.shadowBlur = lv.paint ? 0 : 10 + s.thrust * 16;
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(s.x, s.y, BALL_R, 0, Math.PI * 2); ctx.fill();
      if (lv.paint) { ctx.strokeStyle = '#3A2E4D'; ctx.lineWidth = 2; ctx.stroke(); }
      ctx.restore();
      if (s.thrust > 0.01) {
        ctx.strokeStyle = powerColor(s.thrust);
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(s.x, s.y, BALL_R + 6, -Math.PI / 2, -Math.PI / 2 + s.thrust * Math.PI * 2); ctx.stroke();
        ctx.lineCap = 'butt';
      }
    }

    // 연료가 줄면 공 밑에도 작은 막대로 알려 준다
    if (lv.fuel && s.phase === 'play' && s.fuel < FUEL_MAX * 0.6) {
      const f = s.fuel / FUEL_MAX;
      ctx.fillStyle = 'rgba(10,16,34,0.85)';
      ctx.fillRect(s.x - 17, s.y - 29, 34, 6);
      ctx.fillStyle = f < 0.3 ? '#F43F5E' : '#FACC15';
      ctx.fillRect(s.x - 16, s.y - 28, 32 * f, 4);
    }

    for (const p of s.particles) {
      ctx.globalAlpha = Math.max(0, 1 - p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 어두운 판: 공 둘레만 남기고 덮은 뒤, 등불은 어둠 위로 빛나게 그린다
    if (lv.lamps) {
      if (s.phase === 'play') {
        const r = LIGHT_MIN + (LIGHT_MAX - LIGHT_MIN) * Math.max(0, 1 - s.lit / LIGHT_TIME) + Math.sin(t * 9) * 2;
        const dark = Math.min(1, (t - s.startedAt) / 1.2) * 0.97;
        const g = ctx.createRadialGradient(s.x, s.y, r * 0.5, s.x, s.y, r);
        g.addColorStop(0, 'rgba(3,4,9,0)');
        g.addColorStop(1, `rgba(3,4,9,${dark})`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
      lv.lamps.forEach(([lx, ly], i) => {
        if (s.lamps.includes(i)) return;
        const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 46 + Math.sin(t * 6 + i) * 4);
        glow.addColorStop(0, 'rgba(251,146,60,0.55)');
        glow.addColorStop(1, 'rgba(251,146,60,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(lx - 52, ly - 52, 104, 104);
        // 등불 몸통과 불꽃
        ctx.strokeStyle = '#FDBA74';
        ctx.lineWidth = 2;
        ctx.strokeRect(lx - 8, ly - 9, 16, 19);
        ctx.beginPath(); ctx.arc(lx, ly - 10, 5, Math.PI, 0); ctx.stroke();
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath(); ctx.ellipse(lx, ly + 1, 3.5, 6 + Math.sin(t * 11 + i), 0, 0, Math.PI * 2); ctx.fill();
      });
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = lv.paint ? 'rgba(58,46,77,0.75)' : 'rgba(170,180,203,0.7)';
    ctx.font = `600 ${12 * fs}px ${font}`;
    ctx.fillText(lv.kind === 'practice' ? `PRACTICE · ${lv.name}` : `STAGE ${s.level + 1 - PRACTICE_COUNT} · ${lv.name}`, W - 14, H - 14);

    // 시작 안내
    if (s.phase === 'ready' && s.clock < TIP_TIME) {
      const fade = Math.min(1, (TIP_TIME - s.clock) / 0.4); // 마지막 0.4초 동안 흐려진다
      ctx.globalAlpha = fade;
      const [hx, hy0] = lv.hint;
      const sub = '누를수록 힘이 차고, 떼면 빠져요 · 벽에 닿으면 게임 아웃';
      // 글자가 화면보다 길면 글자 크기를 줄여 상자 안에 맞춘다
      let big = 19 * fs, small = 12 * fs;
      ctx.font = `${big}px ${font}`;
      const w1 = ctx.measureText(lv.tip).width;
      ctx.font = `600 ${small}px ${font}`;
      const w2 = ctx.measureText(sub).width;
      const k = Math.min(1, (W - 60) / Math.max(w1, w2));
      big *= k; small *= k;
      const bw = Math.max(w1, w2) * k + 40, bh = big + small + 34;
      const bx = clamp(hx - bw / 2, 10, W - bw - 10);
      const by = clamp(hy0 - bh / 2, 10, H - bh - 10);
      ctx.fillStyle = 'rgba(7,10,18,0.8)';
      roundRect(ctx, bx, by, bw, bh, 12);
      ctx.fill();
      const cx = bx + bw / 2;
      ctx.globalAlpha = (0.7 + Math.sin(t * 4) * 0.25) * fade;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#EEF2FA';
      ctx.font = `${big}px ${font}`;
      ctx.fillText(lv.tip, cx, by + 14 + big * 0.85);
      ctx.font = `600 ${small}px ${font}`;
      ctx.fillStyle = '#AAB4CB';
      ctx.fillText(sub, cx, by + bh - 14);
      ctx.globalAlpha = 1;
    }
  }, []);

  /* ---------- 배경 음악 ---------- */

  useEffect(() => {
    const music = new SuspenseMusic();
    musicRef.current = music;
    let on = true;
    try { on = localStorage.getItem(MUSIC_KEY) !== 'off'; } catch { /* 무시 */ }
    music.setEnabled(on, false);
    setMusicOn(on);
    // 브라우저가 첫 입력 전에는 소리를 막으므로, 처음 누를 때 시작한다
    const unlock = () => music.unlock();
    const hide = () => music.setHidden(document.hidden);
    const events = ['keydown', 'pointerdown', 'pointerup', 'click'] as const;
    for (const e of events) window.addEventListener(e, unlock);
    document.addEventListener('visibilitychange', hide);
    return () => {
      for (const e of events) window.removeEventListener(e, unlock);
      document.removeEventListener('visibilitychange', hide);
      music.dispose();
      musicRef.current = null;
    };
  }, []);

  const toggleMusic = useCallback(() => {
    const on = !musicOn;
    setMusicOn(on);
    musicRef.current?.setEnabled(on);
    try { localStorage.setItem(MUSIC_KEY, on ? 'on' : 'off'); } catch { /* 저장 못 해도 게임은 계속 */ }
  }, [musicOn]);

  /* ---------- 루프 · 크기 · 입력 ---------- */

  useEffect(() => {
    bestRef.current = loadBest();
    // 공유 링크(?stage=1 → 도전 1)로 들어오면 그 스테이지를 연다.
    // 주소는 바로 정리해서, 다른 스테이지로 옮긴 뒤 새로 고쳐도 되돌아오지 않게 한다
    const linked = Number(new URLSearchParams(window.location.search).get('stage'));
    if (Number.isInteger(linked) && linked >= 1 && linked <= LEVELS.length - PRACTICE_COUNT) {
      try { localStorage.setItem(STAGE_KEY, String(PRACTICE_COUNT + linked - 1)); } catch { /* 무시 */ }
      st.current = freshState(PRACTICE_COUNT + linked - 1);
      window.history.replaceState(window.history.state, '', window.location.pathname);
    } else try {
      const last = Number(localStorage.getItem(STAGE_KEY));
      if (Number.isInteger(last) && last > 0 && last < LEVELS.length) st.current = freshState(last);
    } catch { /* 무시 */ }
    syncHud();
    const cs = getComputedStyle(document.documentElement);
    fontRef.current = [cs.getPropertyValue('--font-black-han').trim(), cs.getPropertyValue('--font-plex-sans').trim(), 'sans-serif'].filter(Boolean).join(', ');
  }, [syncHud]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 넓은 화면(PC · 태블릿)에서는 스크롤 없이 게임이 다 보이도록 창 높이에 맞춰 폭을 줄인다
    const fitHeight = () => {
      const box = canvas.parentElement;
      if (!box) return;
      if (window.innerWidth < 640) { box.style.maxWidth = ''; return; }
      const top = box.getBoundingClientRect().top + window.scrollY;
      const pads = window.matchMedia('(pointer: coarse)').matches ? 160 : 0; // 손으로 하는 기기는 조작 버튼 자리까지 남긴다
      const room = window.innerHeight - top - pads - 16;
      box.style.maxWidth = `${Math.round(Math.max(480, (room * W) / H))}px`;
    };
    const fit = () => {
      fitHeight();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = canvas.clientWidth;
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(((cw * H) / W) * dpr);
      fsRef.current = clamp(620 / Math.max(cw, 1), 1, 1.9);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);
    if (canvas.parentElement?.parentElement) ro.observe(canvas.parentElement.parentElement); // 위쪽 버튼 줄 수가 바뀔 때
    window.addEventListener('resize', fit);

    let raf = 0;
    let last = now();
    let lastTimeText = '';
    const loop = () => {
      const t = now();
      const dt = Math.min(0.033, t - last);
      last = t;
      const sub = 4; // 얇은 벽을 뚫고 지나가지 않도록 잘게 나눠 진행
      for (let i = 0; i < sub; i++) step(dt / sub);
      const k = canvas.width / W;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      draw(ctx);

      // 게이지 · 시간 · 로고는 React 를 거치지 않고 바로 바꾼다
      const s = st.current;
      const p = s.thrust;
      if (gaugeRef.current) gaugeRef.current.style.transform = `scaleX(${p.toFixed(3)})`;
      if (gaugeNumRef.current) gaugeNumRef.current.textContent = String(Math.round(p * 100));
      // 벽에 가까울수록 음악이 조여 온다
      const music = musicRef.current;
      if (music) {
        music.setMood(s.phase);
        let near = Infinity;
        if (s.phase === 'play') {
          const lv = LEVELS[s.level];
          for (const w of lv.walls) near = Math.min(near, segDist(s.x, s.y, w));
          for (const [x1, y1, x2, y2, c] of lv.paint?.gates ?? []) if (c !== s.hue) near = Math.min(near, segDist(s.x, s.y, [x1, y1, x2, y2]));
          for (const [bx, by, bw, bh] of blocksAt(lv, s.clock)) near = Math.min(near, Math.hypot(s.x - clamp(s.x, bx, bx + bw), s.y - clamp(s.y, by, by + bh)));
        }
        music.setDanger(clamp(1 - (near - BALL_R) / 45, 0, 1));
      }
      const tt = fmt(s.phase === 'play' ? t - s.startedAt : s.elapsed);
      if (timeRef.current && tt !== lastTimeText) { timeRef.current.textContent = tt; lastTimeText = tt; }
      const logo = logoRef.current;
      if (logo) {
        const live = s.phase === 'play';
        logo.dataset.live = String(live);
        if (live) logo.style.setProperty('--fill', p.toFixed(3));
        else logo.style.removeProperty('--fill');
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('resize', fit); };
  }, [draw, step]);

  useEffect(() => {
    const map = (code: string): Dir | null =>
      code === 'Space' || code === 'ArrowUp' || code === 'KeyW' ? 'up'
        : code === 'KeyA' || code === 'ArrowLeft' ? 'left'
          : code === 'KeyD' || code === 'ArrowRight' ? 'right'
            : code === 'KeyS' || code === 'ArrowDown' ? 'down' : null;
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest('[data-ranking]')) return; // 랭킹에 이름을 적는 중
      const phase = st.current.phase;
      if (e.code === 'KeyR' || (e.code === 'Enter' && phase === 'crash')) { e.preventDefault(); restart(); return; }
      if ((e.code === 'Enter' || e.code === 'KeyN') && phase === 'clear') { e.preventDefault(); nextLevel(); return; }
      if (e.code === 'KeyM') { if (!e.repeat) toggleMusic(); return; }
      const k = map(e.code);
      if (!k) return;
      e.preventDefault();
      if (phase === 'crash' || phase === 'clear') return;
      setKey(k, true);
    };
    const up = (e: KeyboardEvent) => {
      const k = map(e.code);
      if (!k) return;
      if (!(e.target instanceof Element && e.target.closest('[data-ranking]'))) e.preventDefault();
      setKey(k, false);
    };
    const blur = () => { const s = st.current; s.holdUp = s.holdLeft = s.holdRight = false; };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [nextLevel, restart, setKey, toggleMusic]);

  // 화면 버튼: 손가락을 떼지 않고 옆 버튼으로 밀어도 넘어가고, 두 버튼의 경계를 누르면 둘 다 눌린다.
  // (오른손 엄지 하나로 '힘' 과 '▶' 를 함께 쓸 수 있게) 위아래로 조금 벗어나는 것은 봐준다
  const padKeys = (x: number): Dir[] => {
    const mid = upPadRef.current?.getBoundingClientRect();
    if (!mid) return [];
    const l = mid.left - 6, r = mid.right + 6; // 버튼 사이 틈의 가운데
    const keys: Dir[] = [];
    if (x < l + PAD_EDGE) keys.push('left');
    if (x > l - PAD_EDGE && x < r + PAD_EDGE) keys.push('up');
    if (x > r - PAD_EDGE) keys.push('right');
    return keys;
  };
  const touch = (id: number, next: Dir[]) => {
    const all = touchRef.current;
    const before = new Set([...all.values()].flat());
    if (next.length) all.set(id, next); else all.delete(id);
    const after = new Set([...all.values()].flat());
    for (const k of before) if (!after.has(k)) setKey(k, false);
    for (const k of after) if (!before.has(k)) setKey(k, true);
    padsRef.current?.querySelectorAll<HTMLElement>('[data-pad]').forEach((el) => { el.dataset.on = String(after.has(el.dataset.pad as Dir)); });
  };
  const pad = (key: Dir) => ({
    pad: key,
    onPointerDown: (e: RPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* 잡을 수 없는 포인터면 그냥 둔다 */ }
      const ph = st.current.phase;
      if (ph === 'crash' || ph === 'clear') return;
      touch(e.pointerId, key === 'down' ? ['down'] : padKeys(e.clientX));
    },
    onPointerMove: (e: RPointerEvent<HTMLButtonElement>) => {
      const held = touchRef.current.get(e.pointerId);
      if (!held || held[0] === 'down') return;
      const next = padKeys(e.clientX);
      if (next.join() !== held.join()) touch(e.pointerId, next);
    },
    onPointerUp: (e: RPointerEvent<HTMLButtonElement>) => touch(e.pointerId, []),
    onPointerCancel: (e: RPointerEvent<HTMLButtonElement>) => touch(e.pointerId, []),
  });

  const overlay = hud.phase === 'crash' || hud.phase === 'clear';
  const lastLevel = hud.level === LEVELS.length - 1;
  const best = hud.best[hud.level];

  return (
    <main className="relative mx-auto flex min-h-dvh w-full max-w-[1040px] flex-col gap-2.5 px-3 py-3 sm:gap-3 sm:px-6 sm:py-4">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2.5">
        <div>
          <p className="mb-2 font-mono text-[11px] tracking-[0.3em] text-ink-3 max-sm:hidden">GANDANG BALL<span className="max-sm:hidden"> · CUTTING IT CLOSE!</span></p>
          <h1 className="font-display text-[30px] sm:text-[56px]">
            <span ref={logoRef} className="logo" data-live="false" role="img" aria-label="간당간당볼">
              <span className="logo-base" aria-hidden>간당간당볼</span>
              <span className="logo-fill" aria-hidden>간당간당볼</span>
              <span className="logo-bar" aria-hidden />
            </span>
          </h1>
          <p className="mt-4 text-sm text-ink-2 max-sm:hidden">벽에 닿을 듯 말 듯! 힘을 모았다 뺐다 하며 미로를 빠져나가세요!</p>
        </div>
        <div className="flex flex-wrap items-stretch gap-2 max-sm:w-full">
        <button
          type="button"
          aria-pressed={musicOn}
          aria-label={musicOn ? '배경 음악 끄기' : '배경 음악 켜기'}
          onClick={(e) => { toggleMusic(); e.currentTarget.blur(); }}
          className={`absolute right-3 top-3 rounded-xl border px-2.5 py-1.5 text-xs transition hover:border-cyan/60 sm:static sm:px-3 sm:py-2 sm:text-sm ${musicOn ? 'border-cyan/50 bg-cyan/10 text-ink' : 'border-line bg-panel text-ink-3'}`}
        >
          ♪<span className="max-sm:hidden"> 음악</span> {musicOn ? '켜짐' : '꺼짐'} <span className="font-mono text-[11px] text-ink-3">M</span>
        </button>
        <button
          type="button"
          onClick={(e) => { rankRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); e.currentTarget.blur(); }}
          className="rounded-xl border border-line bg-panel px-3 py-2 text-sm text-ink-2 transition hover:border-cyan/60 hover:text-ink max-sm:hidden"
        >
          🏆 랭킹
        </button>
        <dl className="grid grid-cols-3 gap-2 text-center max-sm:w-full">
          <Stat label="시간" en="TIME"><span ref={timeRef} className="text-amber">0.00초</span></Stat>
          <Stat label="최고" en="BEST">{best === null ? '—' : fmt(best)}</Stat>
          <Stat label="아웃" en="OUTS">{hud.tries}</Stat>
        </dl>
        </div>
      </header>

      <nav className="flex flex-wrap items-center gap-2" aria-label="스테이지 고르기">
        {(['practice', 'challenge'] as const).map((kind) => (
          <div key={kind} className={`flex flex-wrap items-center gap-1 ${kind === 'challenge' ? 'order-last w-full' : ''}`}>
            <span className={`mr-0.5 text-xs ${kind === 'practice' ? 'text-lime' : 'text-amber'}`}>
              {kind === 'practice' ? '익히기' : '도전'} <span className="font-mono text-[10px] opacity-70 max-sm:hidden">{kind === 'practice' ? 'PRACTICE' : 'CHALLENGE'}</span>
            </span>
            {LEVELS.map((lv, i) => lv.kind !== kind ? null : (
              <button
                key={lv.en}
                type="button"
                title={`${lv.name} · ${lv.en}`}
                onClick={(e) => { restart(i); e.currentTarget.blur(); }}
                onKeyDown={(e) => { if (e.code === 'Space') e.preventDefault(); }}
                onKeyUp={(e) => { if (e.code === 'Space') e.preventDefault(); }}
                className={`cursor-pointer rounded-full border px-2 py-1 text-[13px] transition hover:border-cyan/60 ${i === hud.level ? 'border-cyan bg-cyan/10 text-ink' : 'border-line bg-panel text-ink-3 hover:text-ink'}`}
              >
                {kind === 'practice' ? i + 1 : <>{i + 1 - PRACTICE_COUNT}<span className="max-sm:sr-only">. {lv.name}</span></>}
                {hud.best[i] !== null && <span className="ml-1 text-lime">✓</span>}
              </button>
            ))}
          </div>
        ))}
        <div className="ml-auto flex min-w-[120px] flex-1 items-center gap-2 sm:min-w-[220px] sm:max-w-xs">
          <span className="font-mono text-[11px] text-ink-3">POWER</span>
          <div className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-line">
            <div ref={gaugeRef} className="absolute inset-0 origin-left rounded-full bg-gradient-to-r from-cyan via-lime to-rose" style={{ transform: 'scaleX(0)' }} />
          </div>
          <span ref={gaugeNumRef} className="w-8 text-right font-mono text-sm tabular-nums">0</span>
        </div>
      </nav>

      <section className="relative mx-auto w-full overflow-hidden rounded-2xl border border-line bg-panel shadow-[0_20px_60px_-20px_rgba(0,0,0,0.7)]">
        <canvas
          ref={canvasRef}
          className="block aspect-[8/5] w-full touch-none select-none"
          aria-label="게임 화면: 스페이스바로 위로 힘을 주고 A, D 로 좌우로 움직여 출구까지 가세요"
        />
        {overlay && (
          <div className="absolute inset-0 grid place-items-center bg-ground/70 p-1.5 sm:p-3 backdrop-blur-[2px]">
            <div className="w-full max-w-xs rounded-2xl border border-line bg-panel/95 px-4 py-2 text-center sm:max-w-sm sm:p-6">
              {hud.phase === 'crash' ? (
                <>
                  <p className="font-display text-3xl text-rose sm:text-5xl">GAME OUT</p>
                  <p className="mt-1 text-sm text-ink-2 sm:mt-2">벽이나 장애물에 부딪혔어요! · {fmt(hud.time)} 버팀</p>
                  <button type="button" onClick={() => restart()} className="mt-3 w-full rounded-xl bg-gradient-to-r from-cyan via-lime to-amber px-4 py-2.5 font-display text-lg text-ground transition hover:brightness-110 active:scale-[0.98] sm:mt-5">
                    다시하기 RETRY
                  </button>
                  <p className="mt-2 text-xs text-ink-3">R · Enter</p>
                </>
              ) : (
                <>
                  <p className="font-display text-3xl text-lime sm:text-5xl">탈출 성공!</p>
                  <p className="mt-1 font-mono text-2xl text-amber tabular-nums sm:mt-2">{fmt(hud.time)}</p>
                  <p className="mt-1 text-sm text-ink-2">{hud.newBest ? '🎉 새 최고 기록! NEW BEST' : `최고 기록 ${fmt(best ?? hud.time)}`}</p>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:mt-5">
                    <button type="button" onClick={() => restart()} className="rounded-xl border border-line px-3 py-2.5 text-sm text-ink-2 transition hover:text-ink">다시 R</button>
                    <button type="button" onClick={nextLevel} className="rounded-xl bg-gradient-to-r from-cyan via-lime to-amber px-3 py-2.5 font-display text-ground transition hover:brightness-110 active:scale-[0.98]">
                      {lastLevel ? '처음부터' : hud.level === PRACTICE_COUNT - 1 ? '도전 시작!' : '다음 스테이지'}
                    </button>
                  </div>
                  <RankLine ranking={ranking} run={run} onNeedName={() => nameRef.current?.focus()} />
                  <p className="mt-2 text-xs text-ink-3 max-sm:hidden">Enter · N</p>
                </>
              )}
            </div>
          </div>
        )}
      </section>

      <div ref={padsRef} className="grid grid-cols-[1fr_1.4fr_1fr] gap-3">
        <PadButton label="왼쪽 A" {...pad('left')} height="h-full">◀<small>A</small></PadButton>
        <div ref={upPadRef} className="flex flex-col gap-2">
          <PadButton label="위로 힘 SPACE" {...pad('up')} big>▲ 힘<small>SPACE</small></PadButton>
          {/* 힘을 주지 않고 출발만 시킨다 (익히기 3처럼 내려가며 시작할 때) */}
          <PadButton label="힘 없이 아래로 출발 S" {...pad('down')} height="h-10 sm:h-11" row>▼ 출발<small>S</small></PadButton>
        </div>
        <PadButton label="오른쪽 D" {...pad('right')} height="h-full">▶<small>D</small></PadButton>
      </div>

      <div ref={rankRef}>
        <Ranking ranking={ranking} title={LEVELS[hud.level].name} nameRef={nameRef} />
      </div>

      <footer className="mt-auto pt-2 text-center text-xs text-ink-3">
        스페이스바(↑, W) 누르고 있기: 위로 미는 힘이 차오름 · 떼기: 힘이 빠지며 내려감 · A / D: 왼쪽 / 오른쪽 · ↓ / S: 힘 없이 출발 · R: 다시 · M: 음악
        <p className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1">
          <span>기획 / Planning : goohalbe@gmail.com</span>
          <span>개발 / Development : Claude</span>
        </p>
      </footer>
    </main>
  );
}

function Stat({ label, en, children }: { label: string; en: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-panel px-2 py-1 sm:min-w-[88px] sm:px-3 sm:py-2">
      <dt className="text-[11px] text-ink-3">{label} <span className="font-mono">{en}</span></dt>
      <dd className="whitespace-nowrap font-mono text-lg tabular-nums sm:mt-1 sm:text-xl">{children}</dd>
    </div>
  );
}

function PadButton({ label, pad, big, row, height = 'h-16 sm:h-20', children, ...on }: {
  label: string;
  pad: Dir;
  big?: boolean;
  row?: boolean; // 글자와 키 이름을 한 줄로 (낮은 버튼용)
  height?: string;
  children: ReactNode;
  onPointerDown: (e: RPointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (e: RPointerEvent<HTMLButtonElement>) => void;
  onPointerUp: (e: RPointerEvent<HTMLButtonElement>) => void;
  onPointerCancel: (e: RPointerEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      data-pad={pad}
      {...on}
      onContextMenu={(e: RMouseEvent) => e.preventDefault()}
      onKeyDown={(e: RKeyboardEvent) => { if (e.code === 'Space' || e.code === 'Enter') e.preventDefault(); }}
      className={`flex ${height} ${row ? 'flex-row gap-2 text-base' : 'flex-col gap-0.5'} touch-none select-none items-center justify-center rounded-2xl border border-line bg-panel font-display text-ink transition data-[on=true]:border-amber data-[on=true]:bg-panel-2 data-[on=true]:text-amber [&_small]:font-mono [&_small]:text-[11px] [&_small]:text-ink-3 ${row ? '' : big ? 'text-2xl' : 'text-xl'}`}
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
