/* ============================================================
 * components.js — 컴포넌트 레지스트리
 * 각 컴포넌트의 기본 속성(defaults), 속성 패널 스키마(schema)를 정의.
 * 전역 네임스페이스 FormEditor 아래에 등록된다.
 * ============================================================ */
(function () {
  'use strict';

  window.FormEditor = window.FormEditor || {};

  /* 속성 패널 공통 필드 정의 */
  var F = {
    label:       { key: 'label',       label: '라벨',        kind: 'text' },
    name:        { key: 'name',        label: 'name 속성',   kind: 'text' },
    placeholder: { key: 'placeholder', label: 'placeholder', kind: 'text' },
    required:    { key: 'required',    label: '필수 입력',    kind: 'checkbox' },
    helpText:    { key: 'helpText',    label: '도움말 텍스트', kind: 'text' },
    options:     { key: 'options',     label: '옵션 목록',    kind: 'options' }
  };

  var registry = {

    /* ── 입력 계열 ─────────────────────────────── */
    text: {
      name: '텍스트 입력', icon: 'Aa', group: '입력',
      defaults: function () {
        return { label: '텍스트', name: '', placeholder: '', required: false, helpText: '' };
      },
      schema: [F.label, F.name, F.placeholder, F.required, F.helpText]
    },

    email: {
      name: '이메일', icon: '@', group: '입력',
      defaults: function () {
        return { label: '이메일', name: '', placeholder: 'example@domain.com', required: false, helpText: '' };
      },
      schema: [F.label, F.name, F.placeholder, F.required, F.helpText]
    },

    number: {
      name: '숫자', icon: '123', group: '입력',
      defaults: function () {
        return { label: '숫자', name: '', placeholder: '', required: false, helpText: '' };
      },
      schema: [F.label, F.name, F.placeholder, F.required, F.helpText]
    },

    password: {
      name: '비밀번호', icon: '••', group: '입력',
      defaults: function () {
        return { label: '비밀번호', name: '', placeholder: '', required: false, helpText: '' };
      },
      schema: [F.label, F.name, F.placeholder, F.required, F.helpText]
    },

    date: {
      name: '날짜', icon: '📅', group: '입력',
      defaults: function () {
        return { label: '날짜', name: '', required: false, helpText: '' };
      },
      schema: [F.label, F.name, F.required, F.helpText]
    },

    time: {
      name: '시간', icon: '🕐', group: '입력',
      defaults: function () {
        return { label: '시간', name: '', required: false, helpText: '' };
      },
      schema: [F.label, F.name, F.required, F.helpText]
    },

    tel: {
      name: '전화번호', icon: '☎', group: '입력',
      defaults: function () {
        return { label: '전화번호', name: '', placeholder: '010-0000-0000', required: false, helpText: '' };
      },
      schema: [F.label, F.name, F.placeholder, F.required, F.helpText]
    },

    url: {
      name: 'URL', icon: '🔗', group: '입력',
      defaults: function () {
        return { label: '웹사이트 주소', name: '', placeholder: 'https://', required: false, helpText: '' };
      },
      schema: [F.label, F.name, F.placeholder, F.required, F.helpText]
    },

    range: {
      name: '범위 슬라이더', icon: '⟷', group: '입력',
      defaults: function () {
        return { label: '값 선택', name: '', min: 0, max: 100, step: 1, helpText: '' };
      },
      schema: [
        F.label, F.name,
        { key: 'min',  label: '최솟값', kind: 'text' },
        { key: 'max',  label: '최댓값', kind: 'text' },
        { key: 'step', label: '간격(step)', kind: 'text' },
        F.helpText
      ]
    },

    color: {
      name: '색상', icon: '🎨', group: '입력',
      defaults: function () {
        return { label: '색상 선택', name: '', helpText: '' };
      },
      schema: [F.label, F.name, F.helpText]
    },

    file: {
      name: '파일 첨부', icon: '📎', group: '입력',
      defaults: function () {
        return { label: '파일 첨부', name: '', required: false, helpText: '' };
      },
      schema: [F.label, F.name, F.required, F.helpText]
    },

    /* ── 다중/선택 계열 ─────────────────────────── */
    textarea: {
      name: '텍스트 영역', icon: '¶', group: '선택',
      defaults: function () {
        return { label: '내용', name: '', placeholder: '', rows: 4, required: false, helpText: '' };
      },
      schema: [
        F.label, F.name, F.placeholder,
        { key: 'rows', label: '줄 수', kind: 'select',
          options: [
            { value: 2, label: '2줄' }, { value: 4, label: '4줄' },
            { value: 6, label: '6줄' }, { value: 8, label: '8줄' }
          ] },
        F.required, F.helpText
      ]
    },

    select: {
      name: '셀렉트 박스', icon: '▾', group: '선택',
      defaults: function () {
        return { label: '항목 선택', name: '', placeholder: '선택하세요',
                 options: ['옵션 1', '옵션 2', '옵션 3'], required: false, helpText: '' };
      },
      schema: [
        F.label, F.name,
        { key: 'placeholder', label: '기본 안내 문구', kind: 'text' },
        F.options, F.required, F.helpText
      ]
    },

    'checkbox-group': {
      name: '체크박스 그룹', icon: '☑', group: '선택',
      defaults: function () {
        return { label: '해당 항목 선택', name: '',
                 options: ['옵션 1', '옵션 2'], required: false, inline: false, helpText: '' };
      },
      schema: [
        { key: 'label', label: '그룹 제목 (legend)', kind: 'text' },
        F.name, F.options,
        { key: 'required', label: '필수 (최소 1개 선택)', kind: 'checkbox' },
        { key: 'inline', label: '옵션 가로 배치', kind: 'checkbox' },
        F.helpText
      ]
    },

    'radio-group': {
      name: '라디오 그룹', icon: '◉', group: '선택',
      defaults: function () {
        return { label: '하나를 선택', name: '',
                 options: ['옵션 1', '옵션 2'], required: false, inline: false, helpText: '' };
      },
      schema: [
        { key: 'label', label: '그룹 제목 (legend)', kind: 'text' },
        F.name, F.options, F.required,
        { key: 'inline', label: '옵션 가로 배치', kind: 'checkbox' },
        F.helpText
      ]
    },

    switch: {
      name: '토글 스위치', icon: '⭘', group: '선택',
      defaults: function () {
        return { label: '알림 받기', name: '', defaultOn: false, helpText: '' };
      },
      schema: [
        F.label, F.name,
        { key: 'defaultOn', label: '기본 켜짐', kind: 'checkbox' },
        F.helpText
      ]
    },

    rating: {
      name: '별점', icon: '★', group: '선택',
      defaults: function () {
        return { label: '만족도', name: '', max: 5, defaultValue: '', required: false, helpText: '' };
      },
      schema: [
        { key: 'label', label: '그룹 제목 (legend)', kind: 'text' },
        F.name,
        { key: 'max', label: '최대 점수', kind: 'select',
          options: [
            { value: 3,  label: '3점 만점' },
            { value: 5,  label: '5점 만점 (기본)' },
            { value: 7,  label: '7점 만점' },
            { value: 10, label: '10점 만점' }
          ] },
        { key: 'defaultValue', label: '기본 선택 점수 (빈값=없음)', kind: 'text' },
        F.required, F.helpText
      ]
    },

    /* ── 콘텐츠 ─────────────────────────────────── */
    accordion: {
      name: '아코디언', icon: '▤', group: '콘텐츠',
      defaults: function () {
        return {
          items: [
            { title: '항목 1', content: '내용을 입력하세요.' },
            { title: '항목 2', content: '내용을 입력하세요.' }
          ],
          firstOpen: true,
          exclusive: false,
          variant: 'box'
        };
      },
      schema: [
        { key: 'items', label: '항목 목록', kind: 'items' },
        { key: 'variant', label: '스타일 템플릿', kind: 'select',
          options: [
            { value: 'box',    label: '박스 (기본)' },
            { value: 'filled', label: '채움 헤더' },
            { value: 'line',   label: '라인 (미니멀)' },
            { value: 'card',   label: '분리 카드' }
          ] },
        { key: 'firstOpen', label: '첫 항목 펼침', kind: 'checkbox' },
        { key: 'exclusive', label: '한 번에 하나만 열기', kind: 'checkbox' }
      ]
    },

    tabs: {
      name: '탭', icon: '⧉', group: '콘텐츠',
      defaults: function () {
        return {
          items: [
            { title: '탭 1', content: '첫 번째 탭 내용입니다.' },
            { title: '탭 2', content: '두 번째 탭 내용입니다.' }
          ],
          variant: 'underline'
        };
      },
      schema: [
        { key: 'items', label: '탭 목록', kind: 'items' },
        { key: 'variant', label: '스타일 템플릿', kind: 'select',
          options: [
            { value: 'underline', label: '밑줄 (기본)' },
            { value: 'pill',      label: '알약형' },
            { value: 'boxed',     label: '박스형' },
            { value: 'segment',   label: '세그먼트' }
          ] }
      ]
    },

    datagrid: {
      name: '반복 테이블', icon: '▦', group: '콘텐츠',
      defaults: function () {
        return {
          name: '',
          columns: [
            { key: 'sel',  label: '선택',     type: 'checkbox' },
            { key: 'col1', label: '항목',     type: 'text' },
            { key: 'col2', label: '상세설명', type: 'text' }
          ],
          rowControls: true,
          initialRows: '1',
          minRows: '0',
          addLabel: '＋ 추가',
          deleteLabel: '− 삭제',
          emptyText: '등록된 행이 없습니다.'
        };
      },
      schema: [
        { key: 'name', label: 'name 접두사', kind: 'text' },
        { key: 'columns', label: '컬럼 정의', kind: 'columns' },
        { key: 'rowControls', label: '행 추가/삭제 (선택 체크박스 + 버튼)', kind: 'checkbox' },
        { key: 'initialRows', label: '초기 행 수', kind: 'select',
          options: [
            { value: '0', label: '0 (빈 상태로 시작)' }, { value: '1', label: '1' },
            { value: '2', label: '2' }, { value: '3', label: '3' }
          ] },
        { key: 'minRows', label: '최소 유지 행 수', kind: 'select',
          options: [ { value: '0', label: '0' }, { value: '1', label: '1' } ] },
        { key: 'addLabel', label: '추가 버튼 텍스트', kind: 'text' },
        { key: 'deleteLabel', label: '삭제 버튼 텍스트', kind: 'text' },
        { key: 'emptyText', label: '빈 상태 문구', kind: 'text' }
      ]
    },

    image: {
      name: '이미지', icon: '🖼', group: '콘텐츠',
      defaults: function () {
        return {
          src: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='600' height='160'%3E%3Crect width='100%25' height='100%25' fill='%23e5e7eb'/%3E%3Ctext x='50%25' y='50%25' fill='%239ca3af' font-family='sans-serif' font-size='16' text-anchor='middle' dominant-baseline='middle'%3EIMAGE%3C/text%3E%3C/svg%3E",
          alt: '',
          maxWidth: ''
        };
      },
      schema: [
        { key: 'src', label: '이미지 주소 (URL)', kind: 'text' },
        { key: 'alt', label: '대체 텍스트 (alt)', kind: 'text' },
        { key: 'maxWidth', label: '최대 너비 (px, 빈값=100%)', kind: 'text' }
      ]
    },

    spacer: {
      name: '여백', icon: '␣', group: '콘텐츠',
      defaults: function () {
        return { height: '24' };
      },
      schema: [
        { key: 'height', label: '높이', kind: 'select',
          options: [
            { value: '8',  label: '8px' },  { value: '16', label: '16px' },
            { value: '24', label: '24px' }, { value: '32', label: '32px' },
            { value: '48', label: '48px' }, { value: '64', label: '64px' }
          ] }
      ]
    },

    html: {
      name: 'HTML 블록', icon: '</>', group: '콘텐츠',
      warn: '입력한 HTML 이 이스케이프 없이 그대로 삽입됩니다. 신뢰할 수 있는 코드만 사용하세요.',
      defaults: function () {
        return { code: '<p style="color:#6b7280">여기에 HTML 코드를 입력하세요.</p>' };
      },
      schema: [
        { key: 'code', label: 'HTML 코드', kind: 'textarea' }
      ]
    },

    /* ── 기타 ──────────────────────────────────── */
    button: {
      name: '버튼', icon: '⏎', group: '기타',
      defaults: function () {
        return { text: '제출하기', btnType: 'submit' };
      },
      schema: [
        { key: 'text', label: '버튼 텍스트', kind: 'text' },
        { key: 'btnType', label: '버튼 타입', kind: 'select',
          options: [
            { value: 'submit', label: 'submit (제출)' },
            { value: 'button', label: 'button (일반)' },
            { value: 'reset',  label: 'reset (초기화)' }
          ] }
      ]
    },

    heading: {
      name: '제목', icon: 'H', group: '기타',
      defaults: function () {
        return { text: '섹션 제목', level: 'h2' };
      },
      schema: [
        { key: 'text', label: '제목 텍스트', kind: 'text' },
        { key: 'level', label: '크기', kind: 'select',
          options: [
            { value: 'h1', label: 'H1 (가장 큼)' }, { value: 'h2', label: 'H2' },
            { value: 'h3', label: 'H3' },           { value: 'h4', label: 'H4' }
          ] }
      ]
    },

    paragraph: {
      name: '문단', icon: '☰', group: '기타',
      defaults: function () {
        return { text: '설명 문구를 입력하세요.' };
      },
      schema: [
        { key: 'text', label: '문단 내용', kind: 'textarea' }
      ]
    },

    divider: {
      name: '구분선', icon: '—', group: '기타',
      defaults: function () { return {}; },
      schema: []
    }
  };

  /* 팔레트에 표시할 순서 (같은 그룹은 연속 배치) */
  var paletteOrder = [
    'text', 'email', 'number', 'password', 'date', 'time', 'tel', 'url',
    'range', 'color', 'file',
    'textarea', 'select', 'checkbox-group', 'radio-group', 'switch', 'rating',
    'accordion', 'tabs', 'datagrid', 'image', 'spacer', 'html',
    'button', 'heading', 'paragraph', 'divider'
  ];

  /* ── 입력 계열 공통 속성 (기본값·비활성화) ──────────
   * file 은 브라우저가 value 지정을 금지하므로 제외,
   * switch 는 고유 defaultOn 사용. */
  var inputCommon = {
    types: ['text', 'email', 'number', 'password', 'date', 'time', 'tel', 'url',
            'color', 'textarea', 'select', 'range'],
    defaults: function () {
      return { defaultValue: '', disabled: false };
    },
    schema: [
      { key: 'defaultValue', label: '기본값', kind: 'text' },
      { key: 'disabled', label: '비활성화 (disabled)', kind: 'checkbox' }
    ]
  };

  /* ── 검증 규칙 속성 (타입별) ──────────────────────
   * 텍스트 계열: 글자수(minlength/maxlength) + 패턴(pattern)
   *   — textarea 는 pattern 속성을 지원하지 않으므로 글자수만,
   * 숫자: 범위(min/max)·간격(step).
   * 빈값 속성은 생성 HTML 에 출력하지 않는다 (codegen.validationAttrs). */
  var validationCommon = {
    lengthTypes: ['text', 'email', 'password', 'tel', 'url', 'textarea'],
    patternTypes: ['text', 'email', 'password', 'tel', 'url'],
    numberTypes: ['number'],
    lengthDefaults: function () {
      return { minLength: '', maxLength: '' };
    },
    patternDefaults: function () {
      return { pattern: '', patternMessage: '' };
    },
    numberDefaults: function () {
      return { min: '', max: '', step: '' };
    },
    lengthSchema: [
      { key: 'minLength', label: '최소 글자수 (minlength)', kind: 'text' },
      { key: 'maxLength', label: '최대 글자수 (maxlength)', kind: 'text' }
    ],
    patternSchema: [
      { key: 'pattern',        label: '패턴 (정규식, pattern)', kind: 'text' },
      { key: 'patternMessage', label: '패턴 불일치 오류 메시지', kind: 'text' }
    ],
    numberSchema: [
      { key: 'min',  label: '최솟값 (min)',  kind: 'text' },
      { key: 'max',  label: '최댓값 (max)',  kind: 'text' },
      { key: 'step', label: '간격 (step)',   kind: 'text' }
    ]
  };

  /* 타입에 노출할 검증 규칙 스키마 (지원하지 않는 타입은 빈 배열) */
  function validationSchemaFor(type) {
    var fields = [];
    if (validationCommon.lengthTypes.indexOf(type) > -1) fields = fields.concat(validationCommon.lengthSchema);
    if (validationCommon.patternTypes.indexOf(type) > -1) fields = fields.concat(validationCommon.patternSchema);
    if (validationCommon.numberTypes.indexOf(type) > -1) fields = fields.concat(validationCommon.numberSchema);
    return fields;
  }

  /* ── 공통 속성 (모든 컴포넌트의 속성 패널 하단에 표시) ── */
  function commonDefaults() {
    return { align: '', marginBottom: '', customClass: '' };
  }

  var commonSchema = [
    { key: 'align', label: '정렬', kind: 'select',
      options: [
        { value: '',       label: '기본' },
        { value: 'left',   label: '왼쪽' },
        { value: 'center', label: '가운데' },
        { value: 'right',  label: '오른쪽' }
      ] },
    { key: 'marginBottom', label: '하단 여백', kind: 'select',
      options: [
        { value: '',   label: '기본' },
        { value: '0',  label: '0px' },
        { value: '8',  label: '8px' },
        { value: '16', label: '16px' },
        { value: '24', label: '24px' },
        { value: '32', label: '32px' },
        { value: '48', label: '48px' }
      ] },
    { key: 'customClass', label: '커스텀 CSS 클래스', kind: 'text' }
  ];

  /* ── 스타일 템플릿 옵션 ─────────────────────────── */
  var styleOptions = {
    sizes: [
      { value: 'sm', label: '소' },
      { value: 'md', label: '중 (기본)' },
      { value: 'lg', label: '대' }
    ],
    themes: [
      { value: 'basic',     label: '기본' },
      { value: 'round',     label: '라운드' },
      { value: 'underline', label: '언더라인' },
      { value: 'square',    label: '각진' },
      { value: 'filled',    label: '소프트' },
      { value: 'shadow',    label: '섀도우' },
      { value: 'dark',      label: '다크' }
    ],
    labelPositions: [
      { value: 'top',  label: '위 (기본)' },
      { value: 'side', label: '왼쪽 (나란히)' }
    ],
    labelWidths: [
      { value: '70',  label: '70px (좁게)' },
      { value: '90',  label: '90px (기본)' },
      { value: '110', label: '110px' },
      { value: '140', label: '140px (넓게)' }
    ]
  };

  /* 행 레이아웃 프리셋: 각 항목은 열 너비 분수의 배열 */
  var rowLayouts = [
    { label: '1열',       cols: ['1'] },
    { label: '2열 균등',   cols: ['1/2', '1/2'] },
    { label: '3열 균등',   cols: ['1/3', '1/3', '1/3'] },
    { label: '4열 균등',   cols: ['1/4', '1/4', '1/4', '1/4'] },
    { label: '1/3 + 2/3', cols: ['1/3', '2/3'] },
    { label: '2/3 + 1/3', cols: ['2/3', '1/3'] }
  ];

  /* 분수 문자열 → 퍼센트 문자열 (임의 분수 'a/b' 지원 — 커스텀 레이아웃용) */
  function fractionToPercent(fr) {
    if (fr === '1') return '100%';
    var m = /^(\d+)\/(\d+)$/.exec(String(fr));
    if (m) {
      var v = (parseInt(m[1], 10) / parseInt(m[2], 10)) * 100;
      return (Math.round(v * 10000) / 10000) + '%';
    }
    return '100%';
  }

  window.FormEditor.registry = registry;
  window.FormEditor.paletteOrder = paletteOrder;
  window.FormEditor.rowLayouts = rowLayouts;
  window.FormEditor.fractionToPercent = fractionToPercent;
  window.FormEditor.commonDefaults = commonDefaults;
  window.FormEditor.commonSchema = commonSchema;
  window.FormEditor.styleOptions = styleOptions;
  window.FormEditor.inputCommon = inputCommon;
  window.FormEditor.validationCommon = validationCommon;
  window.FormEditor.validationSchemaFor = validationSchemaFor;
})();
