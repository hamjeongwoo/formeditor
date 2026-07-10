# 개선 라운드 2 — 입력 타입 확충 · 콘텐츠 컴포넌트 · 폼 설정 · 편의 기능

Date: 2026-07-09
Status: 구현 대상 확정
이전 문서: `2026-07-09-improvements-round1.md` (구현·검증 완료)

## 1. 라운드 1 이후 상태 진단

| # | 한계 | 위치 | 영향 |
|---|------|------|------|
| 1 | 입력 타입이 6종(text/email/number/password/date/file)뿐 — 전화번호·URL·시간·슬라이더·색상·토글 부재 | components.js | 실무 폼(예약·설정·프로필)에 흔한 필드를 만들 수 없음 |
| 2 | 시각 콘텐츠(이미지)·수직 여백·임의 HTML 삽입 수단 없음 | components.js | 안내 배너, 로고, 커스텀 마크업이 필요한 폼 제작 불가 |
| 3 | `<form>` 태그가 항상 `action`/`method` 없이 생성 | codegen.js `genHTML` | 다운로드한 폼을 서버에 바로 연결할 수 없음 |
| 4 | 폼 최대 너비 720px 고정 | codegen.js `genCSS` | 좁은 사이드바 폼·넓은 관리자 폼 대응 불가 |
| 5 | 필드에 초기값(value)·비활성화(disabled)를 지정할 수 없음 | schema 전반 | 수정 폼(edit form)·읽기전용 필드 표현 불가 |
| 6 | 컴포넌트가 20종으로 늘어 팔레트 스크롤이 길어짐 — 검색 수단 없음 | index.html / editor.js | 원하는 컴포넌트 탐색 시간 증가 |

## 2. 개선 항목 (이번 라운드 구현 범위)

### 2.1 입력 컴포넌트 6종 추가 (진단 #1)

| 타입 | 그룹 | 생성 마크업 핵심 | 고유 props |
|------|------|-----------------|-----------|
| `tel` 전화번호 | 입력 | `<input type="tel">` | 기존 입력과 동일 |
| `url` URL | 입력 | `<input type="url">` | 동일 |
| `time` 시간 | 입력 | `<input type="time">` | placeholder 없음 |
| `range` 슬라이더 | 입력 | `.form-range` 래퍼 + `<input type="range">` + `<output>` | `min`, `max`, `step` |
| `color` 색상 | 입력 | `<input type="color">` | placeholder 없음 |
| `switch` 토글 스위치 | 선택 | 체크박스 + 트랙/썸 CSS (`.form-switch`) | `defaultOn` (기본 켜짐) |

- **range 값 표시**: `<output>` 요소에 현재 값 표시. `genJS(state)` 에 range 존재 시에만
  동기화 블록 조건부 추가 (라운드 1 탭 JS 와 동일한 패턴, `hasType(state,'range')`).
- **switch**: `value="on"` 체크박스 — FormData 수집 시 켜짐=on / 꺼짐=미포함(표준 동작).
  트랙 CSS 는 `input:checked + .switch-track` 셀렉터로 JS 없이 동작.
- range/color 는 `placeholder` 개념이 없으므로 스키마에서 제외.

### 2.2 콘텐츠 컴포넌트 3종 추가 (진단 #2)

| 타입 | 생성 마크업 | props |
|------|------------|-------|
| `image` 이미지 | `<figure class="form-image"><img src alt></figure>` | `src`, `alt`, `maxWidth`(px, 빈값=100%) |
| `spacer` 여백 | `<div class="form-spacer" style="height:Npx" aria-hidden="true"></div>` | `height` (8/16/24/32/48/64) |
| `html` HTML 블록 | props.code 를 **이스케이프 없이 원문 삽입** | `code` (textarea) |

- **HTML 블록 보안 주의**: 의도적으로 이스케이프하지 않는다(그것이 목적인 컴포넌트).
  레지스트리에 `warn` 필드를 추가하고 속성 패널이 경고 배너(`.props-warn`)로 표시:
  "입력한 HTML 이 그대로 삽입됩니다. 신뢰할 수 있는 코드만 사용하세요."
- 이미지 기본 src 는 인라인 SVG data URI 플레이스홀더 (외부 네트워크 의존 없음).

### 2.3 폼 전체 설정 (진단 #3, #4)

- **상태**: `state.formSettings = { action: '', method: '', maxWidth: '', gap: '' }`
  (undo/redo 스냅샷 대상, 초기화 시 기본값 복원)
- **codegen 반영**:
  - `action`/`method`: 값이 있을 때만 `<form>` 속성으로 출력 (기본값이면 v1 과 동일 출력)
  - `maxWidth`: `.generated-form { max-width }` (빈값=720px 유지)
  - `gap`: 필드 간격·행 간격을 크기 템플릿 값 대신 지정 px 로 오버라이드 (빈값=템플릿 값)
- **UI**: 선택 해제 상태 속성 패널을 확장 — "폼 설정" 섹션(action text·method select·
  maxWidth text·gap select) + 기존 "폼 스타일" 섹션. 텍스트 입력은 라운드 1 의
  `beginTextEdit`/`commitTextEdit` 히스토리 규칙 준수.

### 2.4 입력 계열 공통 속성: 기본값 · 비활성화 (진단 #5)

- **적용 대상** `FE.inputCommon.types`:
  text, email, number, password, date, tel, url, time, color, textarea, select, range
  (file 은 브라우저가 value 지정을 금지하므로 제외, switch 는 고유 `defaultOn` 사용)
- **props**: `defaultValue`(text), `disabled`(checkbox) — 대상 타입의 기본값에만 병합.
- **codegen**:
  - input 계열 → `value="…"` 속성 / textarea → 태그 내용 / select → 일치 option 에
    `selected` (이때 placeholder option 의 selected 는 제거) / range → `value`
  - `disabled` → 해당 컨트롤에 `disabled` 속성
- **속성 패널**: "공통 속성" 섹션 안에서 정렬·여백·클래스 앞에 표시 (대상 타입만).

### 2.5 팔레트 검색 (진단 #6)

- 팔레트 상단 고정 검색 input (`#palette-search`).
- 입력 시 컴포넌트 이름 부분일치(대소문자 무시)로 `.palette-item` 표시/숨김,
  그룹 내 모든 항목이 숨으면 그룹 헤더도 숨김. 지우면 전체 복귀.
- 상태와 무관한 순수 UI 필터 — 히스토리 대상 아님.

### 2.6 상태 스키마 호환

- `initialState()`·초기화 버튼 모두 `formSettings` 포함하도록 갱신.
- codegen 은 `state.formSettings` 부재 시에도 동작(기본값 폴백) — 방어적 처리.

## 3. 수용 기준 (검증 체크리스트)

1. 신규 9종(tel/url/time/range/color/switch/image/spacer/html) 팔레트 표시 + 드래그 삽입
2. range: 캔버스에 슬라이더+output 렌더, min/max/step 편집 반영,
   미리보기에서 드래그 시 output 값 갱신, range 없으면 생성 JS 에 해당 블록 미포함
3. switch: 미리보기에서 토글 동작, 켠 상태로 제출 시 FormData 에 `name=on` 수집
4. html 블록: 원문 그대로 생성 HTML 에 포함, 속성 패널에 경고 배너 표시
5. 폼 설정: action/method 지정 시에만 `<form>` 속성 출력, maxWidth/gap 이 생성 CSS 반영,
   undo 로 복귀
6. defaultValue/disabled: 생성 HTML 에 value/disabled 반영, select 는 해당 option selected
7. 팔레트 검색: "이메" → 이메일만 표시(그룹 헤더 정리), 지우면 전체 복귀
8. 회귀 없음: 라운드 1 기능(아코디언/탭/공통 속성/스타일 템플릿) + DnD/undo/코드 모달/
   미리보기 정상, 콘솔 에러 0

## 4. 변경 파일

- `index.html` — 팔레트 검색 input
- `js/components.js` — 신규 9종 레지스트리, inputCommon(types/defaults/schema), warn 필드
- `js/codegen.js` — 신규 렌더러, defaultValue/disabled 반영, form 속성/maxWidth/gap, range JS, switch/range/image CSS
- `js/editor.js` — formSettings 상태·폼 설정 UI, inputCommon 병합·패널 표시, 팔레트 검색, warn 배너
- `css/editor.css` — .palette-search, .props-warn

## 5. 이번 라운드 제외 (향후 후보)

- 탭/아코디언 내부 중첩 드랍 (컨테이너 재귀 구조 — 별도 대형 설계)
- localStorage 저장/불러오기, 폼 JSON 내보내기/가져오기
- 다국어 라벨, 생성 코드의 프레임워크(React/Vue) 버전
- 열 너비 드래그 리사이즈, 요소 다중 선택
