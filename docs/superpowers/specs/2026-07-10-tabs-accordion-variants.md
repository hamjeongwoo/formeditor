# 탭·아코디언 스타일 템플릿 (variant)

날짜: 2026-07-10 · 요청: "탭과 아코디언 속성에 스타일 템플릿을 3개씩 추가해줘"

## 개요

탭과 아코디언 컴포넌트에 요소별 `variant` 속성을 추가해, 기존 기본 스타일 외에
각 3개의 스타일 템플릿을 속성 패널에서 선택할 수 있다.

| 컴포넌트 | 기본값 | 추가 템플릿 3종 |
|---|---|---|
| 탭 | `underline` 밑줄 | `pill` 알약형 · `boxed` 박스형 · `segment` 세그먼트 |
| 아코디언 | `box` 박스 | `filled` 채움 헤더 · `line` 라인(미니멀) · `card` 분리 카드 |

## 구현

- **components.js** — 두 컴포넌트 `defaults()`에 `variant` 추가, schema에
  `kind:'select'` "스타일 템플릿" 항목 추가 (속성 패널은 schema 주도라 UI 코드 변경 없음).
- **codegen.js `renderElement`** — 기본값이 아닐 때만 루트 클래스에 수식자 부착:
  `form-tabs tabs-pill`, `form-accordion acc-card` 식. 기본값·`variant` 없음(구버전
  저장 상태)은 수식자 없이 기존과 동일하게 렌더 → 하위 호환.
- **codegen.js `genCSS`** — 템플릿별 규칙 추가. 크기(sm/md/lg) 토큰(`sz.pad`,
  `sz.font`)을 그대로 사용하므로 크기 템플릿과 조합 가능. 다크 테마 블록에
  템플릿별 오버라이드 추가 (알약 active 대비색, 세그먼트 트랙/썸 색 등).
- 캔버스·미리보기·내보내기가 동일 genCSS/renderElement 경로 공유 → WYSIWYG 자동 유지.
- ARIA 마크업(role=tab/tabpanel, roving tabindex)과 생성 JS는 템플릿과 무관하게 동일.

## 검증 (localhost:8734, 2026-07-10)

- genHTML/genCSS: 8개 조합(각 4 variant) 클래스·CSS 규칙 전부 존재, 다크 테마 규칙 포함 — 전 항목 통과.
- 캔버스 실측: pill(999px 라운드·브랜드 배경·흰 글자), boxed(8px 상단 라운드·테두리 연결),
  segment(inline-flex 트랙·흰 active·그림자), filled(회색 헤더), line(하단 보더만·radius 0),
  card(보더 없음·그림자·10px 라운드) 모두 computed style로 확인.
- 기본값 복귀 시 수식자 클래스 제거 확인, variant 변경 undo 정상(10회 연속), 콘솔 에러 0.
