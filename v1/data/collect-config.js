/* 알고걷자 보행분석 v1 — 수집 서버 설정
 * endpoint 가 비어 있으면 사이트는 아무 것도 보내지 않고 안내 문구도 숨겨 둡니다.
 * Cloudflare 가입·R2·Worker 배포가 끝나면 아래 두 값을 채웁니다(키는 공개 업로드 키 — 비밀 값 아님).
 */
window.GAIT_COLLECT_CONFIG = {
  endpoint: '',   // 예: 'https://algowalk-gait-api.<계정>.workers.dev'
  key: ''         // Worker에 넣은 UPLOAD_KEY
};
