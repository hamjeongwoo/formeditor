/* ============================================================
 * codegen.js — 소스코드 생성기
 * 에디터 상태(state)를 받아 HTML / CSS / JS 문자열과
 * 단일 파일(standalone) HTML 문서를 생성한다.
 * CSS 는 state.style(크기·테마 템플릿)에 따라 달라지고,
 * JS 는 폼에 포함된 컴포넌트(탭 등)에 따라 조건부로 생성된다.
 * ============================================================ */
(function () {
  'use strict';

  window.FormEditor = window.FormEditor || {};
  var FE = window.FormEditor;

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* 이스케이프 + 줄바꿈 → <br> (아코디언/탭 내용용) */
  function nl2br(s) {
    return escapeHtml(s).replace(/\n/g, '<br>');
  }

  /* ── 내보내기 클래스 프리픽스 ──
   * 생성 코드의 클래스명이 삽입될 사이트의 기존 클래스와 충돌하지 않도록 '_fe-' 를 붙인다.
   * 아래 목록의 "생성 클래스"에만 적용 — 사용자 customClass·콘텐츠·id 는 건드리지 않는다.
   * (에디터 캔버스는 원본 클래스를 쓰므로 프리픽스하지 않는다) */
  var PFX = '_fe-';
  var GEN_CLASSES = [
    'generated-form', 'form-row', 'has-row-label', 'form-row-label', 'form-col',
    'form-section', 'section-card', 'section-label-top', 'form-section-label', 'form-section-body',
    'form-field', 'form-group', 'form-group-inline', 'form-group-body', 'form-actions', 'form-switch-field', 'form-switch',
    'switch-track', 'switch-label', 'form-check', 'form-help', 'req', 'form-range', 'form-rating',
    'rating-stars', 'sr-text', 'form-accordion', 'acc-item', 'acc-body', 'acc-filled', 'acc-line', 'acc-card',
    'form-tabs', 'tab-list', 'tab-btn', 'tab-panel', 'tabs-pill', 'tabs-boxed', 'tabs-segment',
    'form-image', 'form-spacer', 'form-html', 'form-heading', 'form-text', 'form-divider', 'form-error', 'form-btn',
    'form-datagrid', 'dg-th-select', 'dg-cell-select', 'dg-row-select', 'dg-check-all', 'dg-empty',
    'dg-row-template', 'dg-actions', 'dg-add', 'dg-del',
    'form-steps', 'form-step', 'step-indicator', 'step-num', 'step-title', 'step-progress',
    'step-progress-track', 'step-progress-fill', 'step-progress-text', 'step-nav', 'step-prev', 'step-next',
    'active', 'done', 'step-fwd', 'step-back'
  ];
  var GEN_SET = {};
  GEN_CLASSES.forEach(function (c) { GEN_SET[c] = true; });
  /* JS 안에서 className/classList 인자로 '.' 없이 등장하는 클래스 (선택자 .foo 와 별도 처리) */
  var JS_BARE_CLASSES = 'active|done|step-fwd|step-back|form-error';

  /* class="..." 속성값의 생성 클래스만 프리픽스 (사용자 customClass 는 목록에 없어 그대로 유지) */
  function prefixHtml(html) {
    return String(html).replace(/class="([^"]*)"/g, function (m, classes) {
      return 'class="' + classes.split(/\s+/).map(function (c) {
        return (c && GEN_SET[c]) ? PFX + c : c;
      }).join(' ') + '"';
    });
  }
  /* CSS 클래스 선택자(.foo)만 프리픽스 — 소수점 값(.5s)·속성 선택자는 매칭 안 됨 */
  function prefixCss(css) {
    return String(css).replace(/\.(-?[A-Za-z_][\w-]*)/g, function (m, name) {
      return GEN_SET[name] ? '.' + PFX + name : m;
    });
  }
  /* JS: 선택자 문자열의 .foo(알려진 클래스만) + className/classList 리터럴 프리픽스.
   * 하이픈 포함 클래스는 JS 속성명이 될 수 없어 안전하고, 비하이픈(active 등)도 속성 접근이 없다. */
  function prefixJs(js) {
    js = String(js).replace(/\.(-?[A-Za-z_][\w-]*)/g, function (m, name) {
      return GEN_SET[name] ? '.' + PFX + name : m;
    });
    js = js.replace(new RegExp('(["\'])(' + JS_BARE_CLASSES + ')\\1', 'g'), function (m, q, name) {
      return q + PFX + name + q;
    });
    return js;
  }

  /* name 속성이 비어 있으면 요소 id 기반으로 생성 */
  function fieldName(el) {
    return el.props.name && el.props.name.trim() ? el.props.name.trim() : 'field_' + el.id;
  }

  function fieldId(el) {
    return 'f-' + el.id;
  }

  /* ── 공통 속성(정렬·여백·클래스) → 루트 태그 속성 문자열 ──
   * 기본값('')인 속성은 아무것도 출력하지 않는다.
   * extraStyle: 컴포넌트 고유 인라인 스타일(예: spacer 높이)을 앞에 병합 */
  function rootAttrs(el, baseClass, extraStyle) {
    var p = el.props;
    var cls = baseClass;
    if (p.customClass && String(p.customClass).trim()) {
      cls += ' ' + escapeHtml(String(p.customClass).trim());
    }
    var style = extraStyle || '';
    if (p.align) style += 'text-align:' + p.align + ';';
    if (p.marginBottom !== '' && p.marginBottom != null) {
      style += 'margin-bottom:' + parseInt(p.marginBottom, 10) + 'px;';
    }
    return ' class="' + cls + '"' + (style ? ' style="' + style + '"' : '');
  }

  /* helpText 가 있으면 컨트롤에 연결할 aria-describedby 속성 */
  function describedBy(el) {
    return el.props.helpText ? ' aria-describedby="' + fieldId(el) + '-help"' : '';
  }

  /* 입력 계열 공통: 기본값(value)·비활성화(disabled) 속성 */
  function valueAttr(el) {
    var v = el.props.defaultValue;
    return (v != null && v !== '') ? ' value="' + escapeHtml(v) + '"' : '';
  }

  function disabledAttr(el) {
    return el.props.disabled ? ' disabled' : '';
  }

  /* ── 검증 규칙 속성 문자열 ──
   * 빈값/해석 불가 값은 아무것도 출력하지 않는다.
   * 텍스트 계열: minlength/maxlength(양의 정수만, 역전 시 스왑) + pattern,
   * 숫자: min/max(역전 시 스왑) + step(양수만).
   * 해당 props 가 없는 타입(date·color 등)은 자연히 빈 문자열이 된다. */
  function validationAttrs(el) {
    var p = el.props;
    var out = '';

    /* 글자수 제한 */
    var minL = parseInt(p.minLength, 10); if (isNaN(minL) || minL <= 0) minL = null;
    var maxL = parseInt(p.maxLength, 10); if (isNaN(maxL) || maxL <= 0) maxL = null;
    if (minL != null && maxL != null && minL > maxL) { var tL = minL; minL = maxL; maxL = tL; }
    if (minL != null) out += ' minlength="' + minL + '"';
    if (maxL != null) out += ' maxlength="' + maxL + '"';

    /* 패턴 + 커스텀 오류 메시지 (속성값도 반드시 이스케이프) */
    var pat = p.pattern != null ? String(p.pattern).trim() : '';
    if (pat) {
      out += ' pattern="' + escapeHtml(pat) + '"';
      var patMsg = p.patternMessage != null ? String(p.patternMessage).trim() : '';
      if (patMsg) out += ' data-pattern-message="' + escapeHtml(patMsg) + '"';
    }

    /* 숫자 범위·간격 */
    var mn = parseFloat(p.min); if (isNaN(mn)) mn = null;
    var mx = parseFloat(p.max); if (isNaN(mx)) mx = null;
    if (mn != null && mx != null && mn > mx) { var tN = mn; mn = mx; mx = tN; }
    if (mn != null) out += ' min="' + mn + '"';
    if (mx != null) out += ' max="' + mx + '"';
    var st = parseFloat(p.step);
    if (!isNaN(st) && st > 0) out += ' step="' + st + '"';

    return out;
  }

  /* ── 요소 하나 → HTML ─────────────────────────── */
  function renderElement(el, indent) {
    var p = el.props;
    var pad = indent;
    var lines = [];
    var req = p.required ? ' required' : '';
    var help = p.helpText
      ? pad + '  <p class="form-help" id="' + fieldId(el) + '-help">' + escapeHtml(p.helpText) + '</p>'
      : '';

    switch (el.type) {
      case 'text': case 'email': case 'number': case 'password':
      case 'date': case 'time': case 'tel': case 'url': case 'color': case 'file': {
        var isFile = el.type === 'file';
        lines.push(pad + '<div' + rootAttrs(el, 'form-field') + '>');
        lines.push(pad + '  <label for="' + fieldId(el) + '">' + escapeHtml(p.label) +
                   (p.required ? ' <span class="req">*</span>' : '') + '</label>');
        lines.push(pad + '  <input type="' + el.type + '" id="' + fieldId(el) +
                   '" name="' + escapeHtml(fieldName(el)) + '"' +
                   (p.placeholder ? ' placeholder="' + escapeHtml(p.placeholder) + '"' : '') +
                   (isFile ? '' : valueAttr(el) + disabledAttr(el) + validationAttrs(el)) +
                   req + describedBy(el) + '>');
        if (help) lines.push(help);
        lines.push(pad + '</div>');
        break;
      }

      case 'range': {
        /* min/max/step 검증: NaN→기본값, min>max 스왑, step≤0→1 */
        var mn = parseFloat(p.min); if (isNaN(mn)) mn = 0;
        var mx = parseFloat(p.max); if (isNaN(mx)) mx = 100;
        if (mn > mx) { var tmp = mn; mn = mx; mx = tmp; }
        var st = parseFloat(p.step); if (isNaN(st) || st <= 0) st = 1;
        lines.push(pad + '<div' + rootAttrs(el, 'form-field') + '>');
        lines.push(pad + '  <label for="' + fieldId(el) + '">' + escapeHtml(p.label) + '</label>');
        lines.push(pad + '  <div class="form-range">');
        lines.push(pad + '    <input type="range" id="' + fieldId(el) +
                   '" name="' + escapeHtml(fieldName(el)) +
                   '" min="' + mn + '" max="' + mx +
                   '" step="' + st + '"' + valueAttr(el) + disabledAttr(el) + describedBy(el) + '>');
        /* 초기 표시값: 기본값(범위로 클램프) 또는 브라우저 기본(중간값) */
        var initVal = parseFloat(p.defaultValue);
        if (isNaN(initVal)) initVal = Math.round((mn + mx) / 2);
        initVal = Math.min(mx, Math.max(mn, initVal));
        lines.push(pad + '    <output for="' + fieldId(el) + '">' + initVal + '</output>');
        lines.push(pad + '  </div>');
        if (help) lines.push(help);
        lines.push(pad + '</div>');
        break;
      }

      case 'switch': {
        /* form-switch-field: 라벨 나란히 배치(grid)에서 제외하기 위한 마커 */
        lines.push(pad + '<div' + rootAttrs(el, 'form-field form-switch-field') + '>');
        lines.push(pad + '  <label class="form-switch" for="' + fieldId(el) + '">');
        lines.push(pad + '    <input type="checkbox" id="' + fieldId(el) +
                   '" name="' + escapeHtml(fieldName(el)) + '" value="on"' +
                   (p.defaultOn ? ' checked' : '') + describedBy(el) + '>');
        lines.push(pad + '    <span class="switch-track" aria-hidden="true"></span>');
        lines.push(pad + '    <span class="switch-label">' + escapeHtml(p.label) + '</span>');
        lines.push(pad + '  </label>');
        if (help) lines.push(help);
        lines.push(pad + '</div>');
        break;
      }

      case 'textarea': {
        lines.push(pad + '<div' + rootAttrs(el, 'form-field') + '>');
        lines.push(pad + '  <label for="' + fieldId(el) + '">' + escapeHtml(p.label) +
                   (p.required ? ' <span class="req">*</span>' : '') + '</label>');
        lines.push(pad + '  <textarea id="' + fieldId(el) + '" name="' + escapeHtml(fieldName(el)) +
                   '" rows="' + (parseInt(p.rows, 10) || 4) + '"' +
                   (p.placeholder ? ' placeholder="' + escapeHtml(p.placeholder) + '"' : '') +
                   disabledAttr(el) + validationAttrs(el) + req + describedBy(el) + '>' +
                   (p.defaultValue ? escapeHtml(p.defaultValue) : '') + '</textarea>');
        if (help) lines.push(help);
        lines.push(pad + '</div>');
        break;
      }

      case 'select': {
        var hasDefault = p.defaultValue != null && p.defaultValue !== '' &&
                         (p.options || []).indexOf(p.defaultValue) > -1;
        lines.push(pad + '<div' + rootAttrs(el, 'form-field') + '>');
        lines.push(pad + '  <label for="' + fieldId(el) + '">' + escapeHtml(p.label) +
                   (p.required ? ' <span class="req">*</span>' : '') + '</label>');
        lines.push(pad + '  <select id="' + fieldId(el) + '" name="' + escapeHtml(fieldName(el)) + '"' +
                   disabledAttr(el) + req + describedBy(el) + '>');
        if (p.placeholder) {
          lines.push(pad + '    <option value="" disabled' + (hasDefault ? '' : ' selected') + '>' +
                     escapeHtml(p.placeholder) + '</option>');
        }
        (p.options || []).forEach(function (opt) {
          var sel = (hasDefault && opt === p.defaultValue) ? ' selected' : '';
          lines.push(pad + '    <option value="' + escapeHtml(opt) + '"' + sel + '>' + escapeHtml(opt) + '</option>');
        });
        lines.push(pad + '  </select>');
        if (help) lines.push(help);
        lines.push(pad + '</div>');
        break;
      }

      case 'checkbox-group': case 'radio-group': {
        var inputType = el.type === 'checkbox-group' ? 'checkbox' : 'radio';
        var groupReq = (el.type === 'radio-group' && p.required) ? ' required' : '';
        /* 체크박스 그룹 필수: 생성 JS 의 setCustomValidity 검증 대상 마커 */
        var reqMark = (el.type === 'checkbox-group' && p.required) ? ' data-required' : '';
        var grpCls = 'form-field form-group' + (p.inline ? ' form-group-inline' : '');
        lines.push(pad + '<fieldset' + rootAttrs(el, grpCls) + reqMark + describedBy(el) + '>');
        lines.push(pad + '  <legend>' + escapeHtml(p.label) +
                   (p.required ? ' <span class="req">*</span>' : '') + '</legend>');
        /* 옵션 묶음 래퍼 — 라벨 나란히(side) 배치에서 legend 좌측 열, 본문을 단일 우측 열 그리드 셀로 유지 */
        lines.push(pad + '  <div class="form-group-body">');
        (p.options || []).forEach(function (opt, i) {
          var oid = fieldId(el) + '-' + i;
          lines.push(pad + '    <label class="form-check" for="' + oid + '">');
          lines.push(pad + '      <input type="' + inputType + '" id="' + oid +
                     '" name="' + escapeHtml(fieldName(el)) + '" value="' + escapeHtml(opt) + '"' +
                     (i === 0 ? groupReq : '') + '>');
          lines.push(pad + '      <span>' + escapeHtml(opt) + '</span>');
          lines.push(pad + '    </label>');
        });
        lines.push(pad + '  </div>');
        if (help) lines.push(help);
        lines.push(pad + '</fieldset>');
        break;
      }

      case 'rating': {
        /* max 검증: NaN→5, 2~10 범위로 클램프 */
        var rMax = parseInt(p.max, 10); if (isNaN(rMax)) rMax = 5;
        rMax = Math.min(10, Math.max(2, rMax));
        /* 기본 선택 점수: 1~max 범위 밖이거나 빈값이면 선택 없음 */
        var rDef = parseInt(p.defaultValue, 10);
        if (isNaN(rDef) || rDef < 1 || rDef > rMax) rDef = 0;
        lines.push(pad + '<fieldset' + rootAttrs(el, 'form-field form-group form-rating') + describedBy(el) + '>');
        lines.push(pad + '  <legend>' + escapeHtml(p.label) +
                   (p.required ? ' <span class="req">*</span>' : '') + '</legend>');
        /* 높은 점수부터 역순 배치 — CSS row-reverse 와 형제 선택자(~)로 별 채움 처리 */
        lines.push(pad + '  <div class="rating-stars">');
        for (var rv = rMax; rv >= 1; rv--) {
          var rid = fieldId(el) + '-' + rv;
          lines.push(pad + '    <input type="radio" id="' + rid +
                     '" name="' + escapeHtml(fieldName(el)) + '" value="' + rv + '"' +
                     (rv === rMax ? req : '') + (rDef === rv ? ' checked' : '') + '>');
          lines.push(pad + '    <label for="' + rid + '" title="' + rMax + '점 만점에 ' + rv + '점">' +
                     '<span class="sr-text">' + rMax + '점 만점에 ' + rv + '점</span></label>');
        }
        lines.push(pad + '  </div>');
        if (help) lines.push(help);
        lines.push(pad + '</fieldset>');
        break;
      }

      case 'accordion': {
        var accCls = 'form-accordion' +
          (p.variant && p.variant !== 'box' ? ' acc-' + p.variant : '');
        lines.push(pad + '<div' + rootAttrs(el, accCls) + '>');
        (p.items || []).forEach(function (item, i) {
          var open = (i === 0 && p.firstOpen) ? ' open' : '';
          var nameAttr = p.exclusive ? ' name="acc-' + el.id + '"' : '';
          lines.push(pad + '  <details class="acc-item"' + nameAttr + open + '>');
          lines.push(pad + '    <summary>' + escapeHtml(item.title) + '</summary>');
          lines.push(pad + '    <div class="acc-body">' + nl2br(item.content) + '</div>');
          lines.push(pad + '  </details>');
        });
        lines.push(pad + '</div>');
        break;
      }

      case 'tabs': {
        /* WAI-ARIA 탭 패턴: tab↔panel id 연결 + roving tabindex (키 내비는 생성 JS) */
        var tabId = function (i) { return fieldId(el) + '-tab-' + i; };
        var panelId = function (i) { return fieldId(el) + '-panel-' + i; };
        var tabsCls = 'form-tabs' +
          (p.variant && p.variant !== 'underline' ? ' tabs-' + p.variant : '');
        lines.push(pad + '<div' + rootAttrs(el, tabsCls) + '>');
        lines.push(pad + '  <div class="tab-list" role="tablist">');
        (p.items || []).forEach(function (item, i) {
          lines.push(pad + '    <button type="button" class="tab-btn' + (i === 0 ? ' active' : '') +
                     '" role="tab" id="' + tabId(i) + '" aria-controls="' + panelId(i) +
                     '" aria-selected="' + (i === 0 ? 'true' : 'false') +
                     '" tabindex="' + (i === 0 ? '0' : '-1') + '">' +
                     escapeHtml(item.title) + '</button>');
        });
        lines.push(pad + '  </div>');
        (p.items || []).forEach(function (item, i) {
          lines.push(pad + '  <div class="tab-panel' + (i === 0 ? ' active' : '') +
                     '" role="tabpanel" id="' + panelId(i) + '" aria-labelledby="' + tabId(i) +
                     '" tabindex="0">' + nl2br(item.content) + '</div>');
        });
        lines.push(pad + '</div>');
        break;
      }

      case 'datagrid': {
        /* rowControls: 선택 체크박스 열 + 추가/삭제 버튼을 함께 표시할지 (기본 표시) */
        var controls = p.rowControls !== false;
        var cols = (p.columns || []).filter(function (c) { return c && c.key; });
        /* 컨트롤 끄면 행 선택용 체크박스 열도 제거 (체크박스+버튼을 한 묶음으로) */
        if (!controls) cols = cols.filter(function (c) { return c.type !== 'checkbox'; });
        if (!cols.length) cols = [{ key: 'col1', label: '항목', type: 'text' }];
        var base = fieldName(el);
        var initN = parseInt(p.initialRows, 10); if (isNaN(initN) || initN < 0) initN = 1;
        var minN = parseInt(p.minRows, 10); if (isNaN(minN) || minN < 0) minN = 0;
        var addLabel = p.addLabel != null && p.addLabel !== '' ? p.addLabel : '＋ 추가';
        var delLabel = p.deleteLabel != null && p.deleteLabel !== '' ? p.deleteLabel : '− 삭제';
        var emptyText = p.emptyText != null && p.emptyText !== '' ? p.emptyText : '등록된 행이 없습니다.';

        /* 한 셀 HTML — idxToken 은 초기 행이면 숫자, 템플릿이면 치환 토큰 */
        function dgCell(col, idxToken) {
          if (col.type === 'checkbox') {
            return '<td class="dg-cell-select"><input type="checkbox" class="dg-row-select" aria-label="행 선택"></td>';
          }
          var nm = escapeHtml(base) + '[' + idxToken + '][' + escapeHtml(col.key) + ']';
          if (col.type === 'select') {
            var opts = (col.options || []).map(function (o) {
              return '<option value="' + escapeHtml(o) + '">' + escapeHtml(o) + '</option>';
            }).join('');
            return '<td><select name="' + nm + '">' + opts + '</select></td>';
          }
          var t = (col.type === 'number' || col.type === 'date') ? col.type : 'text';
          return '<td><input type="' + t + '" name="' + nm + '"></td>';
        }
        function dgRow(idxToken) {
          return '<tr>' + cols.map(function (c) { return dgCell(c, idxToken); }).join('') + '</tr>';
        }

        lines.push(pad + '<div' + rootAttrs(el, 'form-datagrid') +
                   ' data-name="' + escapeHtml(base) + '" data-min="' + minN + '">');
        lines.push(pad + '  <table>');
        lines.push(pad + '    <thead><tr>');
        cols.forEach(function (col) {
          if (col.type === 'checkbox') {
            lines.push(pad + '      <th class="dg-th-select"><input type="checkbox" class="dg-check-all" aria-label="전체 선택"></th>');
          } else {
            lines.push(pad + '      <th>' + escapeHtml(col.label || '') + '</th>');
          }
        });
        lines.push(pad + '    </tr></thead>');
        lines.push(pad + '    <tbody>');
        for (var dr = 0; dr < initN; dr++) {
          lines.push(pad + '      ' + dgRow(dr));
        }
        lines.push(pad + '      <tr class="dg-empty"' + (initN > 0 ? ' hidden' : '') +
                   '><td colspan="' + cols.length + '">' + escapeHtml(emptyText) + '</td></tr>');
        lines.push(pad + '    </tbody>');
        lines.push(pad + '  </table>');
        /* 컨트롤 켜진 경우에만 행 템플릿 + 추가/삭제 버튼 (끄면 고정 표) */
        if (controls) {
          lines.push(pad + '  <template class="dg-row-template">' + dgRow('__DG_INDEX__') + '</template>');
          lines.push(pad + '  <div class="dg-actions">');
          lines.push(pad + '    <button type="button" class="dg-add">' + escapeHtml(addLabel) + '</button>');
          lines.push(pad + '    <button type="button" class="dg-del">' + escapeHtml(delLabel) + '</button>');
          lines.push(pad + '  </div>');
        }
        lines.push(pad + '</div>');
        break;
      }

      case 'image': {
        var imgW = parseInt(p.maxWidth, 10);
        var imgStyle = (!isNaN(imgW) && imgW > 0)
          ? ' style="max-width:' + imgW + 'px"'
          : '';
        lines.push(pad + '<figure' + rootAttrs(el, 'form-image') + '>');
        lines.push(pad + '  <img src="' + escapeHtml(p.src) + '" alt="' + escapeHtml(p.alt) + '"' + imgStyle + '>');
        lines.push(pad + '</figure>');
        break;
      }

      case 'spacer': {
        lines.push(pad + '<div' +
                   rootAttrs(el, 'form-spacer', 'height:' + (parseInt(p.height, 10) || 24) + 'px;') +
                   ' aria-hidden="true"></div>');
        break;
      }

      case 'html': {
        /* 의도적으로 이스케이프하지 않음 — 원문 HTML 삽입 컴포넌트 */
        lines.push(pad + '<div' + rootAttrs(el, 'form-html') + '>');
        String(p.code || '').split('\n').forEach(function (line) {
          lines.push(pad + '  ' + line);
        });
        lines.push(pad + '</div>');
        break;
      }

      case 'button': {
        lines.push(pad + '<div' + rootAttrs(el, 'form-field form-actions') + '>');
        lines.push(pad + '  <button type="' + escapeHtml(p.btnType || 'submit') + '" class="form-btn">' +
                   escapeHtml(p.text) + '</button>');
        lines.push(pad + '</div>');
        break;
      }

      case 'heading': {
        var lv = /^h[1-4]$/.test(p.level) ? p.level : 'h2';
        lines.push(pad + '<' + lv + rootAttrs(el, 'form-heading') + '>' + escapeHtml(p.text) + '</' + lv + '>');
        break;
      }

      case 'paragraph': {
        lines.push(pad + '<p' + rootAttrs(el, 'form-text') + '>' + escapeHtml(p.text) + '</p>');
        break;
      }

      case 'divider': {
        lines.push(pad + '<hr' + rootAttrs(el, 'form-divider') + '>');
        break;
      }
    }
    return lines.join('\n');
  }

  /* ── 스텝 접근 ──
   * 신규 상태는 steps 배열, 멀티 스텝 이전 상태(최상위 rows)도 1스텝으로 취급 */
  function getSteps(state) {
    if (state && Array.isArray(state.steps)) return state.steps;
    return [{ title: '', rows: (state && state.rows) || [] }];
  }

  /* 스텝이 2개 이상일 때만 위저드(인디케이터/네비/슬라이드) 코드가 생성된다 */
  function isMultiStep(state) {
    return getSteps(state).length > 1;
  }

  /* 행 배열 순회 — 그룹 노드(kind:'group')는 내부 rows 까지 재귀하고
   * 콜백에는 항상 일반 행(cols 보유)만 전달한다. */
  function eachRow(rows, cb) {
    (rows || []).forEach(function (row) {
      if (!row) return;
      if (row.kind === 'group') eachRow(row.rows, cb);
      else cb(row);
    });
  }

  /* 상태 전체(전 스텝)의 모든 요소 순회 — 그룹 내부 포함 */
  function eachElement(state, cb) {
    getSteps(state).forEach(function (step) {
      eachRow(step.rows, function (row) {
        (row.cols || []).forEach(function (col) {
          (col.elements || []).forEach(cb);
        });
      });
    });
  }

  /* 상태(전 스텝)에 특정 타입의 요소가 존재하는지 (그룹 내부 포함) */
  function hasType(state, type) {
    var found = false;
    eachElement(state, function (el) { if (el.type === type) found = true; });
    return found;
  }

  /* ── 상태 전체 → 폼 HTML ──────────────────────── */
  function genHTML(state) {
    var fs = (state && state.formSettings) || {};
    var formAttrs = '';
    if (fs.action && fs.action.trim()) formAttrs += ' action="' + escapeHtml(fs.action.trim()) + '"';
    if (fs.method) formAttrs += ' method="' + escapeHtml(fs.method) + '"';

    var steps = getSteps(state);
    var multi = steps.length > 1;

    function pushRows(out, rows) {
      rows.forEach(function (row) {
        /* 섹션 그룹: 좌측 라벨 셀 + 내부 행 스택 (라벨이 stretch 로 병합 셀처럼 늘어남) */
        if (row.kind === 'group') {
          var lw = parseInt(row.labelWidth, 10);
          var lwStyle = (!isNaN(lw) && lw > 0) ? ' style="--section-label-w: ' + lw + 'px"' : '';
          var alignCls = row.labelAlign === 'top' ? ' section-label-top' : '';
          var variantCls = row.variant === 'card' ? ' section-card' : '';
          out.push('  <div class="form-section' + variantCls + '"' + lwStyle + '>');
          out.push('    <div class="form-section-label' + alignCls + '">' + escapeHtml(row.label || '') + '</div>');
          out.push('    <div class="form-section-body">');
          pushRows(out, row.rows || []);
          out.push('    </div>');
          out.push('  </div>');
          return;
        }
        out.push('  <div class="form-row' + (row.label != null ? ' has-row-label' : '') + '">');
        /* 행 라벨(2단계 레이블) — 표 형태: 왼쪽 셀(3열) / 카드 형태: 콘텐츠 위 제목(2열) */
        if (row.label != null) {
          var rlw = parseInt(row.labelWidth, 10);
          var rlwStyle = (!isNaN(rlw) && rlw > 0) ? ' style="--row-label-w: ' + rlw + 'px"' : '';
          out.push('    <div class="form-row-label"' + rlwStyle + '>' + escapeHtml(row.label) + '</div>');
        }
        row.cols.forEach(function (col) {
          out.push('    <div class="form-col" style="--w: ' + FE.fractionToPercent(col.width) + '">');
          col.elements.forEach(function (el) {
            out.push(renderElement(el, '      '));
          });
          out.push('    </div>');
        });
        out.push('  </div>');
      });
    }

    var out = [];
    out.push('<form class="generated-form" id="generated-form"' + formAttrs + ' novalidate>');

    if (!multi) {
      /* 스텝 1개 = 기존과 동일한 단일 폼 출력 (위저드 마크업 없음) */
      pushRows(out, steps[0].rows);
      out.push('</form>');
      return out.join('\n');
    }

    /* 스텝 위치 인디케이터 */
    if (fs.stepIndicator === 'bar') {
      out.push('  <div class="step-progress">');
      out.push('    <div class="step-progress-track"><div class="step-progress-fill" style="width: ' +
        (100 / steps.length).toFixed(2) + '%"></div></div>');
      out.push('    <p class="step-progress-text" aria-live="polite">1 / ' + steps.length +
        ' 단계 — ' + escapeHtml(steps[0].title || '') + '</p>');
      out.push('  </div>');
    } else {
      out.push('  <ol class="step-indicator">');
      steps.forEach(function (step, i) {
        out.push('    <li' + (i === 0 ? ' class="active" aria-current="step"' : '') + '>' +
          '<span class="step-num">' + (i + 1) + '</span>' +
          '<span class="step-title">' + escapeHtml(step.title || (i + 1) + '단계') + '</span></li>');
      });
      out.push('  </ol>');
    }

    /* 스텝 패널 — 첫 스텝만 표시, 전환은 생성 JS 가 담당 */
    out.push('  <div class="form-steps">');
    steps.forEach(function (step, i) {
      var title = step.title || (i + 1) + '단계';
      out.push('  <section class="form-step' + (i === 0 ? ' active' : '') + '" data-step="' + i +
        '" data-title="' + escapeHtml(title) + '" aria-label="' + escapeHtml(title) + '">');
      pushRows(out, step.rows);
      out.push('  </section>');
    });
    out.push('  </div>');

    /* 이전/다음 네비 — 제출 버튼은 사용자가 마지막 스텝에 배치 */
    out.push('  <div class="step-nav">');
    out.push('    <button type="button" class="form-btn step-prev" hidden>← 이전</button>');
    out.push('    <button type="button" class="form-btn step-next">다음 →</button>');
    out.push('  </div>');

    out.push('</form>');
    return out.join('\n');
  }

  /* ── 스타일 템플릿 정의 ────────────────────────── */
  var SIZES = {
    sm: { pad: '7px 10px',  font: '13px', label: '13px', btnPad: '9px 18px',  btnFont: '13px', fieldGap: '12px', rowGap: '12px', star: '20px' },
    md: { pad: '10px 12px', font: '14px', label: '14px', btnPad: '11px 24px', btnFont: '15px', fieldGap: '16px', rowGap: '16px', star: '24px' },
    lg: { pad: '14px 16px', font: '16px', label: '15px', btnPad: '14px 30px', btnFont: '16px', fieldGap: '20px', rowGap: '20px', star: '28px' }
  };

  var THEMES = {
    basic:     { radius: '8px',   taRadius: '8px',  btnRadius: '8px' },
    round:     { radius: '999px', taRadius: '16px', btnRadius: '999px' },
    underline: { radius: '0',     taRadius: '0',    btnRadius: '6px' },
    square:    { radius: '0',     taRadius: '0',    btnRadius: '0' },
    filled:    { radius: '10px',  taRadius: '10px', btnRadius: '10px' },
    shadow:    { radius: '10px',  taRadius: '10px', btnRadius: '10px' },
    dark:      { radius: '8px',   taRadius: '8px',  btnRadius: '8px' }
  };

  /* ── 생성 폼 전용 CSS (state.style 기반) ─────────── */
  function genCSS(state) {
    var style = (state && state.style) || {};
    var sz = SIZES[style.size] || SIZES.md;
    var th = THEMES[style.theme] || THEMES.basic;
    var underline = style.theme === 'underline';

    /* 폼 설정 오버라이드: 최대 너비, 필드 간격 */
    var fs = (state && state.formSettings) || {};
    var mwNum = parseInt(fs.maxWidth, 10);
    var maxWidth = (!isNaN(mwNum) && mwNum > 0) ? mwNum + 'px' : '720px';
    var gapOverride = (fs.gap != null && String(fs.gap).trim() !== '')
      ? parseInt(fs.gap, 10) + 'px' : null;
    var fieldGap = gapOverride || sz.fieldGap;
    var rowGap = gapOverride || sz.rowGap;

    var css = [
      '/* 생성된 폼 스타일 (크기: ' + (style.size || 'md') + ', 테마: ' + (style.theme || 'basic') + ') */',
      '.generated-form {',
      '  max-width: ' + maxWidth + ';',
      '  margin: 0 auto;',
      '  padding: 24px;',
      '  font-family: "Segoe UI", "Malgun Gothic", system-ui, sans-serif;',
      '  color: #1f2937;',
      '}',
      '',
      '.form-row {',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  gap: ' + rowGap + ';',
      '  margin-bottom: 4px;',
      '}',
      '',
      '.form-col {',
      '  flex: 1 1 calc(var(--w, 100%) - ' + rowGap + ');',
      '  min-width: 0;',
      '}',
      '',
      '.form-field { margin-bottom: ' + fieldGap + '; }',
      '',
      '/* 스위치 라벨(.form-switch)은 자체 flex 배치를 쓰므로 제외 */',
      '.form-field > label:not(.form-switch),',
      '.form-group > legend {',
      '  display: block;',
      '  margin-bottom: 6px;',
      '  font-size: ' + sz.label + ';',
      '  font-weight: 600;',
      '}',
      '',
      '.form-field input[type="text"],',
      '.form-field input[type="email"],',
      '.form-field input[type="number"],',
      '.form-field input[type="password"],',
      '.form-field input[type="date"],',
      '.form-field input[type="time"],',
      '.form-field input[type="tel"],',
      '.form-field input[type="url"],',
      '.form-field input[type="file"],',
      '.form-field textarea,',
      '.form-field select {',
      '  width: 100%;',
      '  padding: ' + sz.pad + ';',
      '  font-size: ' + sz.font + ';',
      '  font-family: inherit;',
      '  box-sizing: border-box;'
    ];

    if (underline) {
      css = css.concat([
        '  border: none;',
        '  border-bottom: 2px solid #d1d5db;',
        '  border-radius: 0;',
        '  background: #f9fafb;',
        '  transition: border-color .15s, background .15s;',
        '}',
        '',
        '.form-field textarea { border: 1px solid #d1d5db; border-bottom-width: 2px; }',
        '',
        '.form-field input:focus,',
        '.form-field textarea:focus,',
        '.form-field select:focus {',
        '  outline: 2px solid transparent;', /* forced-colors(고대비)에서 자동 복원 */
        '  outline-offset: 1px;',
        '  border-bottom-color: #4f6ef7;',
        '  background: #f3f5ff;',
        '}'
      ]);
    } else if (style.theme === 'filled') {
      css = css.concat([
        '  border: 1px solid transparent;',
        '  border-radius: ' + th.radius + ';',
        '  background: #f3f4f6;',
        '  transition: border-color .15s, background .15s, box-shadow .15s;',
        '}',
        '',
        '.form-field textarea { border-radius: ' + th.taRadius + '; }',
        '',
        '.form-field input:focus,',
        '.form-field textarea:focus,',
        '.form-field select:focus {',
        '  outline: 2px solid transparent;', /* forced-colors(고대비)에서 자동 복원 */
        '  outline-offset: 1px;',
        '  background: #fff;',
        '  border-color: #4f6ef7;',
        '  box-shadow: 0 0 0 3px rgba(79, 110, 247, .12);',
        '}'
      ]);
    } else if (style.theme === 'shadow') {
      css = css.concat([
        '  border: 1px solid transparent;',
        '  border-radius: ' + th.radius + ';',
        '  background: #fff;',
        '  box-shadow: 0 1px 4px rgba(15, 23, 42, .14);',
        '  transition: border-color .15s, box-shadow .15s;',
        '}',
        '',
        '.form-field textarea { border-radius: ' + th.taRadius + '; }',
        '',
        '.form-field input:focus,',
        '.form-field textarea:focus,',
        '.form-field select:focus {',
        '  outline: 2px solid transparent;', /* forced-colors(고대비)에서 자동 복원 */
        '  outline-offset: 1px;',
        '  border-color: #4f6ef7;',
        '  box-shadow: 0 1px 4px rgba(15, 23, 42, .14), 0 0 0 3px rgba(79, 110, 247, .15);',
        '}'
      ]);
    } else if (style.theme === 'dark') {
      css = css.concat([
        '  border: 1px solid #3a4160;',
        '  border-radius: ' + th.radius + ';',
        '  background: #272e44;',
        '  color: #e5e9f5;',
        '  transition: border-color .15s, box-shadow .15s;',
        '}',
        '',
        '.form-field textarea { border-radius: ' + th.taRadius + '; }',
        '',
        '.form-field input:focus,',
        '.form-field textarea:focus,',
        '.form-field select:focus {',
        '  outline: 2px solid transparent;', /* forced-colors(고대비)에서 자동 복원 */
        '  outline-offset: 1px;',
        '  border-color: #6f86ff;',
        '  box-shadow: 0 0 0 3px rgba(111, 134, 255, .25);',
        '}'
      ]);
    } else {
      css = css.concat([
        '  border: 1px solid #d1d5db;',
        '  border-radius: ' + th.radius + ';',
        '  background: #fff;',
        '  transition: border-color .15s, box-shadow .15s;',
        '}',
        '',
        '.form-field textarea { border-radius: ' + th.taRadius + '; }',
        '',
        '.form-field input:focus,',
        '.form-field textarea:focus,',
        '.form-field select:focus {',
        '  outline: 2px solid transparent;', /* forced-colors(고대비)에서 자동 복원 */
        '  outline-offset: 1px;',
        '  border-color: #4f6ef7;',
        '  box-shadow: 0 0 0 3px rgba(79, 110, 247, .15);',
        '}'
      ]);
    }

    css = css.concat([
      '',
      '.form-group {',
      '  border: none;',
      '  padding: 0;',
      '  margin: 0 0 ' + fieldGap + ';',
      '}',
      '',
      '.form-check {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  padding: 4px 0;',
      '  font-size: ' + sz.font + ';',
      '  cursor: pointer;',
      '}',
      '',
      '.form-check input { accent-color: #4f6ef7; }',
      '',
      '/* 옵션 가로 배치 (체크박스/라디오 그룹) — legend 는 한 줄 차지, 항목은 가로로 흐르며 자동 줄바꿈 */',
      '/* 명시도: 라벨 위-배치 규칙(.form-field > label...)을 이기도록 .form-group 클래스까지 명시 */',
      '.form-group.form-group-inline .form-check { display: inline-flex; margin-right: 18px; }',
      '',
      '.form-help {',
      '  margin: 4px 0 0;',
      '  font-size: 12px;',
      '  color: #6b7280;',
      '}',
      '',
      '.req { color: #ef4444; }',
      '',
      '.form-btn {',
      '  padding: ' + sz.btnPad + ';',
      '  border: none;',
      '  border-radius: ' + th.btnRadius + ';',
      '  background: #4f6ef7;',
      '  color: #fff;',
      '  font-size: ' + sz.btnFont + ';',
      '  font-weight: 600;',
      '  font-family: inherit;',
      '  cursor: pointer;',
      '  transition: background .15s;',
      '}',
      '',
      '.form-btn:hover { background: #3d59e0; }',
      '',
      '.form-btn[type="reset"] {',
      '  background: #e5e7eb;',
      '  color: #374151;',
      '}',
      '',
      '.form-heading { margin: 8px 0 12px; }',
      '.form-text { margin: 0 0 14px; font-size: ' + sz.font + '; color: #4b5563; line-height: 1.6; }',
      '.form-divider { border: none; border-top: 1px solid #e5e7eb; margin: 18px 0; }',
      '',
      '/* 아코디언 */',
      '.form-accordion { margin-bottom: ' + fieldGap + '; }',
      '',
      '.acc-item {',
      '  border: 1px solid #d1d5db;',
      '  border-radius: ' + th.taRadius + ';',
      '  margin-bottom: 6px;',
      '  background: #fff;',
      '  overflow: hidden;',
      '}',
      '',
      '.acc-item summary {',
      '  padding: ' + sz.pad + ';',
      '  font-size: ' + sz.font + ';',
      '  font-weight: 600;',
      '  cursor: pointer;',
      '  user-select: none;',
      '  list-style: none;',
      '}',
      '',
      '.acc-item summary::-webkit-details-marker { display: none; }',
      '',
      '.acc-item summary::before {',
      '  content: "▸";',
      '  display: inline-block;',
      '  margin-right: 8px;',
      '  color: #4f6ef7;',
      '  transition: transform .15s;',
      '}',
      '',
      '.acc-item[open] summary::before { transform: rotate(90deg); }',
      '',
      '.acc-item summary:hover { background: #f5f7ff; }',
      '',
      '.acc-body {',
      '  padding: ' + sz.pad + ';',
      '  padding-top: 0;',
      '  font-size: ' + sz.font + ';',
      '  color: #4b5563;',
      '  line-height: 1.6;',
      '}',
      '',
      '/* 아코디언 템플릿: 채움 헤더 */',
      '.acc-filled .acc-item summary { background: #f3f4f6; }',
      '.acc-filled .acc-item summary:hover { background: #e8ecfb; }',
      '.acc-filled .acc-body { padding: ' + sz.pad + '; border-top: 1px solid #e5e7eb; }',
      '',
      '/* 아코디언 템플릿: 라인 (미니멀) */',
      '.acc-line .acc-item {',
      '  border: none;',
      '  border-bottom: 1px solid #d1d5db;',
      '  border-radius: 0;',
      '  margin-bottom: 0;',
      '  background: transparent;',
      '}',
      '.acc-line .acc-item summary { padding-left: 0; padding-right: 0; }',
      '.acc-line .acc-item summary:hover { background: transparent; color: #3d59e0; }',
      '.acc-line .acc-body { padding-left: 0; padding-right: 0; }',
      '',
      '/* 아코디언 템플릿: 분리 카드 */',
      '.acc-card .acc-item {',
      '  border: none;',
      '  border-radius: 10px;',
      '  margin-bottom: 10px;',
      '  box-shadow: 0 1px 3px rgba(15, 23, 42, .1), 0 4px 14px rgba(15, 23, 42, .07);',
      '}',
      '',
      '/* 탭 */',
      '.form-tabs { margin-bottom: ' + fieldGap + '; }',
      '',
      '.tab-list {',
      '  display: flex;',
      '  gap: 2px;',
      '  border-bottom: 2px solid #e5e7eb;',
      '  margin-bottom: 12px;',
      '}',
      '',
      '.tab-btn {',
      '  padding: 8px 16px;',
      '  border: none;',
      '  border-bottom: 2px solid transparent;',
      '  margin-bottom: -2px;',
      '  background: transparent;',
      '  font-size: ' + sz.font + ';',
      '  font-weight: 600;',
      '  font-family: inherit;',
      '  color: #6b7280;',
      '  cursor: pointer;',
      '}',
      '',
      '.tab-btn:hover { color: #1f2937; }',
      '.tab-btn.active { color: #3d59e0; border-bottom-color: #3d59e0; }', /* AA 대비 확보 */
      '.tab-btn:focus-visible { outline: 2px solid #3d59e0; outline-offset: -2px; }',
      '',
      '.tab-panel {',
      '  display: none;',
      '  font-size: ' + sz.font + ';',
      '  color: #4b5563;',
      '  line-height: 1.6;',
      '}',
      '',
      '.tab-panel.active { display: block; }',
      '',
      '/* 탭 템플릿: 알약형 */',
      '.tabs-pill .tab-list { border-bottom: none; gap: 6px; }',
      '.tabs-pill .tab-btn {',
      '  border: 1px solid #d1d5db;',
      '  border-radius: 999px;',
      '  margin-bottom: 0;',
      '  padding: 7px 16px;',
      '}',
      '.tabs-pill .tab-btn.active { background: #3d59e0; border-color: #3d59e0; color: #fff; }',
      '',
      '/* 탭 템플릿: 박스형 */',
      '.tabs-boxed .tab-list { gap: 4px; border-bottom: 1px solid #d1d5db; }',
      '.tabs-boxed .tab-btn {',
      '  border: 1px solid transparent;',
      '  border-radius: 8px 8px 0 0;',
      '  margin-bottom: -1px;',
      '}',
      '.tabs-boxed .tab-btn.active {',
      '  background: #fff;',
      '  border-color: #d1d5db;',
      '  border-bottom-color: #fff;',
      '  color: #3d59e0;',
      '}',
      '',
      '/* 탭 템플릿: 세그먼트 */',
      '.tabs-segment .tab-list {',
      '  display: inline-flex;',
      '  border-bottom: none;',
      '  background: #eef0f4;',
      '  border-radius: 10px;',
      '  padding: 4px;',
      '  gap: 4px;',
      '}',
      '.tabs-segment .tab-btn { border: none; margin-bottom: 0; border-radius: 7px; padding: 6px 14px; }',
      '.tabs-segment .tab-btn.active { background: #fff; color: #1f2937; box-shadow: 0 1px 3px rgba(15, 23, 42, .18); }',
      '',
      '/* 범위 슬라이더 */',
      '.form-range {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 12px;',
      '}',
      '',
      '.form-range input[type="range"] {',
      '  flex: 1 1 auto;',
      '  padding: 0;',
      '  border: none;',
      '  background: transparent;',
      '  accent-color: #4f6ef7;',
      '}',
      '',
      '.form-range output {',
      '  min-width: 42px;',
      '  padding: 3px 8px;',
      '  border-radius: 6px;',
      '  background: #eef1ff;',
      '  color: #3450c9;', /* AA 대비 확보 */
      '  font-size: 13px;',
      '  font-weight: 600;',
      '  text-align: center;',
      '}',
      '',
      '/* 색상 입력: 전용 크기 규칙 */',
      '.form-field input[type="color"] {',
      '  width: 56px;',
      '  height: 38px;',
      '  padding: 3px;',
      '  border: 1px solid #d1d5db;',
      '  border-radius: ' + th.taRadius + ';',
      '  background: #fff;',
      '  cursor: pointer;',
      '}',
      '',
      '.form-field input[type="color"]:focus-visible {',
      '  outline: 2px solid #4f6ef7;',
      '  outline-offset: 2px;',
      '}',
      '',
      '/* 토글 스위치 */',
      '.form-switch {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 10px;',
      '  cursor: pointer;',
      '  font-size: ' + sz.font + ';',
      '}',
      '',
      '.form-switch input { position: absolute; opacity: 0; pointer-events: none; }',
      '',
      '.switch-track {',
      '  position: relative;',
      '  width: 40px;',
      '  height: 22px;',
      '  flex: 0 0 40px;',
      '  border-radius: 999px;',
      '  background: #d1d5db;',
      '  transition: background .15s;',
      '}',
      '',
      '.switch-track::after {',
      '  content: "";',
      '  position: absolute;',
      '  top: 2px;',
      '  left: 2px;',
      '  width: 18px;',
      '  height: 18px;',
      '  border-radius: 50%;',
      '  background: #fff;',
      '  box-shadow: 0 1px 3px rgba(0,0,0,.25);',
      '  transition: transform .15s;',
      '}',
      '',
      '.form-switch input:checked + .switch-track { background: #4f6ef7; }',
      '.form-switch input:checked + .switch-track::after { transform: translateX(18px); }',
      '',
      '/* 키보드 포커스 표시 (WCAG 2.4.7) */',
      '.form-switch input:focus-visible + .switch-track {',
      '  outline: 2px solid #4f6ef7;',
      '  outline-offset: 2px;',
      '}',
      '',
      '.switch-label { font-weight: 600; }',
      '',
      '/* 별점 — 역순(row-reverse) 배치라 체크된 별의 뒤 형제(~)가 시각적으로 왼쪽 별이 된다 */',
      '.form-rating .rating-stars {',
      '  display: flex;',
      '  flex-direction: row-reverse;',
      '  justify-content: flex-end;',
      '  gap: 2px;',
      '}',
      '',
      '/* 라디오는 시각적으로만 숨김 — 키보드 포커스·네이티브 동작(방향키 이동)은 유지 */',
      '.form-rating input {',
      '  position: absolute;',
      '  opacity: 0;',
      '  pointer-events: none;',
      '}',
      '',
      '.form-rating label {',
      '  position: relative;',
      '  font-size: ' + sz.star + ';',
      '  line-height: 1;',
      '  color: #6b7280;',
      '  cursor: pointer;',
      '  transition: color .1s;',
      '}',
      '',
      '/* 빈 별(☆) ↔ 채운 별(★) 글리프 전환 — 색과 모양이 함께 달라져',
      ' * forced-colors(고대비)에서도 선택 상태를 구분할 수 있다 */',
      '.form-rating label::before { content: "☆"; }',
      '.form-rating input:checked ~ label { color: #f59e0b; }',
      '.form-rating input:checked ~ label::before { content: "★"; }',
      '',
      '/* 호버 미리보기: 컨테이너 호버 중에는 체크 상태 대신 호버 위치까지 채움 */',
      '.form-rating .rating-stars:hover label { color: #6b7280; }',
      '.form-rating .rating-stars:hover label::before { content: "☆"; }',
      '.form-rating .rating-stars label:hover,',
      '.form-rating .rating-stars label:hover ~ label { color: #f59e0b; }',
      '.form-rating .rating-stars label:hover::before,',
      '.form-rating .rating-stars label:hover ~ label::before { content: "★"; }',
      '',
      '/* 키보드 포커스 링 (WCAG 2.4.7) — outline 색은 forced-colors 에서 자동 보정 */',
      '.form-rating input:focus-visible + label {',
      '  outline: 2px solid #4f6ef7;',
      '  outline-offset: 2px;',
      '  border-radius: 4px;',
      '}',
      '',
      '/* 스크린리더 전용 텍스트 ("N점 만점에 N점") */',
      '.form-rating .sr-text {',
      '  position: absolute;',
      '  width: 1px;',
      '  height: 1px;',
      '  overflow: hidden;',
      '  clip: rect(0 0 0 0);',
      '  white-space: nowrap;',
      '}',
      '',
      '/* 이미지 · 여백 · HTML 블록 */',
      '.form-image { margin: 0 0 ' + fieldGap + '; }',
      '.form-image img { max-width: 100%; height: auto; border-radius: ' + th.taRadius + '; display: inline-block; }',
      '.form-html { margin-bottom: ' + fieldGap + '; }',
      '',
      '/* 섹션 그룹 — 좌측 라벨이 우측 행 스택 높이만큼 stretch 되어 병합 셀처럼 */',
      '.form-section {',
      '  display: flex;',
      '  align-items: stretch;',
      '  border: 1px solid #e5e7eb;',
      '  border-radius: ' + th.taRadius + ';',
      '  margin-bottom: ' + fieldGap + ';',
      '  overflow: hidden;',
      '}',
      '',
      '.form-section-label {',
      '  flex: 0 0 var(--section-label-w, 140px);',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  padding: 14px 12px;',
      '  background: #f8fafc;',
      '  border-right: 1px solid #e5e7eb;',
      '  font-size: ' + sz.label + ';',
      '  font-weight: 700;',
      '  color: #374151;',
      '  text-align: center;',
      '  word-break: keep-all;',
      '}',
      '.form-section-label.section-label-top { align-items: flex-start; }',
      '',
      '.form-section-body { flex: 1 1 auto; min-width: 0; }',
      '',
      '/* 표 형태(기본): 내부 행이 셀처럼 가로 구분선으로 나뉜다 (행 라벨은 셀 안의 제목) */',
      '.form-section-body > .form-row { margin: 0; padding: 12px 14px; border-bottom: 1px solid #e5e7eb; }',
      '.form-section-body > .form-row:last-child { border-bottom: none; }',
      '.form-section-body > .form-row .form-field:last-child,',
      '.form-section-body > .form-row .form-datagrid:last-child,',
      '.form-section-body > .form-row .form-accordion:last-child { margin-bottom: 0; }',
      '',
      '/* 표 형태 + 행 라벨: [그룹 라벨 | 행 라벨 셀 | 콘텐츠] 3열 표 */',
      '/* flex-wrap:nowrap 필수 — 없으면 콘텐츠 열이 다음 줄로 접힌다 */',
      '.form-section:not(.section-card) .form-row.has-row-label {',
      '  flex-wrap: nowrap;',
      '  gap: 0;',
      '  padding: 0;',
      '  align-items: stretch;',
      '}',
      '.form-section:not(.section-card) .form-row.has-row-label > .form-row-label {',
      '  flex: 0 0 var(--row-label-w, 110px);',
      '  margin: 0;',
      '  padding: 12px 14px;',
      '  background: #f8fafc;',
      '  border-right: 1px solid #e5e7eb;',
      '}',
      '.form-section:not(.section-card) .form-row.has-row-label > .form-col {',
      '  flex: 1 1 auto;',
      '  padding: 12px 14px;',
      '}',
      '',
      '/* 카드 형태: 구분선 없이 여백으로 분리, 라벨 셀 경계 완화 */',
      '.form-section.section-card { border-color: #e8ebf1; }',
      '.section-card .form-section-label { border-right: none; background: transparent; }',
      '.section-card .form-section-body { padding: 6px 4px; }',
      '.section-card .form-section-body > .form-row { padding: 8px 12px; border-bottom: none; }',
      '',
      '/* 연속된 표형 섹션 그룹은 하나의 표처럼 이어붙인다 — 사이 간격 제거 + 경계선 1줄로 병합, 바깥 모서리만 둥글게 */',
      '.form-section:not(.section-card):has(+ .form-section:not(.section-card)) {',
      '  margin-bottom: 0;',
      '  border-bottom-left-radius: 0;',
      '  border-bottom-right-radius: 0;',
      '}',
      '.form-section:not(.section-card) + .form-section:not(.section-card) {',
      '  margin-top: -1px;', /* 위 섹션의 아래 테두리와 겹쳐 1px 한 줄로 */
      '  border-top-left-radius: 0;',
      '  border-top-right-radius: 0;',
      '}',
      '',
      '@media (max-width: 640px) {',
      '  .form-section { flex-direction: column; }',
      '  .form-section-label {',
      '    flex-basis: auto;',
      '    justify-content: flex-start;',
      '    border-right: none;',
      '    border-bottom: 1px solid #e5e7eb;',
      '  }',
      '}',
      '',
      '/* 행 라벨 (2단계 레이블) — 기본은 콘텐츠 위 제목 (카드 형태·최상위 행) */',
      '.form-row-label {',
      '  flex: 0 0 100%;',
      '  margin: 0 0 8px;',
      '  font-size: ' + sz.label + ';',
      '  font-weight: 700;',
      '  color: #374151;',
      '  word-break: keep-all;',
      '}',
      '',
      '/* 반복 테이블 (데이터 그리드) */',
      '.form-datagrid { margin-bottom: ' + fieldGap + '; }',
      '.form-datagrid table {',
      '  width: 100%;',
      '  border-collapse: collapse;',
      '  font-size: ' + sz.font + ';',
      '}',
      '.form-datagrid th, .form-datagrid td {',
      '  border: 1px solid #e5e7eb;',
      '  padding: 8px 10px;',
      '  text-align: left;',
      '}',
      '.form-datagrid thead th {',
      '  background: #f8fafc;',
      '  font-size: 13px;',
      '  font-weight: 600;',
      '  color: #374151;',
      '}',
      '.form-datagrid .dg-th-select, .form-datagrid .dg-cell-select {',
      '  width: 44px;',
      '  text-align: center;',
      '}',
      '.form-datagrid td input, .form-datagrid td select {',
      '  width: 100%;',
      '  padding: 6px 8px;',
      '  border: 1px solid #d1d5db;',
      '  border-radius: ' + th.taRadius + ';',
      '  font-size: ' + sz.font + ';',
      '  font-family: inherit;',
      '  box-sizing: border-box;',
      '}',
      '.form-datagrid td input[type="checkbox"] { width: auto; accent-color: #4f6ef7; }',
      '.form-datagrid .dg-empty td { text-align: center; color: #9ca3af; padding: 18px; }',
      '.form-datagrid .dg-actions {',
      '  display: flex;',
      '  gap: 8px;',
      '  justify-content: flex-end;',
      '  margin-top: 8px;',
      '}',
      '.form-datagrid .dg-add, .form-datagrid .dg-del {',
      '  padding: 6px 14px;',
      '  border: 1px solid #d1d5db;',
      '  border-radius: 6px;',
      '  background: #fff;',
      '  color: #374151;',
      '  font-size: 13px;',
      '  font-family: inherit;',
      '  cursor: pointer;',
      '}',
      '.form-datagrid .dg-add:hover { border-color: #4f6ef7; color: #3d59e0; }',
      '.form-datagrid .dg-del:hover { border-color: #ef4444; color: #dc2626; }',
      '@media (max-width: 640px) {',
      '  .form-datagrid { overflow-x: auto; }',
      '  .form-datagrid table { min-width: 460px; }',
      '}',
      '',
      '/* 검증 에러 표시 — :user-invalid 미지원 브라우저는 [aria-invalid] 가 폴백 */',
      '.form-field input:user-invalid,',
      '.form-field textarea:user-invalid,',
      '.form-field select:user-invalid,',
      '.form-field [aria-invalid="true"] {',
      '  border-color: #ef4444;',
      '  background-color: #fef2f2;',
      '}',
      '',
      '.form-error {',
      '  margin: 6px 0 0;',
      '  font-size: 12.5px;',
      '  font-weight: 600;',
      '  color: #dc2626;',
      '}',
      '',
      '@media (max-width: 640px) {',
      '  .form-col { flex-basis: 100%; }',
      '}'
    ]);

    /* ── 라벨 나란히(왼쪽) 배치 ──
     * 일반 필드(label)는 2열 그리드로, fieldset 그룹(legend: 라디오·체크박스·별점)은
     * legend 특수 렌더링(그리드 아이템으로 신뢰성 없음) 때문에 float 로 배치한다.
     * 버튼(라벨 없음)·스위치(라벨 일체형)는 제외 */
    if (style.labelPos === 'side') {
      var sideSel = '.form-field:not(.form-group):not(.form-actions):not(.form-switch-field)';
      var groupSel = '.form-field.form-group';
      var labelPadTop = sz.pad.split(' ')[0]; /* 입력 상단 패딩과 라벨 시각 정렬 */
      var lw = parseInt(style.labelWidth, 10) || 90;
      var labelWidth = lw + 'px';
      var bodyIndent = (lw + 12) + 'px'; /* 라벨 너비 + column-gap(12px) */
      css = css.concat([
        '',
        '/* 라벨 나란히(왼쪽) 배치 — 일반 필드: 2열 그리드 */',
        sideSel + ' {',
        '  display: grid;',
        '  grid-template-columns: ' + labelWidth + ' minmax(0, 1fr);',
        '  align-items: start;',
        '  column-gap: 12px;',
        '}',
        '',
        sideSel + ' > label {',
        '  margin-bottom: 0;',
        '  padding-top: ' + labelPadTop + ';',
        '}',
        '',
        '.form-help { grid-column: 2; }',
        '',
        '/* fieldset 그룹(라디오·체크박스·별점): legend 를 float 로 좌측 열에 두고 본문은 좌측 여백으로 정렬 */',
        groupSel + '::after { content: ""; display: table; clear: both; }',
        groupSel + ' > legend {',
        '  float: left;',
        '  width: ' + labelWidth + ';',
        '  box-sizing: border-box;',
        '  margin-bottom: 0;',
        '  padding-top: 4px;', /* .form-check 상단 패딩과 맞춰 첫 옵션 줄과 정렬 */
        '}',
        groupSel + ' > *:not(legend) { margin-left: ' + bodyIndent + '; }',
        '',
        '@media (max-width: 640px) {',
        '  ' + sideSel + ' { display: block; }',
        '  ' + sideSel + ' > label { padding-top: 0; margin-bottom: 6px; }',
        '  ' + groupSel + ' > legend { float: none; width: auto; padding-top: 0; margin-bottom: 6px; }',
        '  ' + groupSel + ' > *:not(legend) { margin-left: 0; }',
        '}'
      ]);
    }

    /* ── 다크 테마 전용 폼 전체 오버라이드 ──
     * .generated-form 하위로 스코프 — 미리보기/내보내기에서 완전한 다크,
     * 에디터 캔버스(래퍼 없음)에서는 컨트롤만 다크로 보임 */
    if (style.theme === 'dark') {
      css = css.concat([
        '',
        '/* 다크 테마 */',
        '.generated-form {',
        '  background: #1e2333;',
        '  border-radius: 14px;',
        '  color: #e5e9f5;',
        '}',
        '',
        '.generated-form .form-field > label,',
        '.generated-form .form-group > legend { color: #e5e9f5; }',
        '.generated-form .form-check { color: #dbe1f0; }',
        '.generated-form .form-help { color: #98a2b8; }',
        '.generated-form .form-text { color: #b7c0d1; }',
        '.generated-form .form-heading { color: #f0f3fb; }',
        '.generated-form .form-divider { border-top-color: #3a4160; }',
        '.generated-form ::placeholder { color: #8a94ad; }', /* 다크 배경 AA 대비 */
        '.generated-form .form-field input[type="color"] { background: #272e44; border-color: #3a4160; }',
        '.generated-form .form-switch input:focus-visible + .switch-track { outline-color: #8fa2ff; }',
        '.generated-form .form-section { border-color: #3a4160; }',
        '.generated-form .form-section-label { background: #272e44; border-color: #3a4160; color: #e5e9f5; }',
        '.generated-form .form-section-body > .form-row { border-bottom-color: #3a4160; }',
        '.generated-form .form-section:not(.section-card) .form-row.has-row-label > .form-row-label { background: #272e44; border-right-color: #3a4160; }',
        '.generated-form .form-section.section-card { border-color: #343b52; }',
        '.generated-form .section-card .form-section-label { background: transparent; border-right: none; }',
        '.generated-form .form-row-label { color: #e5e9f5; }',
        '.generated-form .form-datagrid th, .generated-form .form-datagrid td { border-color: #3a4160; }',
        '.generated-form .form-datagrid thead th { background: #272e44; color: #e5e9f5; }',
        '.generated-form .form-datagrid td input, .generated-form .form-datagrid td select { background: #272e44; border-color: #3a4160; color: #e5e9f5; }',
        '.generated-form .form-datagrid .dg-empty td { color: #8a94ad; }',
        '.generated-form .form-datagrid .dg-add, .generated-form .form-datagrid .dg-del { background: #272e44; border-color: #3a4160; color: #dbe1f0; }',
        '',
        '.generated-form .acc-item { background: #272e44; border-color: #3a4160; }',
        '.generated-form .acc-item summary { color: #e5e9f5; }',
        '.generated-form .acc-item summary:hover { background: #2e3650; }',
        '.generated-form .acc-body { color: #b7c0d1; }',
        '.generated-form .acc-filled .acc-item summary { background: #2e3650; }',
        '.generated-form .acc-filled .acc-body { border-top-color: #3a4160; }',
        '.generated-form .acc-line .acc-item { background: transparent; border-bottom-color: #3a4160; }',
        '.generated-form .acc-line .acc-item summary:hover { background: transparent; color: #8fa2ff; }',
        '.generated-form .acc-card .acc-item { box-shadow: 0 2px 10px rgba(0, 0, 0, .4); }',
        '',
        '.generated-form .tab-list { border-bottom-color: #3a4160; }',
        '.generated-form .tab-btn { color: #98a2b8; }',
        '.generated-form .tab-btn:hover { color: #e5e9f5; }',
        '.generated-form .tab-btn.active { color: #8fa2ff; border-bottom-color: #8fa2ff; }',
        '.generated-form .tab-panel { color: #b7c0d1; }',
        '.generated-form .tabs-pill .tab-btn { border-color: #3a4160; }',
        '.generated-form .tabs-pill .tab-btn.active { background: #6f86ff; border-color: #6f86ff; color: #131832; }',
        '.generated-form .tabs-boxed .tab-list { border-bottom-color: #3a4160; }',
        '.generated-form .tabs-boxed .tab-btn.active { background: #272e44; border-color: #3a4160; border-bottom-color: #272e44; }',
        '.generated-form .tabs-segment .tab-list { background: #272e44; }',
        '.generated-form .tabs-segment .tab-btn.active { background: #3a4160; color: #e5e9f5; box-shadow: none; }',
        '',
        '.generated-form .form-btn[type="reset"] { background: #3a4160; color: #dbe1f0; }',
        '.generated-form .form-range output { background: #2a3350; color: #9db1ff; }',
        '',
        '/* 별점 다크: 호버 초기화 선택자도 함께 재정의해 명시도 순서 유지 */',
        '.generated-form .form-rating label { color: #98a2b8; }',
        '.generated-form .form-rating input:checked ~ label { color: #fbbf24; }',
        '.generated-form .form-rating .rating-stars:hover label { color: #98a2b8; }',
        '.generated-form .form-rating .rating-stars label:hover,',
        '.generated-form .form-rating .rating-stars label:hover ~ label { color: #fbbf24; }',
        '.generated-form .form-rating input:focus-visible + label { outline-color: #8fa2ff; }',
        '.generated-form .form-error { color: #f87171; }',
        '.generated-form .form-field [aria-invalid="true"] { background-color: #3a2530; }',
        '.generated-form .switch-track { background: #3a4160; }',
        '.generated-form .form-switch input:checked + .switch-track { background: #6f86ff; }'
      ]);
    }

    /* ── 멀티 스텝 (스텝 2개 이상일 때만 생성) ── */
    if (isMultiStep(state)) {
      css = css.concat([
        '',
        '/* 멀티 스텝: 슬라이드 전환 */',
        '.form-steps { overflow: hidden; }',
        '.form-step { display: none; }',
        '.form-step.active { display: block; }',
        '.form-step.step-fwd { animation: step-in-fwd .28s ease; }',
        '.form-step.step-back { animation: step-in-back .28s ease; }',
        '',
        '@keyframes step-in-fwd {',
        '  from { opacity: 0; transform: translateX(32px); }',
        '  to   { opacity: 1; transform: none; }',
        '}',
        '',
        '@keyframes step-in-back {',
        '  from { opacity: 0; transform: translateX(-32px); }',
        '  to   { opacity: 1; transform: none; }',
        '}',
        '',
        '@media (prefers-reduced-motion: reduce) {',
        '  .form-step.step-fwd, .form-step.step-back { animation: none; }',
        '  .step-progress-fill { transition: none; }',
        '}',
        '',
        '/* 이전/다음 네비 — 이전이 숨어도 다음은 오른쪽 고정 */',
        '.step-nav {',
        '  display: flex;',
        '  gap: 12px;',
        '  margin-top: 8px;',
        '}',
        '',
        '.step-nav .step-next { margin-left: auto; }',
        '.step-nav [hidden] { display: none; }',
        '',
        '.step-nav .step-prev {',
        '  background: #e5e7eb;',
        '  color: #374151;',
        '}',
        '',
        '.step-nav .step-prev:hover { background: #d8dce4; }',
        '',
        '/* 인디케이터 ①: 번호 원형 + 제목 */',
        '.step-indicator {',
        '  display: flex;',
        '  list-style: none;',
        '  margin: 0 0 28px;',
        '  padding: 0;',
        '}',
        '',
        '.step-indicator li {',
        '  flex: 1;',
        '  display: flex;',
        '  flex-direction: column;',
        '  align-items: center;',
        '  gap: 6px;',
        '  position: relative;',
        '  color: #9ca3af;',
        '  font-size: 13px;',
        '  text-align: center;',
        '}',
        '',
        '/* 원과 원을 잇는 연결선 */',
        '.step-indicator li::before {',
        '  content: "";',
        '  position: absolute;',
        '  top: 14px;',
        '  left: -50%;',
        '  width: 100%;',
        '  height: 2px;',
        '  background: #e5e7eb;',
        '}',
        '',
        '.step-indicator li:first-child::before { display: none; }',
        '',
        '.step-indicator .step-num {',
        '  display: flex;',
        '  align-items: center;',
        '  justify-content: center;',
        '  width: 28px;',
        '  height: 28px;',
        '  border-radius: 50%;',
        '  background: #e5e7eb;',
        '  color: #6b7280;',
        '  font-size: 13px;',
        '  font-weight: 600;',
        '  position: relative;',
        '  z-index: 1;',
        '  transition: background .2s, color .2s;',
        '}',
        '',
        '.step-indicator li.active { color: #1f2937; font-weight: 600; }',
        '.step-indicator li.active .step-num { background: #4f6ef7; color: #fff; }',
        '.step-indicator li.active::before, .step-indicator li.done::before { background: #4f6ef7; }',
        '',
        '/* 완료 스텝: 번호 대신 체크 표시 */',
        '.step-indicator li.done .step-num { background: #4f6ef7; color: #fff; font-size: 0; }',
        '.step-indicator li.done .step-num::before { content: "✓"; font-size: 14px; }',
        '',
        '/* 인디케이터 ②: 진행률 바 */',
        '.step-progress { margin-bottom: 28px; }',
        '',
        '.step-progress-track {',
        '  height: 8px;',
        '  border-radius: 999px;',
        '  background: #e5e7eb;',
        '  overflow: hidden;',
        '}',
        '',
        '.step-progress-fill {',
        '  height: 100%;',
        '  border-radius: 999px;',
        '  background: #4f6ef7;',
        '  transition: width .25s ease;',
        '}',
        '',
        '.step-progress-text {',
        '  margin: 8px 0 0;',
        '  font-size: 13px;',
        '  color: #6b7280;',
        '  text-align: right;',
        '}'
      ]);

      if (style.theme === 'dark') {
        css = css.concat([
          '',
          '/* 멀티 스텝 다크 */',
          '.generated-form .step-nav .step-prev { background: #3a4160; color: #dbe1f0; }',
          '.generated-form .step-nav .step-prev:hover { background: #454d70; }',
          '.generated-form .step-indicator li { color: #98a2b8; }',
          '.generated-form .step-indicator li::before { background: #3a4160; }',
          '.generated-form .step-indicator .step-num { background: #3a4160; color: #b7c0d1; }',
          '.generated-form .step-indicator li.active { color: #e5e9f5; }',
          '.generated-form .step-indicator li.active .step-num,',
          '.generated-form .step-indicator li.done .step-num { background: #6f86ff; color: #131832; }',
          '.generated-form .step-indicator li.active::before,',
          '.generated-form .step-indicator li.done::before { background: #6f86ff; }',
          '.generated-form .step-progress-track { background: #3a4160; }',
          '.generated-form .step-progress-fill { background: #6f86ff; }',
          '.generated-form .step-progress-text { color: #98a2b8; }'
        ]);
      }
    }

    return css.join('\n');
  }

  /* ── 생성 폼 전용 JS ───────────────────────────
   * 기본 제출 핸들러 + 폼에 포함된 컴포넌트에 따라 조건부 블록 추가 */
  /* required 체크박스 그룹 존재 여부 (그룹 검증 JS 조건부 생성용, 섹션 그룹 내부 포함) */
  function hasRequiredCheckboxGroup(state) {
    var found = false;
    eachElement(state, function (el) {
      if (el.type === 'checkbox-group' && el.props.required) found = true;
    });
    return found;
  }

  function genJS(state) {
    var js = [
      '// 생성된 폼 제출 처리 (인라인 검증 포함)',
      'var form = document.getElementById("generated-form");',
      '',
      '// 필드의 에러 표시 제거',
      'function clearFieldError(field) {',
      '  field.removeAttribute("aria-invalid");',
      '  var host = field.closest(".form-field") || form;',
      '  var err = host.querySelector(".form-error");',
      '  if (err) err.remove();',
      '}',
      '',
      '// 브라우저 validity 상태 → 한국어 오류 메시지',
      '// (pattern 불일치는 data-pattern-message 커스텀 문구 우선)',
      'function fieldErrorMessage(field) {',
      '  var v = field.validity;',
      '  if (v.customError) return field.validationMessage;',
      '  if (v.valueMissing) return "필수 입력 항목입니다.";',
      '  if (v.tooShort) {',
      '    return "최소 " + field.getAttribute("minlength") + "자 이상 입력하세요. (현재 " + field.value.length + "자)";',
      '  }',
      '  if (v.tooLong) {',
      '    return "최대 " + field.getAttribute("maxlength") + "자까지 입력할 수 있습니다.";',
      '  }',
      '  if (v.patternMismatch) {',
      '    return field.getAttribute("data-pattern-message") || "입력 형식이 올바르지 않습니다.";',
      '  }',
      '  if (v.rangeUnderflow) return field.getAttribute("min") + " 이상의 값을 입력하세요.";',
      '  if (v.rangeOverflow) return field.getAttribute("max") + " 이하의 값을 입력하세요.";',
      '  if (v.stepMismatch) return "허용된 간격(step)에 맞는 값을 입력하세요.";',
      '  if (v.typeMismatch) {',
      '    if (field.type === "email") return "올바른 이메일 주소를 입력하세요.";',
      '    if (field.type === "url") return "올바른 주소를 입력하세요. (예: https://example.com)";',
      '    return "입력 형식이 올바르지 않습니다.";',
      '  }',
      '  if (v.badInput) return "올바른 형식의 값을 입력하세요.";',
      '  return field.validationMessage;',
      '}',
      '',
      '// 입력을 다시 시작하면 해당 필드의 에러 즉시 해제',
      '// (그룹은 aria-invalid 가 첫 input 에만 붙으므로 필드 단위로 탐색)',
      'form.addEventListener("input", function (e) {',
      '  var field = e.target;',
      '  if (field.getAttribute && field.getAttribute("aria-invalid")) {',
      '    clearFieldError(field);',
      '    return;',
      '  }',
      '  var host = field.closest ? field.closest(".form-field") : null;',
      '  if (host) {',
      '    var invalid = host.querySelector("[aria-invalid]");',
      '    if (invalid && invalid.validity && invalid.validity.valid) {',
      '      clearFieldError(invalid);',
      '    }',
      '  }',
      '});',
      '',
      'form.addEventListener("submit", function (e) {',
      '  e.preventDefault();',
      '',
      '  // 이전 에러 초기화',
      '  form.querySelectorAll(".form-error").forEach(function (n) { n.remove(); });',
      '  form.querySelectorAll("[aria-invalid]").forEach(function (n) { n.removeAttribute("aria-invalid"); });',
      '',
      '  // HTML5 유효성 검사 → 필드별 인라인 에러 표시',
      '  if (!form.checkValidity()) {',
      '    var firstInvalid = null;',
      '    form.querySelectorAll("input, select, textarea").forEach(function (field) {',
      '      if (field.validity.valid) return;',
      '      field.setAttribute("aria-invalid", "true");',
      '      var msg = document.createElement("p");',
      '      msg.className = "form-error";',
      '      msg.textContent = fieldErrorMessage(field);',
      '      (field.closest(".form-field") || form).appendChild(msg);',
      '      if (!firstInvalid) firstInvalid = field;',
      '    });',
      '    if (firstInvalid) firstInvalid.focus();',
      '    return;',
      '  }',
      '',
      '  // 폼 값 수집 (checkbox 는 배열로)',
      '  var formData = new FormData(this);',
      '  var values = {};',
      '  formData.forEach(function (value, key) {',
      '    if (Object.prototype.hasOwnProperty.call(values, key)) {',
      '      if (!Array.isArray(values[key])) values[key] = [values[key]];',
      '      values[key].push(value);',
      '    } else {',
      '      values[key] = value;',
      '    }',
      '  });',
      '',
      '  console.log("폼 제출 값:", values);',
      '',
      '  // TODO: 여기에 실제 제출 로직을 작성하세요.',
      '  // 예: fetch("/api/submit", { method: "POST", body: formData });',
      '  alert("폼이 제출되었습니다! (콘솔에서 값을 확인하세요)");',
      '});'
    ];

    if (state && hasRequiredCheckboxGroup(state)) {
      js = js.concat([
        '',
        '// 체크박스 그룹 필수(최소 1개 선택) 검증',
        'document.querySelectorAll(".form-group[data-required]").forEach(function (group) {',
        '  var first = group.querySelector("input[type=checkbox]");',
        '  function syncGroupValidity() {',
        '    var anyChecked = !!group.querySelector("input[type=checkbox]:checked");',
        '    first.setCustomValidity(anyChecked ? "" : "최소 1개 이상 선택하세요.");',
        '  }',
        '  syncGroupValidity();',
        '  group.addEventListener("change", syncGroupValidity);',
        '  // input 은 change 보다 먼저 form 까지 버블되므로, 에러 해제 검사 전에 유효성 동기화',
        '  group.addEventListener("input", syncGroupValidity);',
        '});'
      ]);
    }

    if (state && hasType(state, 'range')) {
      js = js.concat([
        '',
        '// 범위 슬라이더 값 표시',
        'document.querySelectorAll(".form-range").forEach(function (wrap) {',
        '  var input = wrap.querySelector("input[type=range]");',
        '  var output = wrap.querySelector("output");',
        '  var sync = function () { output.value = input.value; };',
        '  input.addEventListener("input", sync);',
        '  sync();',
        '});'
      ]);
    }

    if (state && hasType(state, 'tabs')) {
      js = js.concat([
        '',
        '// 탭 전환 (클릭 + 키보드: ←/→/Home/End, WAI-ARIA 탭 패턴)',
        'document.querySelectorAll(".form-tabs").forEach(function (tabs) {',
        '  var btns = Array.prototype.slice.call(tabs.querySelectorAll(".tab-btn"));',
        '  var panels = tabs.querySelectorAll(".tab-panel");',
        '',
        '  function activate(i, moveFocus) {',
        '    btns.forEach(function (b, j) {',
        '      var on = j === i;',
        '      b.classList.toggle("active", on);',
        '      b.setAttribute("aria-selected", on ? "true" : "false");',
        '      b.tabIndex = on ? 0 : -1;',
        '    });',
        '    panels.forEach(function (p, j) {',
        '      p.classList.toggle("active", j === i);',
        '    });',
        '    if (moveFocus) btns[i].focus();',
        '  }',
        '',
        '  btns.forEach(function (btn, i) {',
        '    btn.addEventListener("click", function () { activate(i); });',
        '    btn.addEventListener("keydown", function (e) {',
        '      var next = null;',
        '      if (e.key === "ArrowRight") next = (i + 1) % btns.length;',
        '      else if (e.key === "ArrowLeft") next = (i - 1 + btns.length) % btns.length;',
        '      else if (e.key === "Home") next = 0;',
        '      else if (e.key === "End") next = btns.length - 1;',
        '      if (next !== null) {',
        '        e.preventDefault();',
        '        activate(next, true);',
        '      }',
        '    });',
        '  });',
        '});'
      ]);
    }

    if (state && hasType(state, 'datagrid')) {
      js = js.concat([
        '',
        '// 반복 테이블(데이터 그리드): 행 추가/삭제 + 빈 상태 + 인덱스 재부여',
        'document.querySelectorAll(".form-datagrid").forEach(function (grid) {',
        '  var tbody = grid.querySelector("tbody");',
        '  var tmpl = grid.querySelector(".dg-row-template");',
        '  var emptyRow = grid.querySelector(".dg-empty");',
        '  var addBtn = grid.querySelector(".dg-add");',
        '  var delBtn = grid.querySelector(".dg-del");',
        '  var checkAll = grid.querySelector(".dg-check-all");',
        '  var minRows = parseInt(grid.getAttribute("data-min"), 10) || 0;',
        '',
        '  function dataRows() {',
        '    return Array.prototype.filter.call(tbody.children, function (tr) {',
        '      return !tr.classList.contains("dg-empty");',
        '    });',
        '  }',
        '  // name 의 첫 번째 [..] (행 인덱스)를 행 위치로 재작성 — 삭제 후 연번 유지',
        '  function reindex() {',
        '    dataRows().forEach(function (tr, i) {',
        '      tr.querySelectorAll("[name]").forEach(function (f) {',
        '        f.name = f.name.replace(/\\[[^\\]]*\\]/, "[" + i + "]");',
        '      });',
        '    });',
        '  }',
        '  function syncEmpty() {',
        '    var has = dataRows().length > 0;',
        '    if (emptyRow) emptyRow.hidden = has;',
        '    if (checkAll) checkAll.disabled = !has;',
        '  }',
        '  function addRow() {',
        '    if (!tmpl) return;',
        '    tbody.insertBefore(tmpl.content.cloneNode(true), emptyRow || null);',
        '    reindex();',
        '    syncEmpty();',
        '  }',
        '  function delRows() {',
        '    var rows = dataRows();',
        '    var checked = rows.filter(function (tr) {',
        '      var c = tr.querySelector(".dg-row-select");',
        '      return c && c.checked;',
        '    });',
        '    var targets = checked.length ? checked : rows.slice(-1);',
        '    targets.forEach(function (tr) {',
        '      if (dataRows().length <= minRows) return;',
        '      tr.remove();',
        '    });',
        '    if (checkAll) checkAll.checked = false;',
        '    reindex();',
        '    syncEmpty();',
        '  }',
        '  if (addBtn) addBtn.addEventListener("click", addRow);',
        '  if (delBtn) delBtn.addEventListener("click", delRows);',
        '  if (checkAll) checkAll.addEventListener("change", function () {',
        '    dataRows().forEach(function (tr) {',
        '      var c = tr.querySelector(".dg-row-select");',
        '      if (c) c.checked = checkAll.checked;',
        '    });',
        '  });',
        '  syncEmpty();',
        '});'
      ]);
    }

    if (state && isMultiStep(state)) {
      js = js.concat([
        '',
        '// ── 멀티 스텝 이동 (슬라이드 전환 + 스텝별 검증 + 인디케이터 동기화) ──',
        'var stepEls = Array.prototype.slice.call(form.querySelectorAll(".form-step"));',
        'var stepPrev = form.querySelector(".step-prev");',
        'var stepNext = form.querySelector(".step-next");',
        'var currentStep = 0;',
        '',
        '// 현재 스텝 안의 필드만 검증해 인라인 에러 표시 (submit 검증과 동일 규칙)',
        'function validateStep(i) {',
        '  var scope = stepEls[i];',
        '  scope.querySelectorAll(".form-error").forEach(function (n) { n.remove(); });',
        '  scope.querySelectorAll("[aria-invalid]").forEach(function (n) { n.removeAttribute("aria-invalid"); });',
        '  var firstInvalid = null;',
        '  scope.querySelectorAll("input, select, textarea").forEach(function (field) {',
        '    if (field.validity.valid) return;',
        '    field.setAttribute("aria-invalid", "true");',
        '    var msg = document.createElement("p");',
        '    msg.className = "form-error";',
        '    msg.textContent = fieldErrorMessage(field);',
        '    (field.closest(".form-field") || form).appendChild(msg);',
        '    if (!firstInvalid) firstInvalid = field;',
        '  });',
        '  if (firstInvalid) firstInvalid.focus();',
        '  return !firstInvalid;',
        '}',
        '',
        'function updateStepIndicator() {',
        '  form.querySelectorAll(".step-indicator li").forEach(function (li, i) {',
        '    li.classList.toggle("active", i === currentStep);',
        '    li.classList.toggle("done", i < currentStep);',
        '    if (i === currentStep) li.setAttribute("aria-current", "step");',
        '    else li.removeAttribute("aria-current");',
        '  });',
        '  var fill = form.querySelector(".step-progress-fill");',
        '  if (fill) fill.style.width = (((currentStep + 1) / stepEls.length) * 100) + "%";',
        '  var text = form.querySelector(".step-progress-text");',
        '  if (text) {',
        '    text.textContent = (currentStep + 1) + " / " + stepEls.length + " 단계 — " +',
        '      (stepEls[currentStep].getAttribute("data-title") || "");',
        '  }',
        '}',
        '',
        'function goToStep(i) {',
        '  if (i < 0 || i >= stepEls.length || i === currentStep) return;',
        '  var dir = i > currentStep ? "step-fwd" : "step-back";',
        '  stepEls[currentStep].classList.remove("active", "step-fwd", "step-back");',
        '  currentStep = i;',
        '  var el = stepEls[i];',
        '  el.classList.remove("step-fwd", "step-back");',
        '  void el.offsetWidth; // 연속 이동 시 슬라이드 애니메이션 재시작',
        '  el.classList.add("active", dir);',
        '  stepPrev.hidden = currentStep === 0;',
        '  stepNext.hidden = currentStep === stepEls.length - 1;',
        '  updateStepIndicator();',
        '  var first = el.querySelector("input, select, textarea");',
        '  if (first) first.focus();',
        '}',
        '',
        '// 다음: 현재 스텝을 통과해야 이동 / 이전: 검증 없이 되돌아감 (입력값은 유지)',
        'stepNext.addEventListener("click", function () {',
        '  if (!validateStep(currentStep)) return;',
        '  goToStep(currentStep + 1);',
        '});',
        'stepPrev.addEventListener("click", function () { goToStep(currentStep - 1); });',
        '',
        '// submit 검증이 다른 스텝의 오류를 찾으면 해당 스텝으로 점프해 보여준다',
        '// (앞의 submit 리스너가 aria-invalid 를 먼저 표시한 뒤 실행된다)',
        'form.addEventListener("submit", function () {',
        '  var invalid = form.querySelector("[aria-invalid]");',
        '  if (!invalid) return;',
        '  var stepIdx = stepEls.indexOf(invalid.closest(".form-step"));',
        '  if (stepIdx > -1 && stepIdx !== currentStep) {',
        '    goToStep(stepIdx);',
        '    invalid.focus();',
        '  }',
        '});'
      ]);
    }

    return js.join('\n');
  }

  /* ── 단일 HTML 파일 (미리보기/다운로드 공용) ──────── */
  function genStandalone(state) {
    // "</script>" 문자열이 직접 등장하면 상위 문서 파서가 스크립트를 조기
    // 종료시키므로 분리해서 조합한다.
    var scriptClose = '</scr' + 'ipt>';
    return [
      '<!DOCTYPE html>',
      '<html lang="ko">',
      '<head>',
      '<meta charset="UTF-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
      '<title>생성된 폼</title>',
      '<style>',
      prefixCss(genCSS(state)),
      '</style>',
      '</head>',
      '<body>',
      prefixHtml(genHTML(state)),
      '<script>',
      prefixJs(genJS(state)),
      scriptClose,
      '</body>',
      '</html>'
    ].join('\n');
  }

  FE.codegen = {
    /* 내보내기용 (코드 보기·다운로드·미리보기) — 클래스에 프리픽스 적용 */
    genHTML: function (state) { return prefixHtml(genHTML(state)); },
    genCSS: function (state) { return prefixCss(genCSS(state)); },
    genJS: function (state) { return prefixJs(genJS(state)); },
    genStandalone: genStandalone,
    /* 에디터 캔버스용 — 원본 클래스 (편집 CSS·renderElementHTML 과 매칭) */
    genCanvasCSS: function (state) { return genCSS(state); },
    escapeHtml: escapeHtml,
    hasType: hasType,
    /* 캔버스가 내보내기와 동일한 마크업을 렌더하도록 공유 (WYSIWYG 보장, 프리픽스 없음) */
    renderElementHTML: function (el) { return renderElement(el, ''); }
  };
})();
