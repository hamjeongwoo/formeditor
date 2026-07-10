# 개선 라운드 1 — 컨테이너 컴포넌트 & 공통 속성 시스템

Date: 2026-07-09
Status: 구현 대상 확정
이전 스펙: `2026-07-09-form-editor-design.md`

## 1. 현재 상태 진단

v1 에디터의 한계를 코드 기준으로 점검한 결과:

| # | 한계 | 위치 | 영향 |
|---|------|------|------|
| 1 | 컴포넌트가 폼 필드 위주 14종뿐 — 아코디언/탭 같은 콘텐츠 구조화 컴포넌트 부재 | components.js `registry` | 긴 폼을 섹션으로 접거나 단계별로 나눌 수 없음 |
| 2 | 요소별 개별 속성만 존재, 정렬·여백·클래스 같은 공통 속성 없음 | components.js `schema`, codegen.js `renderElement` | 버튼 가운데 정렬, 제목 중앙 배치 등 기본 배치 요구 불가 |
| 3 | 생성 JS가 고정 문자열 — 상태와 무관하게 항상 동일 | codegen.js `genJS()` | 인터랙티브 컴포넌트(탭)를 추가할 수 없는 구조 |
| 4 | 속성 패널 필드 kind 가 text/textarea/checkbox/select/options 뿐 | editor.js `buildPropField` | 제목+내용 쌍(아코디언 항목, 탭 항목)을 편집할 UI 없음 |
| 5 | 렌더러의 루트 태그 class 가 하드코딩 문자열 | codegen.js `renderElement` 각 case | 공통 속성(스타일/클래스) 주입 지점이 없음 |

## 2. 개선 항목 (이번 라운드 구현 범위)

### 2.1 아코디언 컴포넌트 (신규)

- **마크업**: 네이티브 `<details>/<summary>` 사용 → 생성 코드에 JS 불필요, 접근성 기본 확보.
- **props**:
  - `items: [{title, content}]` — 항목 배열 (기본 2개)
  - `firstOpen: boolean` — 첫 항목 기본 펼침 (기본 true)
  - `exclusive: boolean` — 한 번에 하나만 열기. `<details name="acc-{id}">` 의
    표준 exclusive accordion 속성 사용 (미지원 브라우저에서는 일반 아코디언으로 동작 — 점진적 향상)
- **생성 마크업**:
  ```html
  <div class="form-accordion">
    <details class="acc-item" open name="acc-7">
      <summary>제목</summary>
      <div class="acc-body">내용</div>
    </details>
    ...
  </div>
  ```
- **content 는 이스케이프 후 줄바꿈을 `<br>` 로 변환**.
- 팔레트 그룹: 신규 그룹 "콘텐츠" 에 배치.

### 2.2 탭 컴포넌트 (신규)

- **props**: `items: [{title, content}]` (기본 2개)
- **생성 마크업**:
  ```html
  <div class="form-tabs">
    <div class="tab-list" role="tablist">
      <button type="button" class="tab-btn active" role="tab" aria-selected="true">탭 1</button>
      ...
    </div>
    <div class="tab-panel active" role="tabpanel">내용 1</div>
    ...
  </div>
  ```
  - 탭 버튼은 반드시 `type="button"` — 폼 내부에서 submit 트리거 방지.
- **생성 JS 조건부 확장**: `genJS(state)` 로 시그니처 변경.
  상태에 tabs 가 존재할 때만 탭 전환 코드 블록을 추가 생성:
  클릭 시 형제 `.tab-btn`/`.tab-panel` 의 `active` 토글 + `aria-selected` 갱신.
  탭이 없으면 v1 과 동일한 제출 핸들러만 생성 (불필요 코드 0 원칙).
- 캔버스에서는 `pointer-events:none` 이라 첫 탭만 보임 — 실제 동작은 미리보기에서 확인
  (WYSIWYG 마크업 공유 원칙 유지).

### 2.3 공통 속성 시스템 (신규 아키텍처)

모든 컴포넌트의 속성 패널 하단에 "공통 속성" 구분 섹션을 추가한다.

- **공통 props** (모든 요소의 기본값에 병합):
  | key | UI | 값 | 코드 반영 |
  |-----|----|----|-----------|
  | `align` | select | 기본/왼쪽/가운데/오른쪽 | 루트 요소 `style="text-align:…"` |
  | `marginBottom` | select | 기본/0/8/16/24/32/48px | 루트 요소 `style="margin-bottom:…px"` (인라인이 기본 CSS 를 덮음) |
  | `customClass` | text | 공백 구분 다중 클래스 | 루트 요소 class 에 추가 (이스케이프) |
- **구현 지점**:
  - `components.js`: `FE.commonDefaults()`, `FE.commonSchema` 노출
  - `editor.js` `makeElement`: `Object.assign({}, commonDefaults(), registry[type].defaults())`
  - `editor.js` `renderProps`: 스키마 섹션 뒤 `.props-sep` 구분선 + 공통 필드 렌더
    (기존 `buildPropField` 재사용 — select/text 이므로 신규 kind 불필요)
  - `codegen.js`: `rootAttrs(el, baseClass)` 헬퍼 신설. 모든 case 의 루트 태그가
    이 헬퍼로 class/style 속성을 생성 → 하드코딩 제거(진단 #5 해소)
- **기본값('')이면 어떤 속성도 출력하지 않는다** — 생성 코드 청결 유지.

### 2.4 속성 패널 신규 필드 kind: `items`

아코디언/탭 항목(제목+내용 쌍) 편집기.

- 각 항목: 제목 input + 내용 textarea(2줄) + 삭제 버튼(마지막 1개 남으면 비활성) 카드형 UI
- "＋ 항목 추가" 버튼 (제목 "새 항목 N" 자동 부여)
- 텍스트 입력은 기존 focus→첫 input 1회 히스토리 규칙(`beginTextEdit`/`commitTextEdit`) 준수,
  추가/삭제는 즉시 `pushHistory()`
- 스타일: `.items-list`, `.item-card`, `.item-del`, `.item-add` (editor.css)

### 2.5 생성 CSS 확장 (genCSS)

아코디언/탭 스타일 추가 — 기존 뉴트럴 톤 유지:

- `.form-accordion` / `.acc-item`(테두리·라운드) / `summary`(bold, cursor, 마커 정리) / `.acc-body`
- `.form-tabs` / `.tab-list`(하단 보더, flex) / `.tab-btn`(.active 시 accent 밑줄) /
  `.tab-panel`(display:none, `.active` 만 block)

### 2.6 스타일 템플릿 (사용자 추가 요구)

생성되는 폼의 스타일이 한 가지뿐인 한계를 해소한다. 크기와 형식을 독립적으로 조합.

- **상태**: `state.style = { size: 'md', theme: 'basic' }` — undo/redo 스냅샷 대상.
- **크기 3종** (`size`): 입력 padding · 폰트 크기 · 필드 간격 세트
  | size | 입력 padding | 폰트 | 버튼 padding | 필드 간격 |
  |------|-------------|------|--------------|-----------|
  | `sm` 소 | 7px 10px | 13px | 9px 18px | 12px |
  | `md` 중(기본) | 10px 12px | 14px | 11px 24px | 16px |
  | `lg` 대 | 14px 16px | 16px | 14px 30px | 20px |
- **형식 테마 4종** (`theme`):
  | theme | 특징 |
  |-------|------|
  | `basic` 기본 | 박스형 테두리, radius 8px (v1 스타일) |
  | `round` 라운드 | 필(pill) 형태 — 입력/버튼 radius 999px, textarea 는 16px |
  | `underline` 언더라인 | 테두리 없이 하단 2px 밑줄만, 포커스 시 밑줄 accent 색 (ring 없음) |
  | `square` 각진 | radius 0 의 직각 스타일 |
- **구현**:
  - `codegen.js` `genCSS(state)` 로 시그니처 변경 — SIZES/THEMES 맵에서 값을 뽑아
    CSS 문자열 조립, underline 은 별도 조건 블록(border-bottom 구조가 다름)
  - `genStandalone`/코드 모달/미리보기 모두 동일 경로 사용
  - `editor.js`: 에디터 문서에 주입된 생성 폼 `<style>` 태그를 `render()` 마다 갱신 →
    스타일 변경·undo/redo 시 캔버스에 즉시 반영 (WYSIWYG 유지)
- **선택 UI**: 아무 요소도 선택하지 않은 상태의 속성 패널 = "폼 스타일" 섹션
  - 크기: select (대/중/소)
  - 테마: 각 테마를 흉내낸 미니 프리뷰(입력 박스 모양) 버튼 4개, 현재 테마 하이라이트
- `components.js` 에 `FE.styleOptions` (size/theme 의 value·label 목록) 노출.

## 3. 수용 기준 (검증 체크리스트)

1. 팔레트에 "콘텐츠" 그룹 + 아코디언/탭 항목이 보이고 열로 드래그 삽입 가능
2. 아코디언: 항목 추가/삭제/제목·내용 편집이 캔버스에 즉시 반영, `firstOpen` 토글 동작,
   `exclusive` 켜면 생성 HTML 에 `name="acc-…"` 출현
3. 탭: 미리보기 iframe 안에서 탭 클릭 시 패널 전환 실제 동작
4. 탭이 있을 때만 생성 JS 에 탭 코드 포함, 없으면 미포함
5. 임의 요소(버튼·제목 등)에 정렬=가운데 지정 → 캔버스 & 생성 HTML 루트에 `text-align:center`
6. `marginBottom`, `customClass` 가 생성 HTML 에 반영, 기본값이면 미출력
7. 스타일 템플릿: 크기 대/소, 테마 라운드/언더라인/각진 각각 선택 시 캔버스·생성 CSS 즉시 변경,
   undo 로 스타일 복귀, 선택 해제 시 속성 패널에 "폼 스타일" 섹션 표시
8. 기존 회귀 없음: 팔레트 드랍/이동/undo/redo/코드 모달/미리보기/다운로드 정상, 콘솔 에러 0

## 4. 변경 파일

- `js/components.js` — accordion/tabs 레지스트리, 콘텐츠 그룹, commonDefaults/commonSchema
- `js/codegen.js` — rootAttrs 헬퍼, accordion/tabs 렌더러, genCSS 확장, genJS(state) 조건부 생성
- `js/editor.js` — makeElement 공통 병합, renderProps 공통 섹션, buildPropField `items` kind, genJS 호출부
- `css/editor.css` — .props-sep, items 편집기 스타일

## 5. 이번 라운드 제외 (라운드 2 후보)

- 추가 입력 타입(전화번호/URL/시간/슬라이더/색상/토글 스위치)
- 이미지·여백(spacer)·HTML 블록 컴포넌트
- 폼 전체 설정(선택 해제 시 속성 패널에 action/method/최대 너비)
- 입력 계열 공통 확장(기본값, 비활성화), 팔레트 검색
- 탭/아코디언 내부에 다른 컴포넌트 중첩 드랍(대형 작업 — 별도 설계 필요)
