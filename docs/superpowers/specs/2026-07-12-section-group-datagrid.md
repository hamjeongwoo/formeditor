# 섹션 그룹(rowspan 라벨) & 반복 테이블(데이터 그리드)

Date: 2026-07-12
Status: 사용자 요청 — 좌측 라벨이 여러 행을 묶는 관리자 폼 + 행 추가/삭제 테이블

## 요구사항
스크린샷 형태의 한국어 관리자 폼을 만들 수 있어야 한다.
1. **좌측 섹션 라벨 셀(rowspan 그룹)** — "기본정보", "가이드 & 템플릿" 같은 라벨이
   좌측에서 세로로 여러 행을 병합 셀처럼 묶어 우측 필드들을 시각적으로 그룹핑.
2. **반복 테이블 / 데이터 그리드** — 컬럼 헤더(선택 / 링크주소 / 상세설명)와
   `＋ 추가` / `− 삭제`로 행을 늘리고 줄이는 표. 행 0개 시 "등록된 행이 없습니다." 표시.

## 범위 (v1)
- 그룹 중첩 금지(1단계). 그룹 안↔밖 행 DnD 이동 제외(같은 컨테이너 내 재정렬만).
- 데이터 그리드는 정적 프리뷰(캔버스)로 표시, 실동작(추가/삭제)은 내보내기 JS.

## 추가 (2026-07-12) — 2단계 레이블: 행 좌측 라벨
스크린샷의 "가이드 & 템플릿 > 링크/파일첨부/작성예시" 처럼 그룹 라벨(1단계) 안에서
각 행에 자체 좌측 라벨(2단계)이 필요. 그룹 중첩 대신 **행에 선택적 라벨**을 추가.
- 상태: 일반 행에 선택적 `label`, `labelWidth`. `row.label != null` 이면 라벨 셀 렌더.
- codegen: `pushRows` 가 `.form-row-label`(flex 0 0 폭)을 콘텐츠 열 앞에 emit → 섹션 그룹
  안에서 2단계 라벨 열이 됨. `.form-row-label` CSS + 다크 오버라이드.
- editor: 행 머리에 `🏷` 토글 버튼(`toggleRowLabel`), 라벨 셀은 **인라인 input** — 타이핑은
  `render()` 없이 상태만 갱신(step 제목과 동일 패턴, 포커스 유지). 캔버스 클릭 위임은
  `.row-label-cell` 클릭을 무시.
- 조합: 섹션 그룹 + 라벨 붙은 내부 행들 = 스크린샷의 2단계 구조. (라벨 1개 : 행 1개)

### 행 라벨 위치 = 그룹 형태(variant)에 종속 (최종)
- **테두리 표(table, 기본)**: 행 라벨을 **왼쪽 셀**로 → `[그룹 라벨 | 행 라벨 셀 | 콘텐츠]` 3열 표.
  라벨 셀은 배경 + 세로 구분선, `--row-label-w`(기본 110px)로 폭 지정, 상단 정렬.
- **카드(card, 여백형)**: 행 라벨을 **콘텐츠 위 제목**으로 → `[그룹 라벨 | 콘텐츠]` 2열.
- CSS 로 분기: 기본 `.form-row-label`=전체폭 제목(카드·최상위 행), 표 변형은
  `.form-section:not(.section-card) .form-row.has-row-label > .form-row-label` 에서 왼쪽 셀로 오버라이드.
- 캔버스도 동일: `renderGroup` 이 `.group`/`.group.is-card` 클래스 부여, editor.css 가 같은 분기.

## 핵심 아키텍처 제약 (설계 근거)
- 상태 트리: `state.steps[].rows[].cols[].elements[]`. 요소 `{id, type, props}`.
- **WYSIWYG**: 캔버스는 `codegen.renderElementHTML(el)`로 내보내기와 동일 마크업을 그리고
  (editor.js `elementInnerHTML`), 생성 CSS는 `applyGeneratedCSS()`가 에디터 문서에도 주입 →
  **콘텐츠 CSS는 `genCSS` 한 곳에만** 넣으면 캔버스·미리보기·내보내기 3면 동시 반영.
  에디터 편집 크롬만 `editor.css`.
- undo/자동저장은 `JSON.parse(JSON.stringify(state))` → JSON 직렬화 가능하면 중첩도 동작.
- 편집 로직은 `activeRows()`만, 코드 생성은 전 스텝 순회.

## 설계 A — 섹션 그룹 (rowspan 라벨)

### 접근 (권장안)
CSS Grid rowspan 기각(행/열/DnD 전제 전면 재작성). 대신 **flex `align-items:stretch`
그룹 컨테이너**: 좌측 라벨 셀(고정폭 flex child)이 우측 행 스택 총 높이만큼 자동으로 늘어나
병합 셀처럼 보인다. 기존 행/열/DnD를 **중첩 재사용**.

### 상태 모델
`rows[]`에 판별자 `kind` 도입.
- 일반 행(기존, 하위호환): `{ id, cols:[...] }` — `kind` 없음.
- 그룹 노드: `{ id, kind:'group', label, labelWidth, labelAlign, rows:[ ...일반 행... ] }`

### 변경 파일
- **components.js**: `groupDefaults()` 팩토리 + `groupSchema`(라벨/폭/정렬) export.
- **codegen.js**:
  - `pushRows`에 `row.kind==='group'` 분기 → `.form-section > (.form-section-label + .form-section-body)` emit 후 내부 rows 재귀.
  - **공용 재귀 워커 `eachElement(rows, cb)`** 신설 → `hasType`/`hasRequiredCheckboxGroup`를 그룹 내부까지 순회하도록 교체(⚠ 검증 JS 누락 방지).
  - `genCSS`에 `.form-section/.form-section-label/.form-section-body` + 640px 세로 스택 + 다크 오버라이드.
- **editor.js**:
  - `makeGroup()` 추가(빈 일반 행 1개 포함).
  - 트리 탐색 재귀화: `findElement`, 신규 `findColById`, `findRowContainer`(행이 속한 배열+인덱스).
  - `render`/`renderRow`가 `kind==='group'`이면 `renderGroup` 호출.
  - DnD: 열 조회를 `findColById`로, 행 재정렬을 `findRowContainer`로(같은 컨테이너 내만).
  - 클릭 위임: 라벨 셀 클릭 → `selectedGroupId`(요소 선택과 분리), 그룹 전용 버튼(내부 행 추가/그룹 삭제/이동).
  - 속성 패널: `selectedGroupId` 있으면 `renderGroupProps`.
  - `changeRowLayout`를 `findRowContainer` 기반으로.
  - `uniqueFieldName`/`duplicateRow` 재귀화(name 중복 방지).
  - `restoreFromStorage` 그룹 노드 방어.
  - `＋ 섹션 그룹` 버튼 배선.
- **index.html**: `btn-add-row` 옆 `btn-add-group`.
- **editor.css**: `.group/.group-label/.group-body` 편집 크롬만.

## 설계 B — 데이터 그리드
`accordion`/`tabs`처럼 배열 props를 가진 일반 팔레트 컴포넌트.

### 상태 (registry `datagrid`)
```
defaults: {
  name: '',
  columns: [ { key, label, type, options? } ],   // type: text|number|date|select|checkbox
  initialRows, minRows, addLabel, deleteLabel, emptyText
}
```
- `type:'checkbox'` 컬럼(관례상 "선택")은 행 선택용 → `−삭제`는 체크된 행 삭제.

### 변경 파일
- **components.js**: `registry.datagrid` + `paletteOrder`에 삽입. 신규 스키마 `kind:'columns'`.
- **codegen.js**:
  - `renderElement`에 `case 'datagrid'` — `<table.form-datagrid>` + thead + tbody(initialRows개) + 빈 상태 tr + `<template>` + `＋추가`/`−삭제` 버튼.
  - `genCSS`에 `.form-datagrid` 표/셀/버튼/빈상태/다크.
  - `genJS`에 `if hasType(state,'datagrid')` 블록 — 추가(템플릿 복제·인덱스 재부여)/삭제(체크 행, minRows 하한)/전체선택/빈상태 토글.
- **editor.js**: `buildPropField`에 `kind:'columns'` 편집기(컬럼 라벨+type+select옵션+순서/추가/삭제).

## 엣지 케이스 · 리스크
- **JS 생성 누락(최상위 리스크)**: 순회 헬퍼가 그룹 내부를 못 보면 range/tabs/필수 체크박스/datagrid JS 누락 → 재귀 순회로 교체.
- **name 중복**: `uniqueFieldName`/`duplicateRow` 재귀화.
- **열 레이아웃·행 조작 무동작**: `changeRowLayout`/행 버튼을 `findRowContainer` 기반으로.
- **Delete 키 오작동**: 그룹 선택은 `selectedGroupId`로 요소 선택과 분리.
- datagrid: minRows 하한, 전부 삭제 시 빈 상태, select 컬럼 옵션 빈값, 컬럼 최소 1개, initialRows=0.
- 모바일: `.form-section` 세로 스택, datagrid 가로 스크롤.

## 구현 순서
1. 공용 재귀 순회 헬퍼(토대·회귀 방지) → 2. 데이터 그리드(국소적) → 3. 섹션 그룹(광범위).
각 단계 후 undo/자동저장/미리보기/내보내기 회귀·콘솔 에러 0 확인.

## 수용 기준
1. `＋ 섹션 그룹` → 라벨 셀이 내부 행 높이만큼 세로로 늘어나 병합 셀처럼(3면 동일).
2. 그룹 내부 팔레트 드랍·내부 행 추가·열 레이아웃 변경(⊞) 정상.
3. 데이터 그리드: 헤더 표시, 내보낸 폼에서 `＋추가`/`−삭제` 동작, 0개 시 빈 상태 문구.
4. 그룹 내부/데이터 그리드에 range·tabs·필수 체크박스 넣어도 JS 정상 생성.
5. 복제·undo·자동저장·기존 폼 회귀 없음, name 중복 없음, 콘솔 에러 0.

## 추가 기능 (같은 세션, 2026-07-12)
1. **데이터 그리드 행 컨트롤 옵션** (`rowControls`, 기본 켜짐): 선택 체크박스 열 + 추가/삭제
   버튼을 한 묶음으로 on/off. 끄면 고정 표(체크박스 열·버튼·행 템플릿 모두 제거).
2. **팔레트 카테고리 아코디언**: `initPalette` 재구성 — 카테고리별 접기/펼치기(`.palette-cat`),
   기본 펼침=템플릿·입력, 검색 시 매칭 카테고리 자동 펼침·빈 카테고리 숨김.
3. **템플릿 카테고리(10종)**: 팔레트 최상단. `TEMPLATES` + `insertTemplate` — 클릭 시 활성
   스텝에 완성 블록 append. (문의/회원가입/로그인/기본정보 섹션/가이드 섹션/배송/설문/예약/
   링크 목록/섹션 헤더) 기본정보·가이드는 섹션 그룹+행 라벨+데이터그리드 조합을 원클릭 재현.
4. **체크박스/라디오 옵션 가로 배치** (`inline`, 기본 세로): `form-group-inline` →
   `.form-check` 를 inline-flex 로. 라벨 위-배치 규칙(`.form-field > label`)과의 명시도
   충돌은 `.form-group.form-group-inline .form-check` 로 해결.
5. **캐시 무력화**: index.html 의 css/js 링크에 `?v=` 버전 파라미터 (편집 후 브라우저 강제 갱신).

## 추가 기능 (프리픽스, 2026-07-12)
6. **내보내기 클래스 프리픽스** (`_fe-`): 생성 코드(코드 보기·다운로드·미리보기)의 클래스명이
   삽입될 사이트의 기존 클래스와 충돌하지 않도록 `_fe-` 를 붙인다.
   - codegen: `GEN_CLASSES` 화이트리스트 기반 `prefixHtml`/`prefixCss`/`prefixJs`.
     - HTML: `class="..."` 값 중 **생성 클래스만** 프리픽스 (사용자 `customClass`·`id`·콘텐츠는 유지).
     - CSS: 클래스 선택자 `.foo` 만 (소수점 값·속성 선택자 제외).
     - JS: 선택자 `.foo`(화이트리스트 게이트로 `.forEach` 등 메서드 안전) + className/classList 리터럴.
   - `FE.codegen.genHTML/genCSS/genJS/genStandalone` = 프리픽스 적용(내보내기용).
     `genCanvasCSS`(신규)·`renderElementHTML` = 원본(에디터 캔버스용 — 편집 CSS 와 매칭).
   - 캔버스는 원본 클래스로 편집, 결과물만 프리픽스 → WYSIWYG 유지 + 충돌 방지.

## 알려진 특성
- 캔버스는 편집 뷰라 결과물과 완전히 동일하진 않음(라벨 인라인 입력·행 툴바 등 편집 크롬).
  단 섹션 그룹/행 라벨/데이터그리드는 결과물에 가깝게 렌더(WYSIWYG 지향). 최종 확인은 미리보기.
- 그룹 안↔밖 행 DnD 이동은 v1 범위 외(같은 컨테이너 내 재정렬만).
