# K-볼패스 (K-BallPass)

배포: https://k-ballpass.vercel.app

힘을 모았다 뺐다 하며 공을 위아래로, 좌우로 움직여 벽에 닿지 않고 미로를 빠져나가는 웹게임.

- 스페이스바(↑, W)를 누르고 있으면 위로 미는 힘이 점점 차오르고(0 → 100), 떼면 힘이 서서히 빠지면서 중력에 끌려 내려온다
- A / D (←, →) 로 왼쪽 / 오른쪽
- 벽이나 화면 끝에 닿으면 게임 아웃, 초록 출구에 닿으면 탈출 성공
- 스테이지 3개: 1. 첫 탈출(처음 그린 도면 그대로), 2. 지그재그, 3. 기둥 숲
- 스테이지마다 가장 빠른 탈출 시간이 브라우저(localStorage)에 남는다
- 휴대폰은 화면 아래 ◀ / ▲ 힘 / ▶ 버튼을 누르고 있기
- R: 다시, Enter / N: 다음 스테이지

## 실행

```
npm install
npm run dev        # http://localhost:3300
npm run build      # 정적 파일이 out/ 에 생긴다
```

하위 경로(예: GitHub Pages 의 `/k-BallPass/`)에 올릴 땐 `NEXT_PUBLIC_BASE_PATH=/k-BallPass` 를 주고 빌드한다.
