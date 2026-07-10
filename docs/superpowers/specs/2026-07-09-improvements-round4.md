# 개선 라운드 4 (자율 루프 1/3) — 정확성 · 접근성

Date: 2026-07-09
Status: 팀 리뷰(버그·UX·생성코드 3관점 병렬) 결과 중 정확성/접근성 항목 구현
발견 출처: 리뷰 에이전트 3명, 총 24건 → 본 라운드 11건 / 라운드 5(UX) 8건 / 라운드 6(검증·보안·성능) 5건

## 구현 항목

### codegen.js — 생성 코드 결함
1. **[HIGH] tel/time/url 입력 스타일 누락** — 공통 입력 셀렉터에 3종 추가.
   color 는 전용 규칙(56×38px 스와치, 테마 radius/border) + 다크 오버라이드.
2. **[HIGH] 탭 접근성** — 탭 버튼에 `id`/`aria-controls`/roving `tabindex`,
   패널에 `id`/`aria-labelledby`/`tabindex="0"`. 생성 JS 에 화살표/Home/End 키 내비게이션.
3. **[HIGH] 스위치 키보드 포커스 표시 없음** — `input:focus-visible + .switch-track`
   아웃라인 링 추가 (다크 테마 색 오버라이드).
4. **[MED] helpText 접근성** — `.form-help` 에 `id="f-{id}-help"` 부여,
   해당 컨트롤(input/textarea/select/fieldset/range/switch)에 `aria-describedby` 연결.
5. **[MED] range 속성 무검증** — min/max NaN→0/100 폴백, min>max 스왑, step≤0→1.
   초기 output 값의 `|| 100` falsy 버그(max=0일 때 오계산) 수정 + [min,max] 클램프.
6. **[MED] spacer 가 공통 속성 무시** — `rootAttrs(el, base, extraStyle)` 확장 후 적용.
7. **[LOW] maxWidth 'NaNpx' 생성** — 폼 최대너비·이미지 최대너비 모두 NaN/0 이하 → 폴백.
8. **[MED] 색 대비 AA 미달** — 활성 탭 텍스트/보더 #3d59e0, range output #3450c9,
   다크 placeholder #8a94ad 로 상향.
9. **[LOW] 포커스 링이 forced-colors(고대비)에서 소실** — `outline: none` 을
   `outline: 2px solid transparent` 로 교체(고대비 모드에서 아웃라인 자동 복원).

### editor.js — 에디터 결함
10. **[MED] 복제 시 name 중복 → 라디오 그룹 병합** — 복제 시 name 이 있으면 `_copy` 접미사.
11. **[MED] 제자리 드랍이 dead undo 스냅샷 생성** — 요소/행 드랍 모두 최종 위치가
    동일하면 pushHistory·render 생략.

## 다음 라운드로 이월
- 라운드 5 (UX): beforeunload+localStorage 자동저장, 요소 ↑/↓ 이동(+Alt+화살표),
  행 레이아웃 사후 변경, 빈 캔버스 드랍 시 행 자동 생성, 삭제 토스트(undo 안내),
  폼 설정 발견성(빈 상태 문구 교정·Esc 해제·폼 설정 링크), 옵션/항목 순서 변경,
  팔레트 검색 무결과 안내, row-head 상시 흐린 노출
- 라운드 6 (검증·보안·성능): 인라인 검증 에러(aria-invalid, 체크박스 그룹 required 포함),
  HTML 블록 캔버스 비실행 렌더 + 미리보기 iframe sandbox, 텍스트 입력 부분 재렌더/디바운스
