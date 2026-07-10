# 개선 라운드 6 (자율 루프 3/3) — 폼 검증 UX · 보안 · 성능

Date: 2026-07-09
Status: 팀 리뷰 이월 항목(검증·보안·성능) 구현
이전: 라운드 5 (에디터 UX 9건) 구현·검증 완료

## 구현 항목

### 1. 생성 폼 인라인 검증 (a11y 리뷰 [MED] 2건 통합)
- **인라인 에러 메시지**: 제출 시 `checkValidity()` 실패하면 reportValidity 버블 대신
  invalid 필드마다 `aria-invalid="true"` + 필드 하단 `.form-error` 메시지(브라우저
  `validationMessage` 활용) 출력, 첫 invalid 필드로 포커스 이동.
  해당 필드에 입력이 시작되면 그 필드의 에러 표시 즉시 제거.
- **비색상 단서**: 에러 텍스트 자체 + `[aria-invalid="true"]` 배경 틴트.
  `:user-invalid` 미지원 브라우저에서도 `[aria-invalid]` 셀렉터가 폴백으로 동작.
- **체크박스 그룹 required**: checkbox-group 에 `required`(최소 1개 선택) 속성 추가 —
  fieldset 에 `data-required` 마커 출력, 생성 JS 가 `setCustomValidity` 로 그룹 검증
  (해당 컴포넌트가 있을 때만 코드 생성, 기존 조건부 패턴 준수).
- 다크 테마 에러 색 오버라이드.

### 2. HTML 블록 실행 격리 (버그 리뷰 [MED])
- **캔버스**: html 블록을 `innerHTML` 실행 렌더 대신 이스케이프된 코드 프리뷰
  placeholder 로 표시 ("실제 렌더링은 미리보기에서") — 에디터 문서에서 스크립트 실행 차단.
- **미리보기 iframe**: `sandbox="allow-scripts allow-forms allow-modals"` 부여
  (`allow-same-origin` 제외 → 고유 출처, 부모 문서 접근 불가).
  참고: 이후 미리보기 내부 DOM 자동 검증은 불가 — srcdoc 문자열 검사로 대체.

### 3. 텍스트 입력 성능 (버그 리뷰 [LOW])
- 속성 패널 텍스트 입력(라벨·placeholder·옵션 등)의 키 입력마다 캔버스 전체를
  재구축하던 것을 **해당 요소의 `.el-inner` 만 부분 재렌더**로 교체
  (`rerenderElement(id)` — 요소를 못 찾으면 전체 render 폴백).
- 폼 설정(action/maxWidth 등)·select/checkbox 필드는 CSS/구조에 영향 → 전체 render 유지.

## 최종 심사 수정 (루프 4 — 회귀 심사원 발견 5건)

1. [HIGH] 행 내부 데드존(열 사이 gap·행 머리) 드랍이 새 행 생성으로 오발동 →
   `closest('.row')` 이면 gap 드랍 불허, 진짜 캔버스 여백만 허용
2. [MED] 그룹(체크박스/라디오) 인라인 에러가 첫 번째 외 옵션 조작 시 잔존 →
   생성 JS input 리스너가 필드 단위로 `[aria-invalid]` 를 찾아 유효해지면 해제,
   그룹 검증은 input 이벤트에도 동기화(버블 순서 보장)
3. [MED] Esc 에 typing/IME 가드 없음 → 입력 중 Esc 는 blur 만, 선택 해제 안 함
4. [LOW] 복제 2회 시 `_copy` name 충돌 재발 → 전체 name 대조 유일 접미사(`_copy2`…)
5. [LOW] gap 드래그 중 이전 열 `.drag-over` 하이라이트 잔존 → 분기에서 정리

만족도 심사: SATISFIED (기능 9 · 코드 8 · 생성코드 9 · 리스크 9) — 위 5건 수정으로 종료.

## 변경 파일
- js/components.js — checkbox-group required 스키마
- js/codegen.js — data-required, 인라인 검증 JS, .form-error/[aria-invalid] CSS
- js/editor.js — html placeholder 렌더, rerenderElement 부분 렌더
- css/editor.css — .html-block-placeholder
- index.html — 미리보기 iframe sandbox
