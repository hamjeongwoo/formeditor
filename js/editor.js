/* ============================================================
 * editor.js — 에디터 핵심 로직
 * 상태 관리 · 캔버스 렌더링 · 드래그앤드랍 · 선택/속성 패널
 * 실행취소/다시실행 · 미리보기 · 코드 내보내기
 * ============================================================ */
(function () {
  'use strict';

  var FE = window.FormEditor;
  var registry = FE.registry;
  var esc = FE.codegen.escapeHtml;

  /* ── 상태 ─────────────────────────────────────── */
  var uidCounter = 0;
  function uid() { return ++uidCounter; }

  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  function makeElement(type) {
    /* 개별 기본값 + 공통 속성(정렬·여백·클래스) + 입력 공통(기본값·비활성화) 병합 */
    var props = Object.assign({}, FE.commonDefaults(), registry[type].defaults());
    if (FE.inputCommon.types.indexOf(type) > -1) {
      props = Object.assign({}, FE.inputCommon.defaults(), props);
    }
    /* 검증 규칙 기본값 (지원 타입만 — 글자수/패턴/숫자 범위) */
    var vc = FE.validationCommon;
    if (vc.lengthTypes.indexOf(type) > -1)  props = Object.assign({}, vc.lengthDefaults(), props);
    if (vc.patternTypes.indexOf(type) > -1) props = Object.assign({}, vc.patternDefaults(), props);
    if (vc.numberTypes.indexOf(type) > -1)  props = Object.assign({}, vc.numberDefaults(), props);
    return { id: uid(), type: type, props: props };
  }

  function defaultStyle() {
    return { size: 'md', theme: 'basic', labelPos: 'top', labelWidth: '90' };
  }

  function defaultFormSettings() {
    return { action: '', method: '', maxWidth: '', gap: '', stepIndicator: 'steps' };
  }

  function makeStep(title) {
    return { id: uid(), title: title, rows: [] };
  }

  function makeRow(widths) {
    return {
      id: uid(),
      cols: widths.map(function (w) {
        return { id: uid(), width: w, elements: [] };
      })
    };
  }

  /* 섹션 그룹 노드: 좌측 라벨 + 내부 행 스택 (v1 은 그룹 중첩 없음) */
  function makeGroup() {
    return {
      id: uid(),
      kind: 'group',
      label: '기본정보',
      labelWidth: '140',
      labelAlign: 'center',
      variant: 'table',
      rows: [makeRow(['1'])]
    };
  }

  /* 시작 시 보여줄 샘플 폼 */
  function initialState() {
    var heading = makeElement('heading');
    heading.props.text = '문의하기';

    var nameField = makeElement('text');
    nameField.props.label = '이름';
    nameField.props.name = 'user_name';
    nameField.props.required = true;

    var emailField = makeElement('email');
    emailField.props.label = '이메일';
    emailField.props.name = 'user_email';
    emailField.props.required = true;

    var message = makeElement('textarea');
    message.props.label = '문의 내용';
    message.props.name = 'message';
    message.props.required = true;

    var submit = makeElement('button');

    var r1 = makeRow(['1']);
    r1.cols[0].elements.push(heading);
    var r2 = makeRow(['1/2', '1/2']);
    r2.cols[0].elements.push(nameField);
    r2.cols[1].elements.push(emailField);
    var r3 = makeRow(['1']);
    r3.cols[0].elements.push(message);
    var r4 = makeRow(['1']);
    r4.cols[0].elements.push(submit);

    var step = makeStep('1단계');
    step.rows = [r1, r2, r3, r4];

    return {
      steps: [step],
      activeStep: 0,
      selectedId: null,
      selectedGroupId: null,
      style: defaultStyle(),
      formSettings: defaultFormSettings()
    };
  }

  var state = initialState();

  /* ── 스텝 접근자 ──
   * 편집 로직은 항상 "활성 스텝의 rows"만 다룬다 (코드 생성은 전 스텝 순회) */
  function clampActiveStep() {
    if (typeof state.activeStep !== 'number' || state.activeStep < 0) state.activeStep = 0;
    if (state.activeStep >= state.steps.length) state.activeStep = state.steps.length - 1;
  }

  function activeRows() {
    clampActiveStep();
    return state.steps[state.activeStep].rows;
  }

  /* ── 실행취소 / 다시실행 ───────────────────────── */
  var undoStack = [];
  var redoStack = [];
  var HISTORY_MAX = 50;
  var pendingSnapshot = null; // 텍스트 입력용: 포커스 시점 상태

  function pushHistory() {
    undoStack.push(clone(state));
    if (undoStack.length > HISTORY_MAX) undoStack.shift();
    redoStack = [];
    updateHistoryButtons();
  }

  /* 텍스트 입력은 포커스~첫 입력 사이에 한 번만 기록 */
  function beginTextEdit() { pendingSnapshot = clone(state); }
  function commitTextEdit() {
    if (pendingSnapshot) {
      undoStack.push(pendingSnapshot);
      if (undoStack.length > HISTORY_MAX) undoStack.shift();
      redoStack = [];
      pendingSnapshot = null;
      updateHistoryButtons();
    }
  }

  function undo() {
    if (!undoStack.length) return;
    pendingSnapshot = null;
    redoStack.push(clone(state));
    state = undoStack.pop();
    clampActiveStep();
    render();
    renderProps();
    updateHistoryButtons();
  }

  function redo() {
    if (!redoStack.length) return;
    pendingSnapshot = null;
    undoStack.push(clone(state));
    state = redoStack.pop();
    clampActiveStep();
    render();
    renderProps();
    updateHistoryButtons();
  }

  function updateHistoryButtons() {
    document.getElementById('btn-undo').disabled = !undoStack.length;
    document.getElementById('btn-redo').disabled = !redoStack.length;
  }

  /* ── 토스트 알림 ──────────────────────────────── */
  var toastEl = null;
  var toastTimer = null;

  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast';
      /* 스크린리더에도 알림 전달 — 조작을 방해하지 않도록 polite */
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2500);
  }

  /* ── 자동 저장 (localStorage) ──────────────────── */
  var STORAGE_KEY = 'formeditor-state-v1';

  function saveToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ state: state, uid: uidCounter }));
    } catch (e) { /* 저장 불가 환경(사파리 프라이빗 등)은 조용히 무시 */ }
  }

  function restoreFromStorage() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (e) { return false; }
    if (!saved || !saved.state) return false;
    if (!Array.isArray(saved.state.steps) && !Array.isArray(saved.state.rows)) return false;
    state = saved.state;
    uidCounter = Math.max(uidCounter, saved.uid || 0);
    /* 멀티 스텝 이전 버전(최상위 rows) → 1스텝 구조로 승격 */
    if (!Array.isArray(state.steps)) {
      state.steps = [{ id: uid(), title: '1단계', rows: state.rows }];
      delete state.rows;
    }
    /* 스텝 항목 방어: rows 없는 스텝 제거, 제목 기본값 보강 */
    state.steps = state.steps.filter(function (st) { return st && Array.isArray(st.rows); });
    if (!state.steps.length) state.steps = [makeStep('1단계')];
    state.steps.forEach(function (st, i) {
      if (typeof st.title !== 'string' || !st.title.trim()) st.title = (i + 1) + '단계';
      if (st.id == null) st.id = uid();
      /* 섹션 그룹 노드 방어: rows 배열/id 보강, 손상된 행 제거 */
      st.rows = st.rows.filter(function (row) {
        if (!row) return false;
        if (row.kind === 'group') {
          if (!Array.isArray(row.rows)) row.rows = [];
          if (row.id == null) row.id = uid();
          if (row.labelWidth == null) row.labelWidth = '140';
          return true;
        }
        return Array.isArray(row.cols);
      });
    });
    clampActiveStep();
    /* 이후 버전에서 스키마가 늘어나도 기본값과 병합해 방어 */
    state.style = Object.assign(defaultStyle(), state.style || {});
    state.formSettings = Object.assign(defaultFormSettings(), state.formSettings || {});
    if (!('selectedId' in state)) state.selectedId = null;
    if (!('selectedGroupId' in state)) state.selectedGroupId = null;
    return true;
  }

  /* ── 상태 탐색 헬퍼 (활성 스텝 안에서 — 섹션 그룹 내부까지 재귀) ────── */
  function findElementInRows(rows, id) {
    for (var ri = 0; ri < rows.length; ri++) {
      var row = rows[ri];
      if (row.kind === 'group') {
        var nested = findElementInRows(row.rows, id);
        if (nested) return nested;
        continue;
      }
      for (var ci = 0; ci < row.cols.length; ci++) {
        var col = row.cols[ci];
        for (var ei = 0; ei < col.elements.length; ei++) {
          if (col.elements[ei].id === id) {
            return { row: row, col: col, el: col.elements[ei], ri: ri, ci: ci, ei: ei };
          }
        }
      }
    }
    return null;
  }

  function findElement(id) {
    return findElementInRows(activeRows(), id);
  }

  /* 열 id 로 열 객체 조회 (그룹 내부 포함) */
  function findColById(colId) {
    var result = null;
    (function walk(rows) {
      rows.forEach(function (row) {
        if (result) return;
        if (row.kind === 'group') { walk(row.rows); return; }
        row.cols.forEach(function (col) { if (col.id === colId) result = col; });
      });
    })(activeRows());
    return result;
  }

  /* 행(또는 그룹) 을 직접 담고 있는 배열 + 인덱스 반환 (그룹 내부 포함)
   * → { arr, index, row, group }. 없으면 null */
  function findRowContainer(rowId) {
    function search(rows, group) {
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].id === rowId) return { arr: rows, index: i, row: rows[i], group: group };
        if (rows[i].kind === 'group') {
          var r = search(rows[i].rows, rows[i]);
          if (r) return r;
        }
      }
      return null;
    }
    return search(activeRows(), null);
  }

  /* 그룹 id 로 그룹 노드 + 담긴 배열/인덱스 조회 */
  function findGroup(id) {
    var rows = activeRows();
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].kind === 'group' && rows[i].id === id) {
        return { arr: rows, index: i, group: rows[i] };
      }
    }
    return null;
  }

  /* 행 배열 안에 요소가 하나라도 있는지 (그룹 내부 포함) */
  function rowsHaveElements(rows) {
    return (rows || []).some(function (row) {
      if (row.kind === 'group') return rowsHaveElements(row.rows);
      return (row.cols || []).some(function (col) { return col.elements.length > 0; });
    });
  }

  /* ── DOM 참조 ─────────────────────────────────── */
  var canvasEl = document.getElementById('canvas');
  var propsBody = document.getElementById('props-body');
  var appEl = document.getElementById('app');

  /* ── 캔버스 렌더링 ─────────────────────────────── */
  /* 생성 폼 CSS 를 에디터 문서에 주입/갱신 — 스타일 템플릿 변경·undo 시 즉시 반영 */
  function applyGeneratedCSS() {
    var tag = document.getElementById('generated-form-style');
    if (!tag) {
      tag = document.createElement('style');
      tag.id = 'generated-form-style';
      document.head.appendChild(tag);
    }
    /* 캔버스는 원본 클래스 사용 (프리픽스 없는 genCanvasCSS) — 편집 CSS·요소 마크업과 매칭 */
    var css = FE.codegen.genCanvasCSS(state);
    if (tag.textContent !== css) tag.textContent = css;
  }

  function render() {
    applyGeneratedCSS();
    saveToStorage();
    renderStepBar();
    canvasEl.innerHTML = '';

    var rows = activeRows();
    if (!rows.length) {
      var empty = document.createElement('div');
      empty.className = 'canvas-empty';
      empty.innerHTML = '아래 <b>＋ 행 추가</b> 버튼으로 시작하세요';
      canvasEl.appendChild(empty);
      return;
    }

    rows.forEach(function (row, i) {
      if (row.kind === 'group') canvasEl.appendChild(renderGroup(row, i, rows.length));
      else canvasEl.appendChild(renderRow(row, i, rows.length));
    });
  }

  /* 섹션 그룹: 좌측 라벨 셀(선택 가능) + 내부 행 스택 + 행 추가 버튼 */
  function renderGroup(group, index, total) {
    var groupEl = document.createElement('div');
    groupEl.className = 'group' + (group.variant === 'card' ? ' is-card' : '') +
      (state.selectedGroupId === group.id ? ' selected' : '');
    groupEl.dataset.groupId = group.id;

    var head = document.createElement('div');
    head.className = 'group-head';
    head.innerHTML =
      '<span class="group-tag">▤ 섹션 그룹</span>' +
      '<span class="group-head-label">' + esc(group.label || '') + '</span>' +
      '<button class="group-up" title="그룹 위로 이동" aria-label="그룹 위로 이동"' +
        (index === 0 ? ' disabled' : '') + '>↑</button>' +
      '<button class="group-down" title="그룹 아래로 이동" aria-label="그룹 아래로 이동"' +
        (index === total - 1 ? ' disabled' : '') + '>↓</button>' +
      '<button class="group-del" title="그룹 삭제" aria-label="그룹 삭제">✕</button>';
    groupEl.appendChild(head);

    var cols = document.createElement('div');
    cols.className = 'group-cols';

    var labelCell = document.createElement('div');
    labelCell.className = 'group-label' + (group.labelAlign === 'top' ? ' label-top' : '') +
      (state.selectedGroupId === group.id ? ' selected' : '');
    labelCell.style.setProperty('--section-label-w', (parseInt(group.labelWidth, 10) || 140) + 'px');
    labelCell.dataset.groupLabel = group.id;
    labelCell.title = '클릭하여 그룹 라벨 편집';
    labelCell.textContent = group.label || '(라벨 없음)';
    cols.appendChild(labelCell);

    var body = document.createElement('div');
    body.className = 'group-body';
    (group.rows || []).forEach(function (r, ri) {
      body.appendChild(renderRow(r, ri, group.rows.length));
    });
    var addRowBtn = document.createElement('button');
    addRowBtn.className = 'group-add-row';
    addRowBtn.dataset.groupAddRow = group.id;
    addRowBtn.textContent = '＋ 행';
    body.appendChild(addRowBtn);
    cols.appendChild(body);

    groupEl.appendChild(cols);
    return groupEl;
  }

  /* ── 스텝 탭바 (캔버스 상단) ──
   * DnD 가 #canvas 직계 자식이 .row 라는 전제를 쓰므로 캔버스 밖에 둔다 */
  var stepBarEl = null;

  function renderStepBar() {
    if (!stepBarEl) return;
    var html = state.steps.map(function (st, i) {
      var active = i === state.activeStep;
      return '<button type="button" class="step-tab' + (active ? ' active' : '') + '"' +
        ' data-idx="' + i + '"' + (active ? ' aria-current="true"' : '') +
        ' title="' + esc(st.title) + ' 편집">' +
        '<span class="step-tab-num">' + (i + 1) + '</span>' + esc(st.title) + '</button>';
    }).join('');
    html += '<button type="button" class="step-add" title="새 스텝 추가">＋ 스텝</button>';
    stepBarEl.innerHTML = html;
  }

  function initStepBar() {
    stepBarEl = document.createElement('div');
    stepBarEl.className = 'step-bar';
    stepBarEl.id = 'step-bar';
    stepBarEl.setAttribute('role', 'tablist');
    stepBarEl.setAttribute('aria-label', '폼 스텝');
    canvasEl.parentNode.insertBefore(stepBarEl, canvasEl);

    stepBarEl.addEventListener('click', function (e) {
      if (previewing) return;
      var add = e.target.closest('.step-add');
      if (add) { addStep(); return; }
      var tab = e.target.closest('.step-tab');
      if (tab) setActiveStep(Number(tab.dataset.idx));
    });
  }

  /* ── 스텝 조작 ──
   * 전환은 뷰 동작이라 히스토리에 남기지 않고, 구조 변경(추가/삭제/이동/이름)만 기록 */
  function setActiveStep(i) {
    if (i === state.activeStep || i < 0 || i >= state.steps.length) return;
    state.activeStep = i;
    state.selectedId = null; /* 선택 요소는 이전 스텝 소속 — 패널을 폼 설정으로 되돌림 */
    state.selectedGroupId = null;
    render();
    renderProps();
  }

  function addStep() {
    pushHistory();
    state.steps.push(makeStep(state.steps.length + 1 + '단계'));
    state.activeStep = state.steps.length - 1;
    state.selectedId = null;
    state.selectedGroupId = null;
    render();
    renderProps();
    toast('스텝이 추가되었습니다 — 이름은 우측 스텝 관리에서 변경하세요');
  }

  function deleteStep(i) {
    if (state.steps.length <= 1) return;
    if (rowsHaveElements(state.steps[i].rows) &&
        !confirm('"' + state.steps[i].title + '" 스텝과 그 안의 요소가 모두 삭제됩니다. 계속할까요?')) {
      return;
    }
    pushHistory();
    state.steps.splice(i, 1);
    clampActiveStep();
    state.selectedId = null;
    state.selectedGroupId = null;
    render();
    renderProps();
    toast('스텝이 삭제되었습니다 — 실행취소: Ctrl+Z');
  }

  function moveStep(i, dir) {
    var to = i + dir;
    if (to < 0 || to >= state.steps.length) return;
    pushHistory();
    var moved = state.steps.splice(i, 1)[0];
    state.steps.splice(to, 0, moved);
    /* 활성 스텝이 이동에 휘말리면 따라간다 */
    if (state.activeStep === i) state.activeStep = to;
    else if (state.activeStep === to) state.activeStep = i;
    render();
    renderProps();
  }

  function renderRow(row, index, total) {
    var rowEl = document.createElement('div');
    rowEl.className = 'row' + (row.label != null ? ' has-row-label' : '');
    rowEl.dataset.id = row.id;

    var head = document.createElement('div');
    head.className = 'row-head';
    /* 경계 행에서는 이동 버튼 비활성화 — 무동작 클릭 대신 상태를 눈에 보이게 */
    head.innerHTML =
      '<span class="row-handle" draggable="true" title="드래그하여 행 순서 변경">⠿</span>' +
      '<span class="row-label">' + row.cols.map(function (c) { return c.width; }).join(' + ') + '</span>' +
      '<button class="row-up" title="행 위로 이동" aria-label="행 위로 이동"' +
        (index === 0 ? ' disabled' : '') + '>↑</button>' +
      '<button class="row-down" title="행 아래로 이동" aria-label="행 아래로 이동"' +
        (index === total - 1 ? ' disabled' : '') + '>↓</button>' +
      '<button class="row-label-toggle' + (row.label != null ? ' active' : '') +
        '" title="행 라벨 추가/제거" aria-label="행 라벨 추가/제거">🏷</button>' +
      '<button class="row-dup" title="행 복제" aria-label="행 복제">⧉</button>' +
      '<button class="row-layout" title="열 레이아웃 변경" aria-label="열 레이아웃 변경">⊞</button>' +
      '<button class="row-del" title="행 삭제" aria-label="행 삭제">✕</button>';
    rowEl.appendChild(head);

    var colsEl = document.createElement('div');
    colsEl.className = 'row-cols';
    row.cols.forEach(function (col) {
      var colEl = document.createElement('div');
      colEl.className = 'col';
      colEl.style.setProperty('--w', FE.fractionToPercent(col.width));

      var body = document.createElement('div');
      body.className = 'col-body';
      body.dataset.rowId = row.id;
      body.dataset.colId = col.id;

      if (!col.elements.length) {
        var hint = document.createElement('div');
        hint.className = 'col-empty';
        hint.textContent = '여기로 드래그';
        body.appendChild(hint);
      } else {
        col.elements.forEach(function (el) {
          body.appendChild(renderElementWrap(el));
        });
      }
      colEl.appendChild(body);
      colsEl.appendChild(colEl);
    });

    /* 행 라벨(2단계 레이블): 좌측에 인라인 편집 셀 — 타이핑은 재렌더 없이 상태만 갱신 */
    if (row.label != null) {
      var labelCell = document.createElement('div');
      labelCell.className = 'row-label-cell';
      labelCell.style.setProperty('--row-label-w', (parseInt(row.labelWidth, 10) || 110) + 'px');
      var labelInput = document.createElement('input');
      labelInput.type = 'text';
      labelInput.className = 'row-label-input';
      labelInput.value = row.label;
      labelInput.placeholder = '행 라벨';
      labelInput.addEventListener('focus', beginTextEdit);
      labelInput.addEventListener('input', function () {
        commitTextEdit();
        row.label = labelInput.value;
        saveToStorage();
      });
      labelCell.appendChild(labelInput);
      colsEl.insertBefore(labelCell, colsEl.firstChild);
    }

    rowEl.appendChild(colsEl);
    return rowEl;
  }

  function renderElementWrap(el) {
    var wrap = document.createElement('div');
    wrap.className = 'el-wrap' + (state.selectedId === el.id ? ' selected' : '');
    wrap.draggable = true;
    wrap.dataset.id = el.id;

    var actions = document.createElement('div');
    actions.className = 'el-actions';
    actions.innerHTML =
      '<button class="el-up" title="위로 이동 (Alt+↑)">↑</button>' +
      '<button class="el-down" title="아래로 이동 (Alt+↓)">↓</button>' +
      '<button class="el-dup" title="복제">⧉</button>' +
      '<button class="el-del" title="삭제">✕</button>';
    wrap.appendChild(actions);

    var inner = document.createElement('div');
    inner.className = 'el-inner';
    inner.innerHTML = elementInnerHTML(el);
    wrap.appendChild(inner);

    return wrap;
  }

  /* 캔버스용 요소 마크업 — html 블록은 실행하지 않고 코드 프리뷰로 표시
   * (에디터 문서에서의 스크립트 실행 차단, 실제 렌더는 sandbox 미리보기에서) */
  function elementInnerHTML(el) {
    if (el.type === 'html') {
      return '<div class="html-block-placeholder">' +
        '<span class="html-block-tag">&lt;/&gt; HTML 블록</span>' +
        '<pre>' + esc(el.props.code || '') + '</pre>' +
        '<span class="html-block-note">실제 렌더링은 미리보기에서 확인하세요</span>' +
        '</div>';
    }
    return FE.codegen.renderElementHTML(el);
  }

  /* 텍스트 입력 중 부분 재렌더: 해당 요소의 el-inner 만 갱신 (전체 재구축 방지) */
  function rerenderElement(id) {
    var loc = findElement(id);
    var wrap = canvasEl.querySelector('.el-wrap[data-id="' + id + '"]');
    if (!loc || !wrap) { render(); return; }
    wrap.querySelector('.el-inner').innerHTML = elementInnerHTML(loc.el);
    saveToStorage();
  }

  /* ── 팔레트 ───────────────────────────────────── */
  /* 팔레트 키보드 추가: 선택 요소 바로 뒤 → 없으면 마지막 행 첫 열 끝 → 행이 없으면 새 행 */
  function addElementFromPalette(type) {
    if (previewing) return; /* 미리보기 중에는 편집 불가 (마우스와 동일 규칙) */
    pushHistory();
    var newEl = makeElement(type);
    var loc = state.selectedId != null ? findElement(state.selectedId) : null;
    var rows = activeRows();
    if (loc) {
      loc.col.elements.splice(loc.ei + 1, 0, newEl);
    } else if (rows.length) {
      rows[rows.length - 1].cols[0].elements.push(newEl);
    } else {
      var newRow = makeRow(['1']);
      newRow.cols[0].elements.push(newEl);
      rows.push(newRow);
    }
    state.selectedId = newEl.id;
    render();
    renderProps();
    toast(registry[type].name + ' 추가됨 — 위치 이동: Alt+↑/↓');
  }

  /* ── 템플릿 (팔레트 최상단 카테고리) ──
   * build() 는 활성 스텝에 append 할 행(일반 행/섹션 그룹) 배열을 새 id 로 생성한다 */
  function tEl(type, props) {
    var el = makeElement(type);
    if (props) Object.keys(props).forEach(function (k) { el.props[k] = props[k]; });
    return el;
  }
  function tRow(widths, colGroups, label) {
    var r = makeRow(widths);
    (colGroups || []).forEach(function (els, i) { if (r.cols[i]) r.cols[i].elements = els; });
    if (label != null) { r.label = label; r.labelWidth = '110'; }
    return r;
  }
  function tGroup(label, variant, rows) {
    var g = makeGroup();
    g.label = label; g.variant = variant; g.rows = rows;
    return g;
  }
  function tGrid(name, cols, initialRows) {
    return tEl('datagrid', {
      name: name, columns: cols, initialRows: initialRows || '1', minRows: '0',
      rowControls: true, addLabel: '＋ 추가', deleteLabel: '− 삭제', emptyText: '등록된 행이 없습니다.'
    });
  }

  var TEMPLATES = [
    { key: 'contact', name: '문의하기', icon: '✉', build: function () {
      return [
        tRow(['1'], [[tEl('heading', { text: '문의하기', level: 'h2' })]]),
        tRow(['1/2', '1/2'], [[tEl('text', { label: '이름', name: 'name', required: true })],
                              [tEl('email', { label: '이메일', name: 'email', required: true })]]),
        tRow(['1'], [[tEl('textarea', { label: '문의 내용', name: 'message', required: true })]]),
        tRow(['1'], [[tEl('button', { text: '문의 보내기' })]])
      ];
    } },
    { key: 'signup', name: '회원가입', icon: '👤', build: function () {
      return [
        tRow(['1'], [[tEl('heading', { text: '회원가입', level: 'h2' })]]),
        tRow(['1'], [[tEl('text', { label: '아이디', name: 'username', required: true })]]),
        tRow(['1/2', '1/2'], [[tEl('password', { label: '비밀번호', name: 'password', required: true })],
                              [tEl('password', { label: '비밀번호 확인', name: 'password_confirm', required: true })]]),
        tRow(['1'], [[tEl('email', { label: '이메일', name: 'email', required: true })]]),
        tRow(['1'], [[tEl('checkbox-group', { label: '약관 동의', name: 'agree',
          options: ['이용약관에 동의합니다', '개인정보 처리방침에 동의합니다'], required: true })]]),
        tRow(['1'], [[tEl('button', { text: '가입하기' })]])
      ];
    } },
    { key: 'login', name: '로그인', icon: '🔑', build: function () {
      return [
        tRow(['1'], [[tEl('heading', { text: '로그인', level: 'h2' })]]),
        tRow(['1'], [[tEl('email', { label: '이메일', name: 'email', required: true })]]),
        tRow(['1'], [[tEl('password', { label: '비밀번호', name: 'password', required: true })]]),
        tRow(['1'], [[tEl('button', { text: '로그인' })]])
      ];
    } },
    { key: 'basic-info', name: '기본정보 (섹션)', icon: '▤', build: function () {
      return [tGroup('기본정보', 'table', [
        tRow(['1'], [[tEl('text', { label: '항목명', name: 'item_name', required: true })]], '항목명'),
        tRow(['1/2', '1/2'], [[tEl('text', { label: '번호', name: 'no' })],
                              [tEl('select', { label: '점검유형', name: 'type', options: ['전사', '부서', '개인'] })]], '분류'),
        tRow(['1'], [[tEl('radio-group', { label: '사용여부', name: 'use', options: ['사용', '미사용'] })]], '사용여부'),
        tRow(['1'], [[tEl('textarea', { label: '내용', name: 'content' })]], '내용')
      ])];
    } },
    { key: 'guide', name: '가이드 & 템플릿 (섹션)', icon: '▤', build: function () {
      return [tGroup('가이드 & 템플릿', 'table', [
        tRow(['1'], [[tGrid('links', [
          { key: 'sel', label: '선택', type: 'checkbox' },
          { key: 'url', label: '링크주소', type: 'text' },
          { key: 'desc', label: '상세설명', type: 'text' }
        ], '2')]], '링크'),
        tRow(['1'], [[tGrid('files', [
          { key: 'sel', label: '선택', type: 'checkbox' },
          { key: 'desc', label: '상세설명', type: 'text' },
          { key: 'file', label: '파일', type: 'text' }
        ], '0')]], '파일첨부'),
        tRow(['1'], [[tEl('textarea', { label: '', name: 'example', placeholder: '작성예시를 입력해주세요.' })]], '작성예시')
      ])];
    } },
    { key: 'shipping', name: '배송 정보', icon: '📦', build: function () {
      return [
        tRow(['1'], [[tEl('heading', { text: '배송 정보', level: 'h2' })]]),
        tRow(['1/2', '1/2'], [[tEl('text', { label: '받는 분', name: 'recipient', required: true })],
                              [tEl('tel', { label: '연락처', name: 'phone', required: true })]]),
        tRow(['1'], [[tEl('text', { label: '주소', name: 'address', required: true })]]),
        tRow(['1'], [[tEl('textarea', { label: '배송 요청사항', name: 'memo' })]])
      ];
    } },
    { key: 'survey', name: '설문조사', icon: '★', build: function () {
      return [
        tRow(['1'], [[tEl('heading', { text: '만족도 설문', level: 'h2' })]]),
        tRow(['1'], [[tEl('rating', { label: '전반적인 만족도', name: 'rating', max: 5 })]]),
        tRow(['1'], [[tEl('radio-group', { label: '재이용 의향', name: 'revisit', options: ['예', '아니오', '모르겠음'] })]]),
        tRow(['1'], [[tEl('checkbox-group', { label: '관심 분야', name: 'interests', options: ['가격', '품질', '서비스', '디자인'] })]]),
        tRow(['1'], [[tEl('textarea', { label: '의견', name: 'comment' })]]),
        tRow(['1'], [[tEl('button', { text: '제출' })]])
      ];
    } },
    { key: 'booking', name: '예약 신청', icon: '📅', build: function () {
      return [
        tRow(['1'], [[tEl('heading', { text: '예약 신청', level: 'h2' })]]),
        tRow(['1/2', '1/2'], [[tEl('date', { label: '예약 날짜', name: 'date', required: true })],
                              [tEl('time', { label: '예약 시간', name: 'time', required: true })]]),
        tRow(['1/2', '1/2'], [[tEl('number', { label: '인원', name: 'people' })],
                              [tEl('tel', { label: '연락처', name: 'phone', required: true })]]),
        tRow(['1'], [[tEl('text', { label: '이름', name: 'name', required: true })]]),
        tRow(['1'], [[tEl('button', { text: '예약하기' })]])
      ];
    } },
    { key: 'link-table', name: '링크 목록 (반복 테이블)', icon: '▦', build: function () {
      return [
        tRow(['1'], [[tEl('heading', { text: '관련 링크', level: 'h3' })]]),
        tRow(['1'], [[tGrid('links', [
          { key: 'sel', label: '선택', type: 'checkbox' },
          { key: 'title', label: '제목', type: 'text' },
          { key: 'url', label: '주소', type: 'text' }
        ], '2')]])
      ];
    } },
    { key: 'section-header', name: '섹션 헤더', icon: 'H', build: function () {
      return [
        tRow(['1'], [[tEl('heading', { text: '섹션 제목', level: 'h2' })]]),
        tRow(['1'], [[tEl('paragraph', { text: '이 섹션에 대한 설명을 입력하세요.' })]]),
        tRow(['1'], [[tEl('divider', {})]])
      ];
    } }
  ];

  function insertTemplate(key) {
    if (previewing) return;
    var t = null;
    for (var i = 0; i < TEMPLATES.length; i++) { if (TEMPLATES[i].key === key) { t = TEMPLATES[i]; break; } }
    if (!t) return;
    pushHistory();
    var target = activeRows();
    t.build().forEach(function (r) { target.push(r); });
    state.selectedId = null;
    state.selectedGroupId = null;
    render();
    renderProps();
    toast(t.name + ' 템플릿을 추가했습니다 — 실행취소: Ctrl+Z');
  }

  function initPalette() {
    var listEl = document.getElementById('palette-list');

    /* 카테고리 구성: 템플릿(최상단) → 컴포넌트 그룹(paletteOrder 순서) */
    var cats = [{ name: '템플릿', items: TEMPLATES.map(function (t) { return { template: t }; }) }];
    var byGroup = {}, order = [];
    FE.paletteOrder.forEach(function (type) {
      var g = registry[type].group;
      if (!byGroup[g]) { byGroup[g] = []; order.push(g); }
      byGroup[g].push({ type: type });
    });
    order.forEach(function (g) { cats.push({ name: g, items: byGroup[g] }); });

    cats.forEach(function (cat, idx) {
      var catEl = document.createElement('div');
      /* 기본: 템플릿·입력 카테고리만 펼침 (나머지는 접어서 정리) */
      var open = idx <= 1;
      catEl.className = 'palette-cat' + (open ? ' open' : '');

      var head = document.createElement('button');
      head.type = 'button';
      head.className = 'palette-cat-head';
      head.setAttribute('aria-expanded', open ? 'true' : 'false');
      head.innerHTML = '<span class="palette-cat-arrow" aria-hidden="true">▸</span>' +
        '<span class="palette-cat-name">' + esc(cat.name) + '</span>' +
        '<span class="palette-cat-count">' + cat.items.length + '</span>';
      catEl.appendChild(head);

      var bodyEl = document.createElement('div');
      bodyEl.className = 'palette-cat-body';
      cat.items.forEach(function (it) {
        var item = document.createElement('div');
        var isTpl = !!it.template;
        var def = isTpl ? it.template : registry[it.type];
        item.className = 'palette-item' + (isTpl ? ' palette-template' : '');
        item.tabIndex = 0;
        item.setAttribute('role', 'button');
        item.dataset.search = def.name.toLowerCase();
        if (isTpl) {
          item.dataset.template = it.template.key;
          item.draggable = false;
          item.setAttribute('aria-label', def.name + ' 템플릿 — 캔버스에 추가');
        } else {
          item.dataset.type = it.type;
          item.draggable = true;
          item.setAttribute('aria-label', def.name + ' — 캔버스에 추가');
        }
        item.innerHTML =
          '<span class="palette-icon">' + esc(def.icon) + '</span>' +
          '<span>' + esc(def.name) + '</span>';
        bodyEl.appendChild(item);
      });
      catEl.appendChild(bodyEl);
      listEl.appendChild(catEl);
    });

    /* 검색 무결과 안내 */
    var emptyMsg = document.createElement('p');
    emptyMsg.className = 'palette-empty';
    emptyMsg.hidden = true;
    listEl.parentNode.appendChild(emptyMsg);

    /* 아코디언 토글 + 템플릿 클릭 삽입 */
    listEl.addEventListener('click', function (e) {
      var head = e.target.closest('.palette-cat-head');
      if (head) {
        var cat = head.closest('.palette-cat');
        var isOpen = cat.classList.toggle('open');
        head.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        return;
      }
      var tpl = e.target.closest('.palette-item[data-template]');
      if (tpl) insertTemplate(tpl.dataset.template);
    });

    /* 검색 필터: 이름 부분일치, 매칭 있는 카테고리는 자동 펼침, 빈 카테고리는 숨김 */
    var searchInput = document.getElementById('palette-search');
    searchInput.addEventListener('input', function () {
      var q = searchInput.value.trim().toLowerCase();
      var anyVisible = false;
      listEl.querySelectorAll('.palette-cat').forEach(function (cat) {
        var catHasVisible = false;
        cat.querySelectorAll('.palette-item').forEach(function (item) {
          var show = !q || item.dataset.search.indexOf(q) > -1;
          item.hidden = !show;
          if (show) { catHasVisible = true; anyVisible = true; }
        });
        cat.hidden = !catHasVisible;
        if (q && catHasVisible) {
          cat.classList.add('open');
          cat.querySelector('.palette-cat-head').setAttribute('aria-expanded', 'true');
        }
      });
      emptyMsg.hidden = anyVisible;
      if (!anyVisible) emptyMsg.textContent = '"' + searchInput.value.trim() + '" 검색 결과 없음';
    });

    listEl.addEventListener('dragstart', function (e) {
      var item = e.target.closest('.palette-item[data-type]');
      if (!item) return;
      dragData = { kind: 'palette', type: item.dataset.type };
      e.dataTransfer.setData('text/plain', item.dataset.type);
      e.dataTransfer.effectAllowed = 'copy';
      item.classList.add('dragging');
    });
    listEl.addEventListener('dragend', function (e) {
      var item = e.target.closest('.palette-item');
      if (item) item.classList.remove('dragging');
      endDrag();
    });

    /* 키보드: Enter/Space = 추가(컴포넌트)·삽입(템플릿), ↑/↓ = 보이는 항목 이동 */
    listEl.addEventListener('keydown', function (e) {
      var item = e.target.closest('.palette-item');
      if (!item) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (item.dataset.template) insertTemplate(item.dataset.template);
        else addElementFromPalette(item.dataset.type);
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        var visible = Array.prototype.filter.call(
          listEl.querySelectorAll('.palette-item'),
          function (n) { return !n.hidden && n.offsetParent !== null; }
        );
        var next = visible[visible.indexOf(item) + (e.key === 'ArrowDown' ? 1 : -1)];
        if (next) next.focus();
      }
    });
  }

  /* ── 드래그앤드랍 ─────────────────────────────── */
  var dragData = null; // {kind:'palette',type} | {kind:'element',id} | {kind:'row',id}
  var indicator = document.createElement('div');
  indicator.className = 'drop-indicator';

  /* 열 밖(캔버스 여백) 드랍: Y 위치 기준으로 1열 행 생성 후 삽입 */
  function getRowInsertIndexByY(clientY) {
    /* 최상위 슬롯(일반 행 + 섹션 그룹)을 함께 세어 activeRows 인덱스와 일치시킨다 */
    var nodes = canvasEl.querySelectorAll(':scope > .row, :scope > .group');
    for (var i = 0; i < nodes.length; i++) {
      var rect = nodes[i].getBoundingClientRect();
      if (clientY < rect.top + rect.height / 2) return i;
    }
    return nodes.length;
  }

  function handleCanvasGapDrop(e) {
    if (!dragData || (dragData.kind !== 'palette' && dragData.kind !== 'element')) return;
    var insertIdx = getRowInsertIndexByY(e.clientY);
    var newRow = makeRow(['1']);
    if (dragData.kind === 'palette') {
      pushHistory();
      var newEl = makeElement(dragData.type);
      newRow.cols[0].elements.push(newEl);
      activeRows().splice(insertIdx, 0, newRow);
      state.selectedId = newEl.id;
      render();
      renderProps();
    } else {
      var loc = findElement(dragData.id);
      if (!loc) return;
      pushHistory();
      loc.col.elements.splice(loc.ei, 1);
      newRow.cols[0].elements.push(loc.el);
      activeRows().splice(insertIdx, 0, newRow);
      render();
    }
  }

  function endDrag() {
    dragData = null;
    canvasEl.classList.remove('canvas-drop');
    if (indicator.parentNode) indicator.parentNode.removeChild(indicator);
    canvasEl.querySelectorAll('.drag-over').forEach(function (n) { n.classList.remove('drag-over'); });
    canvasEl.querySelectorAll('.row-drop-before, .row-drop-after').forEach(function (n) {
      n.classList.remove('row-drop-before', 'row-drop-after');
    });
    canvasEl.querySelectorAll('.el-dragging').forEach(function (n) { n.classList.remove('el-dragging'); });
  }

  /* 열 안에서 마우스 Y 좌표 기준 삽입 인덱스 계산 */
  function getInsertIndex(colBody, clientY) {
    var wraps = Array.prototype.slice.call(colBody.querySelectorAll(':scope > .el-wrap'));
    for (var i = 0; i < wraps.length; i++) {
      var rect = wraps[i].getBoundingClientRect();
      if (clientY < rect.top + rect.height / 2) return i;
    }
    return wraps.length;
  }

  function positionIndicator(colBody, index) {
    var wraps = Array.prototype.slice.call(colBody.querySelectorAll(':scope > .el-wrap'));
    colBody.appendChild(indicator);
    if (!wraps.length) {
      indicator.style.top = '6px';
    } else if (index === 0) {
      indicator.style.top = Math.max(0, wraps[0].offsetTop - 4) + 'px';
    } else {
      var prev = wraps[index - 1];
      indicator.style.top = (prev.offsetTop + prev.offsetHeight + 1) + 'px';
    }
  }

  function initCanvasDnD() {
    /* 캔버스 요소 드래그 시작 (요소 이동 / 행 이동) */
    canvasEl.addEventListener('dragstart', function (e) {
      var handle = e.target.closest('.row-handle');
      if (handle) {
        var rowEl = handle.closest('.row');
        dragData = { kind: 'row', id: Number(rowEl.dataset.id) };
        e.dataTransfer.setData('text/plain', 'row');
        e.dataTransfer.effectAllowed = 'move';
        return;
      }
      var wrap = e.target.closest('.el-wrap');
      if (wrap) {
        dragData = { kind: 'element', id: Number(wrap.dataset.id) };
        e.dataTransfer.setData('text/plain', 'element');
        e.dataTransfer.effectAllowed = 'move';
        setTimeout(function () { wrap.classList.add('el-dragging'); }, 0);
      }
    });

    canvasEl.addEventListener('dragend', endDrag);

    canvasEl.addEventListener('dragover', function (e) {
      if (!dragData) return;

      if (dragData.kind === 'row') {
        var overRow = e.target.closest('.row');
        canvasEl.querySelectorAll('.row-drop-before, .row-drop-after').forEach(function (n) {
          n.classList.remove('row-drop-before', 'row-drop-after');
        });
        if (!overRow) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        var rect = overRow.getBoundingClientRect();
        var before = e.clientY < rect.top + rect.height / 2;
        overRow.classList.add(before ? 'row-drop-before' : 'row-drop-after');
        return;
      }

      /* palette / element → 열 */
      var colBody = e.target.closest('.col-body');
      if (!colBody) {
        if (indicator.parentNode) indicator.parentNode.removeChild(indicator);
        canvasEl.querySelectorAll('.drag-over').forEach(function (n) { n.classList.remove('drag-over'); });
        /* 행 내부 데드존(열 사이 gap·행 머리)은 불허 — 진짜 캔버스 여백만 새 행 드랍 */
        if (e.target.closest('.row')) {
          canvasEl.classList.remove('canvas-drop');
          return;
        }
        e.preventDefault();
        e.dataTransfer.dropEffect = dragData.kind === 'palette' ? 'copy' : 'move';
        canvasEl.classList.add('canvas-drop');
        return;
      }
      canvasEl.classList.remove('canvas-drop');
      e.preventDefault();
      e.dataTransfer.dropEffect = dragData.kind === 'palette' ? 'copy' : 'move';
      canvasEl.querySelectorAll('.drag-over').forEach(function (n) {
        if (n !== colBody) n.classList.remove('drag-over');
      });
      colBody.classList.add('drag-over');
      positionIndicator(colBody, getInsertIndex(colBody, e.clientY));
    });

    canvasEl.addEventListener('drop', function (e) {
      if (!dragData) return;
      e.preventDefault();

      if (dragData.kind === 'row') {
        var overRow = e.target.closest('.row');
        if (overRow) {
          var targetId = Number(overRow.dataset.id);
          if (targetId !== dragData.id) {
            var rect = overRow.getBoundingClientRect();
            var before = e.clientY < rect.top + rect.height / 2;
            var fromLoc = findRowContainer(dragData.id);
            var toLoc = findRowContainer(targetId);
            /* v1: 같은 컨테이너(최상위 또는 동일 그룹) 안에서만 재정렬 */
            if (fromLoc && toLoc && fromLoc.arr === toLoc.arr) {
              var fromIdx = fromLoc.index;
              var toIdx = toLoc.index;
              if (fromIdx < toIdx) toIdx--;
              var insertAt = before ? toIdx : toIdx + 1;
              /* 결과 순서가 동일한 제자리 드랍이면 dead undo 스냅샷 방지 */
              if (insertAt !== fromIdx) {
                pushHistory();
                var arr = fromLoc.arr;
                var moved = arr.splice(fromIdx, 1)[0];
                arr.splice(insertAt, 0, moved);
                render();
              }
            }
          }
        }
        endDrag();
        return;
      }

      var colBody = e.target.closest('.col-body');
      if (!colBody) {
        /* 진짜 캔버스 여백에서만 새 행 생성 (행 내부 데드존은 무시) */
        if (!e.target.closest('.row')) handleCanvasGapDrop(e);
        endDrag();
        return;
      }

      var targetCol = findColById(Number(colBody.dataset.colId));
      if (!targetCol) { endDrag(); return; }

      var index = getInsertIndex(colBody, e.clientY);

      if (dragData.kind === 'palette') {
        pushHistory();
        var newEl = makeElement(dragData.type);
        targetCol.elements.splice(index, 0, newEl);
        state.selectedId = newEl.id;
        render();
        renderProps();
      } else if (dragData.kind === 'element') {
        var loc = findElement(dragData.id);
        if (loc) {
          var sameCol = loc.col === targetCol;
          if (sameCol && loc.ei < index) index--;
          /* 결과 위치가 동일한 제자리 드랍이면 dead undo 스냅샷 방지 */
          if (!(sameCol && index === loc.ei)) {
            pushHistory();
            loc.col.elements.splice(loc.ei, 1);
            targetCol.elements.splice(index, 0, loc.el);
            render();
          }
        }
      }
      endDrag();
    });
  }

  /* ── 선택 · 요소/행 조작 (클릭 위임) ─────────────── */
  function initCanvasClicks() {
    canvasEl.addEventListener('click', function (e) {
      /* 행 라벨 인라인 편집 클릭은 무시 (입력 포커스 유지) */
      if (e.target.closest('.row-label-cell')) return;

      /* 행 라벨 추가/제거 토글 */
      var rowLabelToggle = e.target.closest('.row-label-toggle');
      if (rowLabelToggle) {
        toggleRowLabel(Number(rowLabelToggle.closest('.row').dataset.id));
        return;
      }

      /* 섹션 그룹 라벨 셀 선택 */
      var groupLabel = e.target.closest('[data-group-label]');
      if (groupLabel) {
        selectGroup(Number(groupLabel.dataset.groupLabel));
        return;
      }

      /* 섹션 그룹 내부 행 추가 */
      var gAddRow = e.target.closest('[data-group-add-row]');
      if (gAddRow) {
        addRowToGroup(Number(gAddRow.dataset.groupAddRow));
        return;
      }

      /* 섹션 그룹 위/아래 이동 */
      var gMove = e.target.closest('.group-up, .group-down');
      if (gMove) {
        moveRow(Number(gMove.closest('.group').dataset.groupId),
                gMove.classList.contains('group-up') ? -1 : 1);
        return;
      }

      /* 섹션 그룹 삭제 */
      var gDel = e.target.closest('.group-del');
      if (gDel) {
        deleteGroup(Number(gDel.closest('.group').dataset.groupId));
        return;
      }

      /* 행 레이아웃 변경 — 레이아웃 모달을 대상 행 모드로 재사용 */
      var rowLayout = e.target.closest('.row-layout');
      if (rowLayout) {
        rowModalTargetId = Number(rowLayout.closest('.row').dataset.id);
        openModal('row-modal');
        return;
      }

      /* 행 위/아래 이동 */
      var rowMove = e.target.closest('.row-up, .row-down');
      if (rowMove) {
        moveRow(Number(rowMove.closest('.row').dataset.id),
                rowMove.classList.contains('row-up') ? -1 : 1);
        return;
      }

      /* 행 복제 */
      var rowDup = e.target.closest('.row-dup');
      if (rowDup) {
        duplicateRow(Number(rowDup.closest('.row').dataset.id));
        return;
      }

      /* 행 삭제 */
      var rowDel = e.target.closest('.row-del');
      if (rowDel) {
        var rowEl = rowDel.closest('.row');
        var delLoc = findRowContainer(Number(rowEl.dataset.id));
        if (delLoc) {
          pushHistory();
          var removed = delLoc.arr.splice(delLoc.index, 1)[0];
          if ((removed.cols || []).some(function (c) {
            return c.elements.some(function (el) { return el.id === state.selectedId; });
          })) {
            state.selectedId = null;
            renderProps();
          }
          render();
          toast('행이 삭제되었습니다 — 실행취소: Ctrl+Z');
        }
        return;
      }

      /* 요소 위/아래 이동 */
      var moveBtn = e.target.closest('.el-up, .el-down');
      if (moveBtn) {
        moveElement(Number(moveBtn.closest('.el-wrap').dataset.id),
                    moveBtn.classList.contains('el-up') ? -1 : 1);
        return;
      }

      /* 요소 복제 */
      var dup = e.target.closest('.el-dup');
      if (dup) {
        var id = Number(dup.closest('.el-wrap').dataset.id);
        var loc = findElement(id);
        if (loc) {
          pushHistory();
          var copy = clone(loc.el);
          copy.id = uid();
          /* name 그대로 복사하면 라디오 그룹이 하나로 병합되는 등 충돌 → 유일 접미사 부여 */
          if (copy.props.name && copy.props.name.trim()) {
            copy.props.name = uniqueFieldName(copy.props.name.trim());
          }
          loc.col.elements.splice(loc.ei + 1, 0, copy);
          state.selectedId = copy.id;
          render();
          renderProps();
        }
        return;
      }

      /* 요소 삭제 */
      var del = e.target.closest('.el-del');
      if (del) {
        deleteElement(Number(del.closest('.el-wrap').dataset.id));
        return;
      }

      /* 요소 선택 / 빈 곳 클릭 시 해제 (그룹 선택도 함께 해제) */
      var wrap = e.target.closest('.el-wrap');
      var newId = wrap ? Number(wrap.dataset.id) : null;
      if (newId !== state.selectedId || state.selectedGroupId != null) {
        state.selectedId = newId;
        state.selectedGroupId = null;
        render();
        renderProps();
      }
    });
  }

  /* ── 섹션 그룹 조작 ─────────────────────────────── */
  function selectGroup(id) {
    if (state.selectedGroupId === id && state.selectedId == null) return;
    state.selectedGroupId = id;
    state.selectedId = null;
    render();
    renderProps();
  }

  function addRowToGroup(id) {
    var loc = findGroup(id);
    if (!loc) return;
    pushHistory();
    loc.group.rows.push(makeRow(['1']));
    render();
  }

  /* 행 좌측 라벨(2단계 레이블) 추가/제거 토글 */
  function toggleRowLabel(id) {
    var loc = findRowContainer(id);
    if (!loc || loc.row.kind === 'group') return;
    pushHistory();
    if (loc.row.label != null) {
      delete loc.row.label;
      delete loc.row.labelWidth;
    } else {
      loc.row.label = '항목';
      loc.row.labelWidth = '100';
    }
    render();
  }

  function deleteGroup(id) {
    var loc = findGroup(id);
    if (!loc) return;
    if (rowsHaveElements(loc.group.rows) &&
        !confirm('"' + (loc.group.label || '섹션') + '" 그룹과 그 안의 요소가 모두 삭제됩니다. 계속할까요?')) {
      return;
    }
    pushHistory();
    loc.arr.splice(loc.index, 1);
    if (state.selectedGroupId === id) state.selectedGroupId = null;
    state.selectedId = null;
    render();
    renderProps();
    toast('그룹이 삭제되었습니다 — 실행취소: Ctrl+Z');
  }

  function addGroup() {
    if (previewing) return;
    pushHistory();
    var g = makeGroup();
    activeRows().push(g);
    state.selectedGroupId = g.id;
    state.selectedId = null;
    render();
    renderProps();
    toast('섹션 그룹 추가됨 — 좌측 라벨을 클릭해 이름을 바꾸세요');
  }

  function deleteElement(id) {
    var loc = findElement(id);
    if (!loc) return;
    pushHistory();
    loc.col.elements.splice(loc.ei, 1);
    if (state.selectedId === id) {
      state.selectedId = null;
      renderProps();
    }
    render();
    toast('요소가 삭제되었습니다 — 실행취소: Ctrl+Z');
  }

  /* 폼 전체에서 유일한 name 을 만들 때까지 _copy, _copy2… 접미사 부여
   * (생성 폼은 모든 스텝이 한 <form> 으로 합쳐지므로 전 스텝을 훑는다 — 그룹 내부 포함) */
  function uniqueFieldName(base) {
    var used = {};
    (function collect(rows) {
      (rows || []).forEach(function (row) {
        if (row.kind === 'group') { collect(row.rows); return; }
        row.cols.forEach(function (col) {
          col.elements.forEach(function (el) {
            if (el.props.name) used[el.props.name] = true;
          });
        });
      });
    })([].concat.apply([], state.steps.map(function (s) { return s.rows; })));
    var candidate = base + '_copy';
    var n = 2;
    while (used[candidate]) candidate = base + '_copy' + n++;
    return candidate;
  }

  /* 행 전체를 한 칸 위/아래 이동 (같은 컨테이너 안에서 — 경계에서는 무동작) */
  function moveRow(id, dir) {
    var loc = findRowContainer(id);
    if (!loc) return;
    var to = loc.index + dir;
    if (to < 0 || to >= loc.arr.length) return;
    pushHistory();
    var moved = loc.arr.splice(loc.index, 1)[0];
    loc.arr.splice(to, 0, moved);
    render();
  }

  /* 행/열/요소에 새 id 를 재발급 (복제용) — 그룹이면 내부 행까지 재귀 */
  function reassignRowIds(row, collector) {
    row.id = uid();
    if (row.kind === 'group') {
      (row.rows || []).forEach(function (r) { reassignRowIds(r, collector); });
      return;
    }
    row.cols.forEach(function (col) {
      col.id = uid();
      col.elements.forEach(function (el) {
        el.id = uid();
        if (collector) collector.push(el);
      });
    });
  }

  /* 행 복제: 행·열·요소 전부 새 id 발급 후 원본 바로 아래에 삽입.
   * name 은 삽입 뒤 하나씩 유일화해야 복제본끼리도 충돌하지 않는다
   * (uniqueFieldName 이 state 전체를 훑으므로 앞서 바꾼 이름이 다음 검사에 반영됨) */
  function duplicateRow(id) {
    var loc = findRowContainer(id);
    if (!loc) return;
    pushHistory();
    var copy = clone(loc.row);
    var copiedEls = [];
    reassignRowIds(copy, copiedEls);
    loc.arr.splice(loc.index + 1, 0, copy);
    copiedEls.forEach(function (el) {
      /* name 그대로 복사하면 라디오 그룹 병합 등 충돌 → 요소 복제와 동일 규칙 */
      if (el.props.name && el.props.name.trim()) {
        el.props.name = uniqueFieldName(el.props.name.trim());
      }
    });
    render();
    toast('행이 복제되었습니다 — 실행취소: Ctrl+Z');
  }

  /* 같은 열 안에서 한 칸 위/아래 이동 (경계에서는 무동작) */
  function moveElement(id, dir) {
    var loc = findElement(id);
    if (!loc) return;
    var to = loc.ei + dir;
    if (to < 0 || to >= loc.col.elements.length) return;
    pushHistory();
    loc.col.elements.splice(loc.ei, 1);
    loc.col.elements.splice(to, 0, loc.el);
    render();
  }

  /* ── 속성 패널 ────────────────────────────────── */
  function renderProps() {
    /* 섹션 그룹 선택 시 그룹 속성 (요소 선택과 분리된 상태) */
    if (state.selectedGroupId != null) {
      var gLoc = findGroup(state.selectedGroupId);
      if (gLoc) { renderGroupProps(gLoc.group); return; }
      state.selectedGroupId = null;
    }

    var loc = state.selectedId != null ? findElement(state.selectedId) : null;
    if (!loc) {
      renderFormStyleSection();
      return;
    }

    var el = loc.el;
    var def = registry[el.type];
    propsBody.innerHTML = '';

    /* 폼 설정으로 돌아가기 (Esc 와 동일) */
    var back = document.createElement('button');
    back.type = 'button';
    back.className = 'props-back';
    back.textContent = '← 폼 설정으로 (Esc)';
    back.addEventListener('click', deselect);
    propsBody.appendChild(back);

    var typeBadge = document.createElement('div');
    typeBadge.className = 'props-type';
    typeBadge.innerHTML = '<span class="palette-icon">' + esc(def.icon) + '</span> ' + esc(def.name);
    propsBody.appendChild(typeBadge);

    /* 주의가 필요한 컴포넌트(HTML 블록 등)의 경고 배너 */
    if (def.warn) {
      var warn = document.createElement('p');
      warn.className = 'props-warn';
      warn.textContent = '⚠ ' + def.warn;
      propsBody.appendChild(warn);
    }

    def.schema.forEach(function (field) {
      propsBody.appendChild(buildPropField(el, field));
    });

    /* 검증 규칙 섹션 (지원 타입만 — 글자수/패턴/숫자 범위) */
    var vFields = FE.validationSchemaFor(el.type);
    if (vFields.length) {
      var vSep = document.createElement('div');
      vSep.className = 'props-sep';
      vSep.textContent = '검증 규칙';
      propsBody.appendChild(vSep);
      vFields.forEach(function (field) {
        propsBody.appendChild(buildPropField(el, field));
      });
    }

    /* 공통 속성 섹션 (모든 컴포넌트) */
    var sep = document.createElement('div');
    sep.className = 'props-sep';
    sep.textContent = '공통 속성';
    propsBody.appendChild(sep);

    /* 입력 계열이면 기본값·비활성화 먼저 */
    if (FE.inputCommon.types.indexOf(el.type) > -1) {
      FE.inputCommon.schema.forEach(function (field) {
        propsBody.appendChild(buildPropField(el, field));
      });
    }

    FE.commonSchema.forEach(function (field) {
      propsBody.appendChild(buildPropField(el, field));
    });
  }

  function deselect() {
    if (state.selectedId == null && state.selectedGroupId == null) return;
    state.selectedId = null;
    state.selectedGroupId = null;
    render();
    renderProps();
  }

  /* 섹션 그룹 속성 패널 (라벨 텍스트 · 라벨 폭 · 세로 정렬) */
  function renderGroupProps(group) {
    propsBody.innerHTML = '';

    var back = document.createElement('button');
    back.type = 'button';
    back.className = 'props-back';
    back.textContent = '← 폼 설정으로 (Esc)';
    back.addEventListener('click', deselect);
    propsBody.appendChild(back);

    var badge = document.createElement('div');
    badge.className = 'props-type';
    badge.innerHTML = '<span class="palette-icon">▤</span> 섹션 그룹';
    propsBody.appendChild(badge);

    var hint = document.createElement('p');
    hint.className = 'props-hint';
    hint.innerHTML = '좌측 라벨이 우측 행들을<br>병합 셀처럼 세로로 감쌉니다';
    propsBody.appendChild(hint);

    function groupField(labelText, control) {
      var f = document.createElement('div');
      f.className = 'prop-field';
      var l = document.createElement('label');
      l.className = 'prop-label';
      l.textContent = labelText;
      f.appendChild(l);
      f.appendChild(control);
      propsBody.appendChild(f);
    }

    var labelInput = document.createElement('input');
    labelInput.type = 'text';
    labelInput.value = group.label || '';
    labelInput.placeholder = '예: 기본정보';
    labelInput.addEventListener('focus', beginTextEdit);
    labelInput.addEventListener('input', function () {
      commitTextEdit();
      group.label = labelInput.value;
      render();
    });
    groupField('라벨', labelInput);

    function groupSelect(key, options) {
      var sel = document.createElement('select');
      options.forEach(function (opt) {
        var o = document.createElement('option');
        o.value = opt.value;
        o.textContent = opt.label;
        if (String(group[key]) === String(opt.value)) o.selected = true;
        sel.appendChild(o);
      });
      sel.addEventListener('change', function () {
        pushHistory();
        group[key] = sel.value;
        render();
      });
      return sel;
    }

    groupField('그룹 형태', groupSelect('variant', [
      { value: 'table', label: '테두리 표 (기본)' },
      { value: 'card',  label: '카드 (여백형)' }
    ]));
    groupField('라벨 폭', groupSelect('labelWidth', [
      { value: '110', label: '110px' },
      { value: '140', label: '140px (기본)' },
      { value: '170', label: '170px' },
      { value: '200', label: '200px' }
    ]));
    groupField('라벨 세로 정렬', groupSelect('labelAlign', [
      { value: 'center', label: '가운데 (기본)' },
      { value: 'top',    label: '위' }
    ]));
  }

  /* 아무것도 선택하지 않았을 때: 폼 설정 + 폼 스타일 템플릿 */
  function renderFormStyleSection() {
    propsBody.innerHTML =
      '<div class="props-type">⚙ 폼 전체 설정</div>' +
      '<p class="props-hint">캔버스에서 요소를 선택하면<br>해당 요소의 속성이 표시됩니다</p>';

    /* ── 스텝 관리 ── */
    var stepSep = document.createElement('div');
    stepSep.className = 'props-sep';
    stepSep.textContent = '스텝 관리';
    propsBody.appendChild(stepSep);

    var stepList = document.createElement('div');
    stepList.className = 'options-list';
    state.steps.forEach(function (step, i) {
      var rowEl = document.createElement('div');
      rowEl.className = 'option-row' + (i === state.activeStep ? ' step-row-active' : '');

      var titleInput = document.createElement('input');
      titleInput.type = 'text';
      titleInput.value = step.title;
      titleInput.placeholder = (i + 1) + '단계';
      titleInput.setAttribute('aria-label', (i + 1) + '번째 스텝 이름');
      titleInput.addEventListener('focus', beginTextEdit);
      titleInput.addEventListener('input', function () {
        commitTextEdit();
        step.title = titleInput.value;
        saveToStorage();
        renderStepBar(); /* 전체 render() 는 캔버스 재구축이라 탭바만 갱신 */
      });

      /* 스텝 순서 이동 — makeMoveBtn 은 배열 직접 조작이라 activeStep 보정이 필요해 별도 구현 */
      function stepMoveBtn(dir) {
        var btn = document.createElement('button');
        btn.className = 'option-move';
        btn.textContent = dir < 0 ? '↑' : '↓';
        btn.title = dir < 0 ? '스텝 위로 이동' : '스텝 아래로 이동';
        btn.disabled = dir < 0 ? i === 0 : i === state.steps.length - 1;
        btn.addEventListener('click', function () { moveStep(i, dir); });
        return btn;
      }

      var delBtn = document.createElement('button');
      delBtn.className = 'option-del';
      delBtn.textContent = '✕';
      delBtn.title = '스텝 삭제';
      delBtn.disabled = state.steps.length <= 1;
      delBtn.addEventListener('click', function () { deleteStep(i); });

      rowEl.appendChild(titleInput);
      rowEl.appendChild(stepMoveBtn(-1));
      rowEl.appendChild(stepMoveBtn(1));
      rowEl.appendChild(delBtn);
      stepList.appendChild(rowEl);
    });

    var stepAddBtn = document.createElement('button');
    stepAddBtn.className = 'option-add';
    stepAddBtn.textContent = '＋ 스텝 추가';
    stepAddBtn.addEventListener('click', addStep);
    stepList.appendChild(stepAddBtn);
    propsBody.appendChild(stepList);

    /* 인디케이터 스타일 — 스텝이 2개 이상일 때 생성 폼에 표시됨 */
    if (state.steps.length > 1) {
      settingField('스텝 인디케이터', settingSelect('stepIndicator', [
        { value: 'steps', label: '번호 원형 + 제목' },
        { value: 'bar',   label: '진행률 바' }
      ]));
    } else {
      var stepHint = document.createElement('p');
      stepHint.className = 'props-hint';
      stepHint.innerHTML = '스텝이 2개 이상이면 생성 폼이<br>단계별 슬라이드 폼으로 바뀝니다';
      propsBody.appendChild(stepHint);
    }

    /* ── 폼 설정 (action/method/maxWidth/gap) ── */
    var setSep = document.createElement('div');
    setSep.className = 'props-sep';
    setSep.textContent = '폼 설정';
    propsBody.appendChild(setSep);

    function settingField(labelText, control) {
      var f = document.createElement('div');
      f.className = 'prop-field';
      var l = document.createElement('label');
      l.className = 'prop-label';
      l.textContent = labelText;
      f.appendChild(l);
      f.appendChild(control);
      propsBody.appendChild(f);
    }

    function settingText(key, placeholder) {
      var input = document.createElement('input');
      input.type = 'text';
      input.placeholder = placeholder || '';
      input.value = state.formSettings[key] || '';
      input.addEventListener('focus', beginTextEdit);
      input.addEventListener('input', function () {
        commitTextEdit();
        state.formSettings[key] = input.value;
        render();
      });
      return input;
    }

    function settingSelect(key, options) {
      var sel = document.createElement('select');
      options.forEach(function (opt) {
        var o = document.createElement('option');
        o.value = opt.value;
        o.textContent = opt.label;
        if (String(state.formSettings[key]) === String(opt.value)) o.selected = true;
        sel.appendChild(o);
      });
      sel.addEventListener('change', function () {
        pushHistory();
        state.formSettings[key] = sel.value;
        render();
      });
      return sel;
    }

    settingField('제출 주소 (action)', settingText('action', '/api/submit'));
    settingField('전송 방식 (method)', settingSelect('method', [
      { value: '',     label: '기본 (지정 안 함)' },
      { value: 'get',  label: 'GET' },
      { value: 'post', label: 'POST' }
    ]));
    settingField('폼 최대 너비 (px, 빈값=720)', settingText('maxWidth', '720'));
    settingField('필드 간격', settingSelect('gap', [
      { value: '',   label: '기본 (크기 템플릿 값)' },
      { value: '8',  label: '8px' },  { value: '12', label: '12px' },
      { value: '16', label: '16px' }, { value: '20', label: '20px' },
      { value: '24', label: '24px' }, { value: '32', label: '32px' }
    ]));

    var sep = document.createElement('div');
    sep.className = 'props-sep';
    sep.textContent = '폼 스타일';
    propsBody.appendChild(sep);

    /* 크기 */
    var sizeField = document.createElement('div');
    sizeField.className = 'prop-field';
    var sizeLabel = document.createElement('label');
    sizeLabel.className = 'prop-label';
    sizeLabel.textContent = '크기';
    sizeField.appendChild(sizeLabel);
    var sizeSel = document.createElement('select');
    FE.styleOptions.sizes.forEach(function (opt) {
      var o = document.createElement('option');
      o.value = opt.value;
      o.textContent = opt.label;
      if (state.style.size === opt.value) o.selected = true;
      sizeSel.appendChild(o);
    });
    sizeSel.addEventListener('change', function () {
      pushHistory();
      state.style.size = sizeSel.value;
      render();
    });
    sizeField.appendChild(sizeSel);
    propsBody.appendChild(sizeField);

    /* 라벨 위치 */
    var lpField = document.createElement('div');
    lpField.className = 'prop-field';
    var lpLabel = document.createElement('label');
    lpLabel.className = 'prop-label';
    lpLabel.textContent = '라벨 위치';
    lpField.appendChild(lpLabel);
    var lpSel = document.createElement('select');
    FE.styleOptions.labelPositions.forEach(function (opt) {
      var o = document.createElement('option');
      o.value = opt.value;
      o.textContent = opt.label;
      if ((state.style.labelPos || 'top') === opt.value) o.selected = true;
      lpSel.appendChild(o);
    });
    lpSel.addEventListener('change', function () {
      pushHistory();
      state.style.labelPos = lpSel.value;
      render();
      renderProps(); /* 라벨 너비 필드 표시/숨김 갱신 */
    });
    lpField.appendChild(lpSel);
    propsBody.appendChild(lpField);

    /* 라벨 너비 (나란히 배치일 때만) */
    if (state.style.labelPos === 'side') {
      var lwField = document.createElement('div');
      lwField.className = 'prop-field';
      var lwLabel = document.createElement('label');
      lwLabel.className = 'prop-label';
      lwLabel.textContent = '라벨 너비';
      lwField.appendChild(lwLabel);
      var lwSel = document.createElement('select');
      FE.styleOptions.labelWidths.forEach(function (opt) {
        var o = document.createElement('option');
        o.value = opt.value;
        o.textContent = opt.label;
        if ((state.style.labelWidth || '90') === opt.value) o.selected = true;
        lwSel.appendChild(o);
      });
      lwSel.addEventListener('change', function () {
        pushHistory();
        state.style.labelWidth = lwSel.value;
        render();
      });
      lwField.appendChild(lwSel);
      propsBody.appendChild(lwField);
    }

    /* 테마 (미니 프리뷰 버튼) */
    var themeField = document.createElement('div');
    themeField.className = 'prop-field';
    var themeLabel = document.createElement('label');
    themeLabel.className = 'prop-label';
    themeLabel.textContent = '형식 테마';
    themeField.appendChild(themeLabel);
    var grid = document.createElement('div');
    grid.className = 'theme-grid';
    FE.styleOptions.themes.forEach(function (opt) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'theme-option theme-' + opt.value +
        (state.style.theme === opt.value ? ' active' : '');
      btn.innerHTML = '<span class="theme-mini"></span>' +
        '<span class="theme-name">' + esc(opt.label) + '</span>';
      btn.addEventListener('click', function () {
        if (state.style.theme === opt.value) return;
        pushHistory();
        state.style.theme = opt.value;
        render();
        renderProps();
      });
      grid.appendChild(btn);
    });
    themeField.appendChild(grid);
    propsBody.appendChild(themeField);
  }

  /* 옵션/항목 목록 공용: 한 칸 위/아래 이동 버튼 */
  function makeMoveBtn(arr, i, dir, rebuild) {
    var btn = document.createElement('button');
    btn.className = 'option-move';
    btn.textContent = dir < 0 ? '↑' : '↓';
    btn.title = dir < 0 ? '위로 이동' : '아래로 이동';
    btn.disabled = dir < 0 ? i === 0 : i === arr.length - 1;
    btn.addEventListener('click', function () {
      pushHistory();
      var moved = arr.splice(i, 1)[0];
      arr.splice(i + dir, 0, moved);
      rebuild();
      render();
    });
    return btn;
  }

  function buildPropField(el, field) {
    var wrap = document.createElement('div');
    wrap.className = 'prop-field';

    if (field.kind === 'checkbox') {
      var cbLabel = document.createElement('label');
      cbLabel.className = 'prop-check';
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !!el.props[field.key];
      cb.addEventListener('change', function () {
        pushHistory();
        el.props[field.key] = cb.checked;
        render();
      });
      cbLabel.appendChild(cb);
      cbLabel.appendChild(document.createTextNode(' ' + field.label));
      wrap.appendChild(cbLabel);
      return wrap;
    }

    var labelEl = document.createElement('label');
    labelEl.className = 'prop-label';
    labelEl.textContent = field.label;
    wrap.appendChild(labelEl);

    if (field.kind === 'text' || field.kind === 'textarea') {
      var input = document.createElement(field.kind === 'text' ? 'input' : 'textarea');
      if (field.kind === 'text') input.type = 'text';
      else input.rows = 3;
      input.value = el.props[field.key] == null ? '' : el.props[field.key];
      input.addEventListener('focus', beginTextEdit);
      input.addEventListener('input', function () {
        commitTextEdit();
        el.props[field.key] = input.value;
        rerenderElement(el.id);
      });
      wrap.appendChild(input);
      return wrap;
    }

    if (field.kind === 'select') {
      var sel = document.createElement('select');
      field.options.forEach(function (opt) {
        var o = document.createElement('option');
        o.value = opt.value;
        o.textContent = opt.label;
        if (String(el.props[field.key]) === String(opt.value)) o.selected = true;
        sel.appendChild(o);
      });
      sel.addEventListener('change', function () {
        pushHistory();
        el.props[field.key] = sel.value;
        render();
      });
      wrap.appendChild(sel);
      return wrap;
    }

    if (field.kind === 'items') {
      var itemsList = document.createElement('div');
      itemsList.className = 'items-list';

      function rebuildItems() {
        itemsList.innerHTML = '';
        el.props[field.key].forEach(function (item, i) {
          var card = document.createElement('div');
          card.className = 'item-card';

          var head = document.createElement('div');
          head.className = 'item-head';
          var titleInput = document.createElement('input');
          titleInput.type = 'text';
          titleInput.value = item.title;
          titleInput.placeholder = '제목';
          titleInput.addEventListener('focus', beginTextEdit);
          titleInput.addEventListener('input', function () {
            commitTextEdit();
            item.title = titleInput.value;
            rerenderElement(el.id);
          });
          var delBtn = document.createElement('button');
          delBtn.className = 'item-del';
          delBtn.textContent = '✕';
          delBtn.title = '항목 삭제';
          delBtn.disabled = el.props[field.key].length <= 1;
          delBtn.addEventListener('click', function () {
            pushHistory();
            el.props[field.key].splice(i, 1);
            rebuildItems();
            render();
          });
          head.appendChild(titleInput);
          head.appendChild(makeMoveBtn(el.props[field.key], i, -1, rebuildItems));
          head.appendChild(makeMoveBtn(el.props[field.key], i, 1, rebuildItems));
          head.appendChild(delBtn);
          card.appendChild(head);

          var contentInput = document.createElement('textarea');
          contentInput.rows = 2;
          contentInput.value = item.content;
          contentInput.placeholder = '내용';
          contentInput.addEventListener('focus', beginTextEdit);
          contentInput.addEventListener('input', function () {
            commitTextEdit();
            item.content = contentInput.value;
            rerenderElement(el.id);
          });
          card.appendChild(contentInput);
          itemsList.appendChild(card);
        });

        var addBtn = document.createElement('button');
        addBtn.className = 'item-add';
        addBtn.textContent = '＋ 항목 추가';
        addBtn.addEventListener('click', function () {
          pushHistory();
          el.props[field.key].push({
            title: '새 항목 ' + (el.props[field.key].length + 1),
            content: ''
          });
          rebuildItems();
          render();
        });
        itemsList.appendChild(addBtn);
      }

      rebuildItems();
      wrap.appendChild(itemsList);
      return wrap;
    }

    if (field.kind === 'options') {
      var list = document.createElement('div');
      list.className = 'options-list';

      function rebuildOptions() {
        list.innerHTML = '';
        el.props[field.key].forEach(function (opt, i) {
          var rowEl = document.createElement('div');
          rowEl.className = 'option-row';
          var input = document.createElement('input');
          input.type = 'text';
          input.value = opt;
          input.addEventListener('focus', beginTextEdit);
          input.addEventListener('input', function () {
            commitTextEdit();
            el.props[field.key][i] = input.value;
            rerenderElement(el.id);
          });
          var delBtn = document.createElement('button');
          delBtn.className = 'option-del';
          delBtn.textContent = '✕';
          delBtn.title = '옵션 삭제';
          delBtn.disabled = el.props[field.key].length <= 1;
          delBtn.addEventListener('click', function () {
            pushHistory();
            el.props[field.key].splice(i, 1);
            rebuildOptions();
            render();
          });
          rowEl.appendChild(input);
          rowEl.appendChild(makeMoveBtn(el.props[field.key], i, -1, rebuildOptions));
          rowEl.appendChild(makeMoveBtn(el.props[field.key], i, 1, rebuildOptions));
          rowEl.appendChild(delBtn);
          list.appendChild(rowEl);
        });

        var addBtn = document.createElement('button');
        addBtn.className = 'option-add';
        addBtn.textContent = '＋ 옵션 추가';
        addBtn.addEventListener('click', function () {
          pushHistory();
          el.props[field.key].push('옵션 ' + (el.props[field.key].length + 1));
          rebuildOptions();
          render();
        });
        list.appendChild(addBtn);
      }

      rebuildOptions();
      wrap.appendChild(list);
      return wrap;
    }

    /* 데이터 그리드 컬럼 정의 편집기 (라벨 + 타입 + select 옵션) */
    if (field.kind === 'columns') {
      var colsList = document.createElement('div');
      colsList.className = 'items-list';
      var COL_TYPES = [
        { value: 'text',     label: '텍스트' },
        { value: 'number',   label: '숫자' },
        { value: 'date',     label: '날짜' },
        { value: 'select',   label: '셀렉트' },
        { value: 'checkbox', label: '체크박스 (행 선택)' }
      ];

      function rebuildCols() {
        colsList.innerHTML = '';
        el.props[field.key].forEach(function (col, i) {
          var card = document.createElement('div');
          card.className = 'item-card';

          var head = document.createElement('div');
          head.className = 'item-head';
          var labelInput = document.createElement('input');
          labelInput.type = 'text';
          labelInput.value = col.label || '';
          labelInput.placeholder = '컬럼 제목';
          labelInput.addEventListener('focus', beginTextEdit);
          labelInput.addEventListener('input', function () {
            commitTextEdit();
            col.label = labelInput.value;
            rerenderElement(el.id);
          });
          var delBtn = document.createElement('button');
          delBtn.className = 'item-del';
          delBtn.textContent = '✕';
          delBtn.title = '컬럼 삭제';
          delBtn.disabled = el.props[field.key].length <= 1;
          delBtn.addEventListener('click', function () {
            pushHistory();
            el.props[field.key].splice(i, 1);
            rebuildCols();
            render();
          });
          head.appendChild(labelInput);
          head.appendChild(makeMoveBtn(el.props[field.key], i, -1, rebuildCols));
          head.appendChild(makeMoveBtn(el.props[field.key], i, 1, rebuildCols));
          head.appendChild(delBtn);
          card.appendChild(head);

          var typeSel = document.createElement('select');
          COL_TYPES.forEach(function (opt) {
            var o = document.createElement('option');
            o.value = opt.value;
            o.textContent = opt.label;
            if ((col.type || 'text') === opt.value) o.selected = true;
            typeSel.appendChild(o);
          });
          typeSel.addEventListener('change', function () {
            pushHistory();
            col.type = typeSel.value;
            if (col.type === 'select' && !Array.isArray(col.options)) {
              col.options = ['옵션 1', '옵션 2'];
            }
            rebuildCols(); /* select 옵션 편집기 표시/숨김 */
            render();
          });
          card.appendChild(typeSel);

          /* select 타입 컬럼: 옵션 목록 편집기 */
          if (col.type === 'select') {
            if (!Array.isArray(col.options)) col.options = ['옵션 1', '옵션 2'];
            var optWrap = document.createElement('div');
            optWrap.className = 'options-list';

            (function (column) {
              function rebuildColOpts() {
                optWrap.innerHTML = '';
                column.options.forEach(function (opt, oi) {
                  var orow = document.createElement('div');
                  orow.className = 'option-row';
                  var oin = document.createElement('input');
                  oin.type = 'text';
                  oin.value = opt;
                  oin.addEventListener('focus', beginTextEdit);
                  oin.addEventListener('input', function () {
                    commitTextEdit();
                    column.options[oi] = oin.value;
                    rerenderElement(el.id);
                  });
                  var odel = document.createElement('button');
                  odel.className = 'option-del';
                  odel.textContent = '✕';
                  odel.title = '옵션 삭제';
                  odel.disabled = column.options.length <= 1;
                  odel.addEventListener('click', function () {
                    pushHistory();
                    column.options.splice(oi, 1);
                    rebuildColOpts();
                    render();
                  });
                  orow.appendChild(oin);
                  orow.appendChild(makeMoveBtn(column.options, oi, -1, rebuildColOpts));
                  orow.appendChild(makeMoveBtn(column.options, oi, 1, rebuildColOpts));
                  orow.appendChild(odel);
                  optWrap.appendChild(orow);
                });
                var oadd = document.createElement('button');
                oadd.className = 'option-add';
                oadd.textContent = '＋ 옵션 추가';
                oadd.addEventListener('click', function () {
                  pushHistory();
                  column.options.push('옵션 ' + (column.options.length + 1));
                  rebuildColOpts();
                  render();
                });
                optWrap.appendChild(oadd);
              }
              rebuildColOpts();
            })(col);

            card.appendChild(optWrap);
          }

          colsList.appendChild(card);
        });

        var addBtn = document.createElement('button');
        addBtn.className = 'item-add';
        addBtn.textContent = '＋ 컬럼 추가';
        addBtn.addEventListener('click', function () {
          pushHistory();
          el.props[field.key].push({
            key: 'col' + uid(),
            label: '컬럼 ' + (el.props[field.key].length + 1),
            type: 'text'
          });
          rebuildCols();
          render();
        });
        colsList.appendChild(addBtn);
      }

      rebuildCols();
      wrap.appendChild(colsList);
      return wrap;
    }

    return wrap;
  }

  /* ── 행 추가/레이아웃 변경 (레이아웃 선택 모달 공용) ── */
  var rowModalTargetId = null; /* null=새 행 추가, 숫자=해당 행 레이아웃 변경 */

  /* 기존 요소를 열 순서대로 새 열에 재배치 (초과 열 요소는 마지막 열로 병합) */
  function changeRowLayout(rowId, widths) {
    var loc = findRowContainer(rowId);
    if (!loc || loc.row.kind === 'group') return;
    pushHistory();
    var row = loc.row;
    var newCols = widths.map(function (w) {
      return { id: uid(), width: w, elements: [] };
    });
    row.cols.forEach(function (col, i) {
      var target = newCols[Math.min(i, newCols.length - 1)];
      target.elements = target.elements.concat(col.elements);
    });
    row.cols = newCols;
    render();
  }

  /* '1:2:1' 형태의 비율 문자열 → 약분된 분수 너비 배열 (잘못된 입력이면 null)
   * 규칙: 콜론 구분 1~12 정수, 1~6열 */
  function parseCustomLayout(str) {
    var parts = String(str).split(':').map(function (s) { return s.trim(); });
    if (!parts.length || parts.length > 6) return null;
    var nums = [];
    for (var i = 0; i < parts.length; i++) {
      if (!/^\d+$/.test(parts[i])) return null;
      var n = parseInt(parts[i], 10);
      if (n < 1 || n > 12) return null;
      nums.push(n);
    }
    var total = nums.reduce(function (a, b) { return a + b; }, 0);
    function gcd(a, b) { return b ? gcd(b, a % b) : a; }
    return nums.map(function (n) {
      if (n === total) return '1';
      var g = gcd(n, total);
      return (n / g) + '/' + (total / g);
    });
  }

  function initRowModal() {
    var grid = document.getElementById('layout-grid');

    /* 새 행 추가 / 기존 행 레이아웃 변경 공용 적용 경로 */
    function applyLayoutChoice(widths) {
      if (rowModalTargetId != null) {
        changeRowLayout(rowModalTargetId, widths);
        rowModalTargetId = null;
      } else {
        pushHistory();
        activeRows().push(makeRow(widths));
        render();
      }
      closeModal('row-modal');
    }

    FE.rowLayouts.forEach(function (layout) {
      var btn = document.createElement('button');
      btn.className = 'layout-option';
      var mini = layout.cols.map(function (w) {
        return '<span style="flex-basis:' + FE.fractionToPercent(w) + '"></span>';
      }).join('');
      btn.innerHTML = '<span class="layout-mini">' + mini + '</span>' +
                      '<span class="layout-name">' + esc(layout.label) + '</span>';
      btn.addEventListener('click', function () { applyLayoutChoice(layout.cols); });
      grid.appendChild(btn);
    });

    /* 커스텀 비율: 실시간 프리뷰 + 적용 (Enter 지원) */
    var customInput = document.getElementById('custom-layout-input');
    var customApply = document.getElementById('custom-layout-apply');
    var customPreview = document.getElementById('custom-layout-preview');
    var customWidths = null;

    customInput.addEventListener('input', function () {
      customWidths = customInput.value.trim() ? parseCustomLayout(customInput.value) : null;
      customApply.disabled = !customWidths;
      customPreview.hidden = !customWidths;
      if (customWidths) {
        customPreview.innerHTML = customWidths.map(function (w) {
          return '<span style="flex-basis:' + FE.fractionToPercent(w) + '"></span>';
        }).join('');
      }
    });

    customInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && customWidths) {
        e.preventDefault();
        applyLayoutChoice(customWidths);
      }
    });

    customApply.addEventListener('click', function () {
      if (customWidths) applyLayoutChoice(customWidths);
    });

    document.getElementById('btn-add-row').addEventListener('click', function () {
      rowModalTargetId = null;
      openModal('row-modal');
    });
  }

  /* ── 모달 공통 ────────────────────────────────── */
  var modalOpener = {}; /* 모달 id → 열기 직전 포커스 요소 (닫힐 때 복귀) */

  /* 모달 내부의 포커스 가능 요소 목록 (비활성/숨김 제외) */
  function getFocusable(container) {
    var nodes = container.querySelectorAll(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    return Array.prototype.filter.call(nodes, function (n) {
      return !n.disabled && n.offsetParent !== null;
    });
  }

  function openModal(id) {
    var backdrop = document.getElementById(id);
    modalOpener[id] = document.activeElement;
    backdrop.hidden = false;
    /* 첫 포커스는 닫기 버튼보다 본문 첫 컨트롤 우선 */
    var focusables = getFocusable(backdrop);
    var target = null;
    for (var i = 0; i < focusables.length; i++) {
      if (!focusables[i].classList.contains('modal-close')) { target = focusables[i]; break; }
    }
    if (!target) target = focusables[0];
    if (target) target.focus();
  }

  function closeModal(id) {
    var backdrop = document.getElementById(id);
    if (backdrop.hidden) return;
    backdrop.hidden = true;
    /* 열었던 요소로 포커스 복귀 (재렌더로 사라졌으면 생략) */
    var opener = modalOpener[id];
    modalOpener[id] = null;
    if (opener && document.contains(opener) && typeof opener.focus === 'function') {
      opener.focus();
    }
  }

  function initModals() {
    document.querySelectorAll('.modal-backdrop').forEach(function (backdrop) {
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) closeModal(backdrop.id);
      });

      /* 포커스 트랩: Tab 순환이 모달 밖으로 나가지 않게 가둔다 */
      backdrop.addEventListener('keydown', function (e) {
        if (e.key !== 'Tab') return;
        var focusables = getFocusable(backdrop);
        if (!focusables.length) return;
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !backdrop.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !backdrop.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      });
    });
    document.querySelectorAll('.modal-close').forEach(function (btn) {
      btn.addEventListener('click', function () {
        closeModal(btn.dataset.close);
      });
    });
  }

  /* ── 코드 내보내기 ─────────────────────────────── */
  var generatedCode = { html: '', css: '', js: '' };
  var activeTab = 'html';

  function initCodeModal() {
    var codeView = document.getElementById('code-view');
    var tabs = document.querySelectorAll('.code-tab');

    function showTab(tab) {
      activeTab = tab;
      tabs.forEach(function (t) { t.classList.toggle('active', t.dataset.tab === tab); });
      codeView.textContent = generatedCode[tab];
    }

    document.getElementById('btn-code').addEventListener('click', function () {
      generatedCode.html = FE.codegen.genHTML(state);
      generatedCode.css = FE.codegen.genCSS(state);
      generatedCode.js = FE.codegen.genJS(state);
      showTab(activeTab);
      openModal('code-modal');
    });

    tabs.forEach(function (t) {
      t.addEventListener('click', function () { showTab(t.dataset.tab); });
    });

    /* 복사 */
    var copyBtn = document.getElementById('btn-copy');
    copyBtn.addEventListener('click', function () {
      var text = generatedCode[activeTab];
      function done() {
        copyBtn.textContent = '복사됨 ✓';
        setTimeout(function () { copyBtn.textContent = '복사'; }, 1500);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
      } else {
        fallbackCopy(text, done);
      }
    });

    function fallbackCopy(text, done) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); } catch (err) { /* 무시 */ }
      document.body.removeChild(ta);
    }

    /* 다운로드 */
    document.getElementById('btn-download').addEventListener('click', function () {
      var blob = new Blob([FE.codegen.genStandalone(state)], { type: 'text/html;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'form.html';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });
  }

  /* ── JSON 저장 / 불러오기 ──────────────────────── */
  /* 외부에서 들어온 폼 정의(JSON 파일 · AI 생성 결과)를 검증하며 새 상태로 정규화.
   * 형식이 어긋나면 null 반환.
   * id 는 전부 새로 발급해 uid 카운터 충돌·파일 내 중복 id 를 원천 차단하고,
   * 요소 props 는 makeElement 와 동일한 기본값 위에 병합해
   * 이후 버전에서 스키마가 늘어나도 방어한다 (restoreFromStorage 와 같은 원칙).
   * 최상위 rows 만 있는 구버전 파일은 1스텝 구조로 승격한다. */
  function isPlainObject(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
  }

  function normalizeDefinition(data) {
    if (!isPlainObject(data)) return null;

    function normElement(el) {
      if (!el || typeof el.type !== 'string' || !registry[el.type]) return null;
      var fresh = makeElement(el.type);
      if (isPlainObject(el.props)) fresh.props = Object.assign(fresh.props, clone(el.props));
      return fresh;
    }

    function normRow(row) {
      if (!row || !Array.isArray(row.cols) || !row.cols.length) return null;
      var cols = [];
      for (var ci = 0; ci < row.cols.length; ci++) {
        var col = row.cols[ci];
        if (!col || !Array.isArray(col.elements)) return null;
        var elements = [];
        for (var ei = 0; ei < col.elements.length; ei++) {
          var el = normElement(col.elements[ei]);
          if (!el) return null;
          elements.push(el);
        }
        /* 열 너비는 '1' 또는 'a/b' 분수만 허용 — 그 외는 1열 폭으로 보정 */
        var width = /^\d+(\/\d+)?$/.test(String(col.width)) ? String(col.width) : '1';
        cols.push({ id: uid(), width: width, elements: elements });
      }
      return { id: uid(), cols: cols };
    }

    /* 섹션 그룹: 내부는 일반 행만 (v1 은 그룹 중첩 없음 — makeGroup 과 동일) */
    function normGroup(g) {
      var src = Array.isArray(g.rows) ? g.rows : [];
      var rows = [];
      for (var i = 0; i < src.length; i++) {
        var r = normRow(src[i]);
        if (!r) return null;
        rows.push(r);
      }
      if (!rows.length) rows.push(makeRow(['1']));
      return {
        id: uid(),
        kind: 'group',
        label: typeof g.label === 'string' ? g.label : '기본정보',
        labelWidth: /^\d+$/.test(String(g.labelWidth)) ? String(g.labelWidth) : '140',
        labelAlign: g.labelAlign === 'top' ? 'top' : 'center',
        variant: g.variant === 'card' ? 'card' : 'table',
        rows: rows
      };
    }

    function normRows(list) {
      var out = [];
      for (var i = 0; i < list.length; i++) {
        var node = list[i];
        if (!isPlainObject(node)) return null;
        var normalized = node.kind === 'group' ? normGroup(node) : normRow(node);
        if (!normalized) return null;
        out.push(normalized);
      }
      return out;
    }

    var rawSteps = Array.isArray(data.steps) ? data.steps
                 : Array.isArray(data.rows) ? [{ title: '1단계', rows: data.rows }]
                 : null;
    if (!rawSteps || !rawSteps.length) return null;

    var steps = [];
    for (var si = 0; si < rawSteps.length; si++) {
      var st = rawSteps[si];
      if (!isPlainObject(st) || !Array.isArray(st.rows)) return null;
      var rows = normRows(st.rows);
      if (!rows) return null;
      var title = (typeof st.title === 'string' && st.title.trim()) ? st.title : (si + 1) + '단계';
      steps.push({ id: uid(), title: title, rows: rows });
    }

    return {
      steps: steps,
      activeStep: 0,
      selectedId: null,
      selectedGroupId: null,
      style: Object.assign(defaultStyle(), isPlainObject(data.style) ? data.style : {}),
      formSettings: Object.assign(defaultFormSettings(), isPlainObject(data.formSettings) ? data.formSettings : {})
    };
  }

  function initJsonIO() {
    /* 저장: 현재 폼 정의(selectedId 제외)를 .json 파일로 다운로드 */
    document.getElementById('btn-json-export').addEventListener('click', function () {
      var data = {
        steps: state.steps,
        style: state.style,
        formSettings: state.formSettings
      };
      var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'form.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast('폼 정의를 JSON 파일로 저장했습니다');
    });

    /* 불러오기: 파일 선택 → 파싱 → 검증/기본값 병합 → 상태 교체 (실행취소 가능) */
    var fileInput = document.getElementById('json-file-input');

    document.getElementById('btn-json-import').addEventListener('click', function () {
      fileInput.value = ''; /* 같은 파일을 다시 골라도 change 가 발생하도록 초기화 */
      fileInput.click();
    });

    fileInput.addEventListener('change', function () {
      var file = fileInput.files && fileInput.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var parsed = null;
        try {
          parsed = JSON.parse(reader.result);
        } catch (err) {
          toast('불러오기 실패 — 올바른 JSON 파일이 아닙니다');
          return;
        }
        var next = normalizeDefinition(parsed);
        if (!next) {
          toast('불러오기 실패 — 폼 정의 형식이 아닙니다');
          return;
        }
        pushHistory();
        state = next;
        render();
        renderProps();
        toast('JSON 폼 정의를 불러왔습니다 — 실행취소: Ctrl+Z');
      };
      reader.onerror = function () {
        toast('불러오기 실패 — 파일을 읽을 수 없습니다');
      };
      reader.readAsText(file);
    });
  }

  /* ── 미리보기 ─────────────────────────────────── */
  var previewing = false;

  /* 뷰포트 프리셋 — width 가 빈값이면 폭 제한 없음(100%) */
  var VIEWPORT_KEY = 'formeditor-preview-viewport-v1';
  var previewViewports = [
    { value: 'mobile',  label: '모바일',  hint: '375px' },
    { value: 'tablet',  label: '태블릿',  hint: '768px' },
    { value: 'desktop', label: '데스크톱', hint: '100%' }
  ];
  var previewViewport = 'desktop';

  /* 선택된 뷰포트를 pane 의 data-viewport 로 반영 — 실제 폭은 CSS 가 담당.
   * iframe 이 열 때마다 재생성돼도 CSS 선택자가 새 iframe 에 그대로 적용된다. */
  function applyPreviewViewport() {
    var pane = document.getElementById('preview-pane');
    pane.setAttribute('data-viewport', previewViewport);
    document.querySelectorAll('#preview-toolbar .preview-vp').forEach(function (b) {
      var active = b.dataset.vp === previewViewport;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function initPreview() {
    var btn = document.getElementById('btn-preview');
    var pane = document.getElementById('preview-pane');
    var stage = document.getElementById('preview-stage');
    var toolbarEl = document.getElementById('preview-toolbar');

    /* 마지막 선택 뷰포트 복원 (미리보기를 닫았다 열거나 새로고침해도 유지) */
    try {
      var savedVp = localStorage.getItem(VIEWPORT_KEY);
      previewViewports.forEach(function (vp) {
        if (vp.value === savedVp) previewViewport = savedVp;
      });
    } catch (e) { /* 저장 불가 환경은 기본값 유지 */ }

    /* 뷰포트 토글 버튼 생성 */
    previewViewports.forEach(function (vp) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'preview-vp';
      b.dataset.vp = vp.value;
      b.title = vp.label + ' 뷰포트 (' + vp.hint + ')';
      b.innerHTML = esc(vp.label) + ' <span class="preview-vp-hint">' + esc(vp.hint) + '</span>';
      b.addEventListener('click', function () {
        if (previewViewport === vp.value) return;
        previewViewport = vp.value;
        try { localStorage.setItem(VIEWPORT_KEY, previewViewport); } catch (e) { /* 무시 */ }
        applyPreviewViewport();
      });
      toolbarEl.appendChild(b);
    });
    applyPreviewViewport();

    btn.addEventListener('click', function () {
      previewing = !previewing;
      appEl.classList.toggle('previewing', previewing);
      pane.hidden = !previewing;
      btn.classList.toggle('active', previewing);
      if (previewing) {
        // 기존 샌드박스 iframe에 srcdoc을 재할당해 재탐색시키면 일부 렌더러가
        // 새 문서를 페인트하지 못하고 흰 화면으로 남는다 — 열 때마다 새로 만든다.
        var old = document.getElementById('preview-frame');
        var frame = document.createElement('iframe');
        frame.id = 'preview-frame';
        frame.title = '폼 미리보기';
        frame.setAttribute('sandbox', 'allow-scripts allow-forms allow-modals');
        frame.srcdoc = FE.codegen.genStandalone(state);
        stage.replaceChild(frame, old);
      }
    });
  }

  /* ── 툴바 · 키보드 ─────────────────────────────── */
  function initToolbar() {
    document.getElementById('btn-undo').addEventListener('click', undo);
    document.getElementById('btn-redo').addEventListener('click', redo);
    document.getElementById('btn-reset').addEventListener('click', function () {
      if (!confirm('폼 전체를 초기화할까요? (실행취소로 되돌릴 수 있습니다)')) return;
      pushHistory();
      var firstStep = makeStep('1단계');
      firstStep.rows = [makeRow(['1'])];
      state = {
        steps: [firstStep],
        activeStep: 0,
        selectedId: null,
        selectedGroupId: null,
        style: defaultStyle(),
        formSettings: defaultFormSettings()
      };
      render();
      renderProps();
    });

    var addGroupBtn = document.getElementById('btn-add-group');
    if (addGroupBtn) addGroupBtn.addEventListener('click', addGroup);
  }

  function initKeyboard() {
    document.addEventListener('keydown', function (e) {
      var tag = (e.target.tagName || '').toLowerCase();
      var typing = tag === 'input' || tag === 'textarea' || tag === 'select';

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        if (!typing) { e.preventDefault(); undo(); }
      } else if ((e.ctrlKey || e.metaKey) &&
                 (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        if (!typing) { e.preventDefault(); redo(); }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !typing) {
        if (state.selectedId != null) {
          e.preventDefault();
          deleteElement(state.selectedId);
        } else if (state.selectedGroupId != null) {
          e.preventDefault();
          deleteGroup(state.selectedGroupId);
        }
      } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !typing) {
        if (state.selectedId != null) {
          e.preventDefault();
          moveElement(state.selectedId, e.key === 'ArrowUp' ? -1 : 1);
        }
      } else if (e.key === 'Escape') {
        var openModals = document.querySelectorAll('.modal-backdrop:not([hidden])');
        if (openModals.length) {
          /* closeModal 경유 — 모달을 연 요소로 포커스 복귀 */
          openModals.forEach(function (m) { closeModal(m.id); });
        } else if (typing || e.isComposing) {
          /* 입력/IME 조합 중 Esc 는 편집 종료만 — 선택 해제로 패널을 갈아치우지 않음 */
          e.target.blur();
        } else {
          deselect(); /* 모달이 없으면 선택 해제 → 폼 설정 패널 */
        }
      }
    });
  }

  /* ── 외부 모듈용 API ───────────────────────────────
   * 에디터 내부는 IIFE 로 닫혀 있으므로, 다른 스크립트(js/ai.js)가
   * 필요로 하는 진입점만 좁게 노출한다. */
  FE.api = {
    /* 폼 정의를 캔버스에 통째로 적용 — 실행취소(Ctrl+Z) 가능. 형식이 어긋나면 false */
    applyDefinition: function (data) {
      var next = normalizeDefinition(data);
      if (!next) return false;
      pushHistory();
      state = next;
      render();
      renderProps();
      return true;
    },
    /* 현재 폼 정의 스냅샷 — id·선택 상태를 뺀 순수 정의 (AI 수정 요청의 입력으로 사용) */
    getDefinition: function () {
      return clone({ steps: state.steps, style: state.style, formSettings: state.formSettings });
    },
    toast: toast,
    openModal: openModal,
    closeModal: closeModal
  };

  /* ── 초기화 ───────────────────────────────────── */
  function init() {
    /* 저장된 작업이 있으면 복원 (없으면 샘플 폼 유지) */
    var restored = restoreFromStorage();

    /* 생성 폼 CSS 주입은 render() 안의 applyGeneratedCSS() 가 담당 */
    initStepBar();
    initPalette();
    initCanvasDnD();
    initCanvasClicks();
    initRowModal();
    initModals();
    initCodeModal();
    initJsonIO();
    initPreview();
    initToolbar();
    initKeyboard();
    render();
    renderProps();
    updateHistoryButtons();
    if (restored) toast('이전 작업을 복원했습니다 — 새로 시작하려면 초기화를 누르세요');
  }

  init();
})();
