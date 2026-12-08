# K-차지샷 (K-CHARGE SHOT)

누르고 있는 시간만큼 힘을 모았다가, 떼는 순간 공을 쏘아 과녁을 맞히는 웹게임.

- 스페이스바(휴대폰은 「꾹 눌러 모으기」 버튼이나 게임 화면)를 누르고 있으면 힘 게이지가 0 → 100 → 0 으로 오르내리고, 떼면 그 힘으로 발사
- ↑ ↓ (또는 W S, 화면의 ▲ ▼ 버튼)으로 발사 각도 조절
- 공 10개. 정중앙 100 · 안쪽 50 · 바깥 20, 연속으로 맞히면 보너스. 3번 맞힌 뒤부터 바람이 분다
- 최고 기록은 브라우저(localStorage)에 남는다

## 실행

```
npm install
npm run dev        # http://localhost:3300
npm run build      # 정적 파일이 out/ 에 생긴다
```

하위 경로(예: GitHub Pages 의 `/K-ChargeShot/`)에 올릴 땐 `NEXT_PUBLIC_BASE_PATH=/K-ChargeShot` 를 주고 빌드한다.
