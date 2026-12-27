# 알고걷자 윤남훈의 보행 연구소 — 공개 웹

윤남훈(물리치료사)의 「알고걷자 윤남훈의 보행 연구소」를 누구나 브라우저로 열 수 있게 옮긴 공개 웹사이트입니다.

- 주소: https://algowalk.net/ (커스텀 도메인) · https://algowalk.github.io/ (GitHub Pages 기본 주소)
- 운영: 윤남훈 · 전남 영암군 삼호읍
- 문의: 밴드 https://band.us/@ldit21 · 문자 010-9988-3689 · 블로그 https://blog.naver.com/ldit21 · 유튜브 https://www.youtube.com/@알고걷자

## 화면

- **연구소** — 소개, 연구의 다섯 기둥, 질환별 보행 관찰, 연구 주제, 걷기 협회, 함께할 사람, 채널·연락처, 세상의 보행분석
- **100선 목록** — 「보행 100선」 100개 항목 (검색·분류·태그)
- **무료 분석실** — 무료 보행 분석 안내, **통합 보행분석 v1 입구**, 보행 분석 케이스(케이스 1 · 보길도 형님), 부위별 관찰 칩

## 통합 보행분석 v1 (`v1/`)

`https://algowalk.net/v1/` — 「무료 보행 분석실」 맨 위 카드로 들어가는 통합 보행분석 v1 시험판입니다(원본: `work/보행분석-v1/`, 2026-12-27 13:44 완료 상태).

- ① 영상 분석(MediaPipe Pose Landmarker 자체 호스팅, `v1/vendor/`) · ② 수동 체크(20항목) → ③ 결과: 점수 100 → 결론 100선(AGT) + 보행적 이유 + 해결 운동·드릴·큐
- ④ 기록·비교(localStorage) · 신체감각 기록(GS-100, 좌/우/양쪽 위치 버튼) · 운동 후 소감 → 다음 단계 해결책
- ⑤ 자료 100선: 잘못된 보행패턴 100선(GP) · 신체감각 100선(GS, 10분류) · 운동 100선(EX) · 복합 유형 100(AGT) · 보행 100선(원본)
- 파일: `v1/index.html`, `v1/css/style.css`, `v1/js/{engine,features,app}.js`, `v1/data/ag_*.js`·`walk100.js`, `v1/media/`(EX-001 시범 영상), `v1/vendor/`(MediaPipe, Apache-2.0)
- 영상은 브라우저 안에서만 처리되며 서버로 보내지 않습니다. 기록은 이 기기의 `localStorage`에만 남습니다.

## 파일

- `index.html` — 화면과 스크립트
- `data.js` — 「보행 100선」 항목 데이터 (`window.WALKING100`)
- `analysis.js` — 부위별 보행 관찰 데이터 (`window.WALK100_ANALYSIS`)
- `.nojekyll` — GitHub Pages에서 Jekyll 처리 없이 그대로 올리기
- `CNAME` — 커스텀 도메인 `algowalk.net` (저장소에 이 파일이 있으면 GitHub Pages가 자동으로 Custom domain으로 잡음)

## 정적 웹 안내

이 저장소는 서버 없이 GitHub Pages로만 열리는 정적 웹입니다.

- 보행 분석 케이스는 `index.html` 안의 `SEED_CASES`(케이스 1 · 보길도 형님)를 그대로 보여 줍니다.
- 「분석 맡기기」는 접수 서버(DB)를 아직 연결하지 않아 저장하지 않고, 밴드·문자로 보내 달라는 안내를 띄웁니다.
- 서버 접수(백엔드)를 붙이면 `api/load`·`api/submit`·`api/case/<번호>`를 다시 연결하면 됩니다.

## 도메인

커스텀 도메인 `algowalk.net` 이 연결되어 있습니다(`CNAME` 파일).

- DNS: A 레코드 4개 `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`, `www` → `algowalk.github.io`
- GitHub 저장소 Settings → Pages → Custom domain: `algowalk.net` (CNAME 파일로 자동 설정됨)
- Settings → Pages → `Enforce HTTPS` 체크는 아직 꺼져 있음 — 한 번 눌러 주면 http 접속도 https로 넘어감
