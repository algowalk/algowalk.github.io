# 알고걷자 윤남훈의 보행 연구소 — 공개 웹

윤남훈(물리치료사)의 「알고걷자 윤남훈의 보행 연구소」를 누구나 브라우저로 열 수 있게 옮긴 공개 웹사이트입니다.

- 주소: https://algowalk.net/ (커스텀 도메인) · https://algowalk.github.io/ (GitHub Pages 기본 주소)
- 운영: 윤남훈 · 전남 영암군 삼호읍
- 문의: 밴드 https://band.us/@ldit21 · 문자 010-9988-3689 · 블로그 https://blog.naver.com/ldit21 · 유튜브 https://www.youtube.com/@알고걷자

## 화면

- **연구소** — 소개, 연구의 다섯 기둥, 질환별 보행 관찰, 연구 주제, 걷기 협회, 함께할 사람, 채널·연락처, **재미로 보는 손 이야기 입구**(`fun/hand/`), 세상의 보행분석
- **100선 목록** — 「보행 100선」 100개 항목 (검색·분류·태그)
- **무료 분석실** — 무료 보행 분석 안내, **통합 보행분석 v1 입구**, 보행 분석 케이스(케이스 1 · 보길도 형님), 부위별 관찰 칩

## 통합 보행분석 v1 (`v1/`)

`https://algowalk.net/v1/` — 「무료 보행 분석실」 맨 위 카드로 들어가는 통합 보행분석 v1 시험판입니다(원본: `work/보행분석-v1/`, 2026-12-27 13:44 완료 상태).

- ① 영상 분석(MediaPipe Pose Landmarker 자체 호스팅, `v1/vendor/`) · ② 수동 체크(20항목) → ③ 결과: 점수 100 → 결론 100선(AGT) + 보행적 이유 + 해결 운동·드릴·큐
- ④ 기록·비교(localStorage) — **분석이 끝나면 결과가 자동으로 기록에 저장**된다(같은 결과는 다시 그려도 한 건 · 주먹 확인·20항목 고치기는 같은 기록을 갱신 · 방향마다 한 건, 통합 결론 A는 방향 기록을 합쳐 계산) · 신체감각 기록(GS-100, 좌/우/양쪽 위치 버튼) · 운동 후 소감 → 다음 단계 해결책
- ⑤ 자료 100선: 잘못된 보행패턴 100선(GP) · 신체감각 100선(GS, 10분류) · 운동 100선(EX) · 복합 유형 100(AGT) · 보행 100선(원본)
- **잠금**: 「걸음 판단 100선(AGT)」 내용은 `v1/data/ag_agt.js` 에 암호문(AES-256-GCM)만 싣고 `v1/js/agt-lock.js` 가 비밀번호로만 푼다(설정 `v1/data/agt-lock.json` — SHA-256 해시·솔트·IV, 원래 비밀번호는 저장 안 함). 잠겨 있으면 ⑤ AGT 목록·② 결과는 잠금 칸만 보이고 영상 분석은 안 된다. 맞는 비밀번호를 넣으면 이 기기에 열쇠를 기억(localStorage)하고 화면을 다시 불러와 열린다 · 목록 위 「이 기기에서 다시 잠그기」.
- 파일: `v1/index.html`, `v1/css/style.css`, `v1/js/{engine,features,app,agt-lock}.js`, `v1/data/ag_*.js`·`walk100.js`·`agt-lock.json`, `v1/media/`(EX-001 시범 영상), `v1/vendor/`(MediaPipe, Apache-2.0)
- 영상은 브라우저 안에서만 처리되며 서버로 보내지 않습니다. 기록은 이 기기의 `localStorage`에만 남습니다.

## 재미로 보는 (`fun/`)

「재미로 보는」은 보행 연구소의 본 연구(보행분석)와 별개인 재미 콘텐츠입니다.

- `https://algowalk.net/fun/` — 「재미로 보는」 허브 (손 이야기 열기 · 얼굴·체형·발은 준비 중)
- `https://algowalk.net/fun/hand/` — 「재미로 보는 손 이야기」 (원본: `work/손이야기-v1/`, 2026-12-27 v1 시안을 공개판 문구로 최소 수정해 배치). 연구소 탭 맨 아래 「재미로 보는」 카드로 들어갑니다.
- ① 손 사진(카메라/파일) · ② 21관절점·비율 · ③ 4대 선 후보 · ④ 양손 비교 · ⑤ 풀이 카드 · ⑥ 고전 근거 · ⑦ 내 기록
- 자동 21점 추출(MediaPipe Hand Landmarker)은 `fun/hand/vendor/`(약 37MB, Apache-2.0)에서 사이트 안에서만 불러오고, 실패하거나 손 위치와 맞지 않으면 수동 프리셋 21점으로 대체합니다.
- 사진·작업 상태는 기기(브라우저) 안에서만 처리되고 서버로 보내지 않습니다. 사진(긴 변 1400px 이하 JPEG)과 21점·4대 선 좌표는 이 기기 IndexedDB에 남아 다음에 열 때 복원되며, ① 화면의 「화면 지우기」로 지웁니다. 「기록 저장」을 누른 항목(작은 썸네일·숫자·그때의 풀이 문구·내 해석 메모)만 이 기기 localStorage(`algowalk.hand.records.v1`)에 따로 남습니다. 재미로 보는 전통 손금 해석이며 의학적 진단·치료·심리검사가 아닙니다.
- 파일: `fun/index.html`, `fun/hand/index.html`, `fun/hand/vendor/`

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
