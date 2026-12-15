// 랭킹 서버(Supabase)와 주고받기. 하노이탑과 같은 서버에 표만 따로 쓴다(ball_scores).
// 부르는 주소가 둘뿐이라 라이브러리 없이 fetch 로 한다

export const RANK_LIMIT = 5;

export interface Score { id: number; name: string; ms: number }

export interface Submitted {
  outcome: 'new' | 'better' | 'kept'; // 처음 올림 · 최고 기록을 바꿈 · 예전 기록이 더 빨라 그대로
  best_ms: number;
  place: number; // 지금 순위 (5위 밖이어도 알려 준다)
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// 값이 비어 있으면 랭킹 없이 게임만 돈다
export const rankingOn = !!url && !!key;

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${url}/rest/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { apikey: key!, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`랭킹 서버 ${res.status}`);
  return res.json() as Promise<T>;
}

// 빠른 시간 → 먼저 올린 순
export const fetchTop = (stage: string) =>
  call<Score[]>(`ball_scores?select=id,name,ms&stage=eq.${encodeURIComponent(stage)}&order=ms,created_at,id&limit=${RANK_LIMIT}`);

export async function submitScore(name: string, stage: string, ms: number): Promise<Submitted> {
  const [row] = await call<Submitted[]>('rpc/submit_ball_score', { p_name: name, p_stage: stage, p_ms: ms });
  return row;
}
