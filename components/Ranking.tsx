'use client';

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { RANK_LIMIT, fetchTop, rankingOn, submitScore, type Score, type Submitted } from '@/lib/ranking';

const NAME_KEY = 'hanoi-name'; // 하노이탑과 같은 이름을 쓴다 (게임방 안에서는 저장소가 같다)
const NAME_MAX = 16;

// 탈출에 성공한 한 판
export interface Run { stage: string; ms: number }

export interface RankingState {
  rows: Score[] | null;
  loadFailed: boolean;
  player: string;
  savePlayer: (name: string) => void;
  sendFailed: boolean;
  retry: () => void;
  done: { run: Run; res: Submitted } | null; // 마지막으로 올린 판
}

export function useRanking(stage: string, run: Run | null): RankingState {
  const [rows, setRows] = useState<Score[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [player, setPlayer] = useState('');
  const [sendFailed, setSendFailed] = useState(false);
  const [done, setDone] = useState<RankingState['done']>(null);
  const waiting = useRef(new Map<string, Run>()); // 아직 올리지 못한 판. 스테이지마다 가장 빠른 것 하나
  const playerRef = useRef('');
  const sending = useRef(false);

  useEffect(() => {
    let alive = true;
    setRows(null);
    setLoadFailed(false);
    if (rankingOn) {
      fetchTop(stage)
        .then((data) => { if (alive) setRows(data); })
        .catch(() => { if (alive) setLoadFailed(true); });
    }
    return () => { alive = false; };
  }, [stage]);

  // 기록을 올린 뒤에는 표를 비우지 않고 조용히 바꾼다
  const stageRef = useRef(stage);
  stageRef.current = stage;
  useEffect(() => {
    if (!reload) return;
    const asked = stageRef.current;
    let alive = true;
    fetchTop(asked)
      .then((data) => { if (alive && stageRef.current === asked) { setRows(data); setLoadFailed(false); } })
      .catch(() => { /* 보이던 표를 그대로 둔다 */ });
    return () => { alive = false; };
  }, [reload]);

  const flush = useCallback(async () => {
    if (!rankingOn || !playerRef.current || sending.current) return;
    sending.current = true;
    setSendFailed(false);
    try {
      while (waiting.current.size) {
        const [r] = waiting.current.values();
        const res = await submitScore(playerRef.current, r.stage, r.ms);
        if (waiting.current.get(r.stage) === r) waiting.current.delete(r.stage);
        setDone({ run: r, res });
        setReload((n) => n + 1);
      }
    } catch {
      setSendFailed(true);
    } finally {
      sending.current = false;
    }
  }, []);

  useEffect(() => {
    try { playerRef.current = (localStorage.getItem(NAME_KEY) ?? '').trim().slice(0, NAME_MAX); } catch { /* 무시 */ }
    setPlayer(playerRef.current);
  }, []);

  useEffect(() => {
    if (!run) return;
    const before = waiting.current.get(run.stage);
    // 더 느린 판이면 기다리던 빠른 기록을 이번 판 자리에서 올린다
    waiting.current.set(run.stage, before && before.ms < run.ms ? before : run);
    flush();
  }, [run, flush]);

  const savePlayer = useCallback((name: string) => {
    playerRef.current = name;
    setPlayer(name);
    try { localStorage.setItem(NAME_KEY, name); } catch { /* 저장 못 해도 게임은 계속 */ }
    flush();
  }, [flush]);

  return { rows, loadFailed, player, savePlayer, sendFailed, retry: flush, done };
}

// 탈출 성공 창에 한 줄로 보여 주는 랭킹 결과
export function RankLine({ ranking, run, onNeedName }: { ranking: RankingState; run: Run | null; onNeedName: () => void }) {
  if (!rankingOn || !run) return null;
  const link = 'mt-2 text-sm text-cyan underline underline-offset-4 hover:brightness-125';
  if (!ranking.player) return <button type="button" onClick={onNeedName} className={link}>🏆 이름 적고 랭킹에 올리기</button>;
  if (ranking.sendFailed) return <button type="button" onClick={ranking.retry} className={link}>랭킹에 올리지 못했어요 · 다시 올리기</button>;
  const res = ranking.done?.run.stage === run.stage && ranking.done.run.ms <= run.ms ? ranking.done.res : null;
  return (
    <p role="status" className="mt-2 text-sm text-amber">
      {!res ? '랭킹에 올리는 중…' : res.outcome === 'kept' ? `🏆 내 최고 기록은 랭킹 ${res.place}위` : `🏆 랭킹 ${res.place}위!`}
    </p>
  );
}

export default function Ranking({ ranking, title, nameRef }: { ranking: RankingState; title: string; nameRef: RefObject<HTMLInputElement | null> }) {
  const { rows, loadFailed, player, savePlayer } = ranking;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const empty = !rankingOn ? '랭킹 서버가 연결되지 않았어요.'
    : loadFailed ? '랭킹을 불러오지 못했어요.'
      : !rows ? '불러오는 중…'
        : !rows.length ? '아직 기록이 없어요. 첫 기록의 주인공이 되어 보세요!' : null;

  return (
    // data-ranking: 이 안에서 누른 키는 게임 조작으로 쓰지 않는다
    <section data-ranking aria-labelledby="rankTitle" className="mx-auto w-full max-w-xl rounded-2xl border border-line bg-panel px-4 py-3 sm:px-5 sm:py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="rankTitle" className="font-display text-xl">
          🏆 랭킹 <span className="font-mono text-[11px] text-ink-3">TOP {RANK_LIMIT}</span>
          <span className="ml-2 font-sans text-sm text-ink-2">{title}</span>
        </h2>
        {player && !editing ? (
          <p className="flex min-w-0 items-center gap-2 text-sm text-ink-2">
            <b className="min-w-0 truncate text-ink">{player}</b>
            <button type="button" onClick={() => { setDraft(player); setEditing(true); requestAnimationFrame(() => nameRef.current?.select()); }} className="shrink-0 text-xs text-ink-3 underline underline-offset-2 hover:text-ink">이름 변경</button>
          </p>
        ) : (
          <form
            className="flex items-center gap-1.5 max-sm:w-full"
            onSubmit={(e) => {
              e.preventDefault();
              const name = draft.trim().slice(0, NAME_MAX).trim();
              if (!name) { nameRef.current?.focus(); return; }
              savePlayer(name);
              setEditing(false);
            }}
          >
            {/* 글자가 16px 보다 작으면 아이폰이 입력할 때 화면을 확대한다 */}
            <input
              ref={nameRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={NAME_MAX}
              placeholder="이름 NAME"
              autoComplete="nickname"
              enterKeyHint="done"
              aria-label="랭킹에 올릴 이름"
              className="w-40 min-w-0 rounded-lg border border-line bg-ground px-2.5 py-1 text-base text-ink outline-none placeholder:text-ink-3 focus:border-cyan max-sm:flex-1"
            />
            <button type="submit" className="shrink-0 rounded-lg border border-cyan/50 bg-cyan/10 px-3 py-1.5 text-sm transition hover:border-cyan">등록</button>
            {player && <button type="button" onClick={() => setEditing(false)} className="shrink-0 px-1.5 py-1.5 text-sm text-ink-3 hover:text-ink">취소</button>}
          </form>
        )}
      </div>

      {empty ? <p className="py-4 text-center text-sm text-ink-3">{empty}</p> : (
        <ol className="mt-2 divide-y divide-line">
          {rows!.map((r, i) => (
            <li key={r.id} className={`flex items-center gap-3 py-1.5 ${r.name === player ? 'font-semibold text-amber' : 'text-ink'}`}>
              <span className="w-7 shrink-0 text-center font-mono text-sm">{['🥇', '🥈', '🥉'][i] ?? i + 1}</span>
              <span className="min-w-0 flex-1 truncate">{r.name}</span>
              <span className="shrink-0 font-mono tabular-nums">{(r.ms / 1000).toFixed(2)}초</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
