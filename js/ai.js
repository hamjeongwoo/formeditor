/* ============================================================
 * ai.js — AI 폼 생성 (프롬프트 · 스크린샷 → 폼 정의)
 * Anthropic Messages API 를 브라우저에서 직접 호출한다.
 * API 키는 사용자가 입력해 localStorage 에만 보관되며 서버로 보내지 않는다.
 *
 * 모델 출력은 build_form 도구 호출로 받아, 마크다운/설명 문장이 섞이는 것을
 * 원천 차단하고 파싱 없이 JSON 객체를 그대로 얻는다.
 * ============================================================ */
(function () {
  'use strict';

  var FE = window.FormEditor;
  var api = FE.api;

  var API_URL = 'https://api.anthropic.com/v1/messages';
  var API_VERSION = '2023-06-01';
  var MODEL = 'claude-opus-5';
  var MAX_TOKENS = 16000;

  var KEY_STORAGE = 'formeditor-anthropic-key-v1';

  var MAX_IMAGES = 4;
  var MAX_EDGE = 2000;   /* 긴 변 최대 픽셀 — 초과하면 캔버스로 축소해 전송량을 줄인다 */
  var ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

  /* 첨부 이미지: { name, mediaType, data(base64, 접두사 없음) } */
  var attached = [];
  var busy = false;
  var elapsedTimer = null;

  /* ── DOM 참조 (init 에서 채움) ─────────────────── */
  var keyInput, keyToggle, promptInput, dropZone, fileInput, thumbsEl,
      contextCheck, statusEl, genBtn;

  /* ── API 키 ───────────────────────────────────── */
  function loadKey() {
    try { return localStorage.getItem(KEY_STORAGE) || ''; } catch (e) { return ''; }
  }

  function saveKey(value) {
    try {
      if (value) localStorage.setItem(KEY_STORAGE, value);
      else localStorage.removeItem(KEY_STORAGE);
    } catch (e) { /* 저장 불가 환경은 조용히 무시 — 이번 세션에서만 사용 */ }
  }

  /* ── 컴포넌트 레퍼런스 ─────────────────────────────
   * 레지스트리에서 실시간 생성 — components.js 에 타입이 추가돼도
   * 프롬프트가 저절로 따라가므로 두 곳을 손으로 맞출 필요가 없다. */
  function componentReference() {
    return FE.paletteOrder.map(function (type) {
      var def = FE.registry[type];
      return '- "' + type + '" (' + def.name + ') 고유 props: ' + JSON.stringify(def.defaults());
    }).join('\n');
  }

  function buildSystemPrompt() {
    return [
      '당신은 "폼 에디터"의 폼 정의 생성기입니다.',
      '사용자의 설명과 첨부된 화면 스크린샷을 읽고, 에디터가 그대로 불러올 수 있는 폼 정의를 만들어',
      'build_form 도구를 호출하세요. 반드시 도구를 호출해야 하며, 도구 호출 외의 설명 문장은 쓰지 마세요.',
      '',
      '## 구조',
      'steps: 단계 배열. 일반 폼이면 1개, "다음 단계"로 나뉜 마법사 폼이면 여러 개.',
      '  step = { "title": "1단계", "rows": [ 행 | 섹션그룹, ... ] }',
      '',
      '행 = { "cols": [ { "width": "1/2", "elements": [요소, ...] }, ... ] }',
      '  - width 는 "1"(한 열) 또는 "a/b" 분수 문자열. 한 행의 width 합은 정확히 1 이어야 합니다.',
      '  - 사용 가능 조합: ["1"] ["1/2","1/2"] ["1/3","1/3","1/3"] ["1/4","1/4","1/4","1/4"] ["1/3","2/3"] ["2/3","1/3"]',
      '  - 빈 열이 필요하면 elements 를 [] 로 둡니다.',
      '',
      '요소 = { "type": "<아래 목록의 타입>", "props": { ... } }',
      '',
      '섹션그룹 = { "kind": "group", "label": "기본정보", "variant": "table",',
      '            "labelWidth": "140", "labelAlign": "center", "rows": [행, ...] }',
      '  - 왼쪽에 항목명 셀, 오른쪽에 입력이 오는 표 형태의 양식(사내 신청서·관공서 서식)에 사용합니다.',
      '  - variant: "table"(테두리 표) | "card"(여백형 카드), labelWidth: "110"|"140"|"170"|"200",',
      '    labelAlign: "center"|"top"',
      '  - 그룹 안에는 일반 행만 넣을 수 있습니다. 그룹을 중첩하지 마세요.',
      '',
      '## 컴포넌트 타입과 고유 props',
      componentReference(),
      '',
      '## 모든 요소의 공통 props (필요할 때만 지정, 생략하면 기본값)',
      '- align: "" | "left" | "center" | "right"',
      '- marginBottom: "" | "0" | "8" | "16" | "24" | "32" | "48"',
      '- customClass: 문자열',
      '입력 계열(text, email, number, password, date, time, tel, url, color, textarea, select, range) 추가 공통:',
      '- defaultValue: 문자열, disabled: 불리언',
      '검증 props — text/email/password/tel/url/textarea: minLength, maxLength (문자열),',
      'text/email/password/tel/url: pattern(정규식 문자열), patternMessage,',
      'number: min, max, step (문자열)',
      '',
      '## 값 형식 주의',
      '- select / checkbox-group / radio-group 의 options 는 문자열 배열입니다. 예: ["서울","부산"]',
      '- accordion / tabs 의 items 는 [{ "title": "...", "content": "..." }] 배열입니다.',
      '- datagrid 의 columns 는 [{ "key": "col1", "label": "항목", "type": "text" }] 배열이고,',
      '  type 은 "text" | "number" | "date" | "select" | "checkbox" 입니다.',
      '  type 이 "select" 면 그 컬럼에 options 문자열 배열을 함께 넣습니다.',
      '  type 이 "checkbox" 인 컬럼은 행 선택용이며 맨 앞에 한 개만 둡니다.',
      '- image 의 src 는 실제 URL 을 모르면 생략하세요 (기본 플레이스홀더가 들어갑니다). URL 을 지어내지 마세요.',
      '- html 타입은 다른 컴포넌트로 표현할 수 없을 때만 사용합니다.',
      '',
      '## style (폼 전체 스타일, 선택)',
      '{ "size": "sm"|"md"|"lg", "theme": "basic"|"round"|"underline"|"square"|"filled"|"shadow"|"dark",',
      '  "labelPos": "top"|"side", "labelWidth": "70"|"90"|"110"|"140" }',
      '- labelPos 가 "side" 면 라벨이 입력 왼쪽에 나란히 붙습니다. 표 형태 양식에 어울립니다.',
      '',
      '## formSettings (선택)',
      '{ "action": "", "method": "", "maxWidth": "", "gap": "", "stepIndicator": "steps"|"bar" }',
      '',
      '## 작성 규칙',
      '1. 스크린샷이 있으면 거기 보이는 라벨·문구·순서·열 배치를 그대로 옮깁니다. 임의로 바꾸지 마세요.',
      '2. 라벨과 안내 문구는 입력에 쓰인 언어를 그대로 씁니다 (한국어 화면이면 한국어).',
      '3. name 은 영문 소문자 snake_case 로 짓고 폼 안에서 중복되지 않게 합니다. 예: user_name, phone_number',
      '4. 값이 정해진 선택형(성별·지역·분류 등)은 text 대신 select 나 radio-group 을 씁니다.',
      '5. 이메일·전화·날짜·숫자는 text 대신 전용 타입(email, tel, date, number)을 씁니다.',
      '6. 폼 맨 아래에 제출 버튼 행을 둡니다: { "type": "button", "props": { "text": "제출하기", "btnType": "submit" } }',
      '7. 화면에 제목이 있으면 heading 요소로 맨 위에 넣습니다.',
      '8. 필수 표시(*, "필수")가 보이는 항목은 props.required 를 true 로 합니다.',
      '9. 확실하지 않은 props 는 넣지 말고 생략하세요. 기본값이 적용됩니다.'
    ].join('\n');
  }

  /* build_form 도구 — rows 내부는 느슨한 object 로 두고 세부 규칙은 시스템 프롬프트가 담당한다.
   * (엄격 스키마로 묶으면 타입마다 다른 props 를 표현할 수 없다) */
  var FORM_TOOL = {
    name: 'build_form',
    description: '폼 에디터가 그대로 불러올 수 있는 폼 정의를 반환한다.',
    input_schema: {
      type: 'object',
      properties: {
        steps: {
          type: 'array',
          description: '폼 단계 목록. 단일 폼이면 항목 1개.',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string', description: '단계 제목' },
              rows: { type: 'array', items: { type: 'object' }, description: '행 또는 섹션그룹 목록' }
            },
            required: ['title', 'rows']
          }
        },
        style: { type: 'object', description: '폼 전체 스타일 (선택)' },
        formSettings: { type: 'object', description: '폼 설정 (선택)' }
      },
      required: ['steps']
    }
  };

  /* ── 이미지 첨부 ───────────────────────────────── */

  /* 긴 변이 MAX_EDGE 를 넘으면 캔버스로 축소. 그 외에는 원본 바이트를 그대로 쓴다
   * (스크린샷 재인코딩은 글자를 뭉개므로 필요할 때만 수행) */
  function prepareImage(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error(file.name + ' 을(를) 읽을 수 없습니다')); };
      reader.onload = function () {
        var dataUrl = String(reader.result);
        var img = new Image();
        img.onerror = function () { reject(new Error(file.name + ' 은(는) 올바른 이미지가 아닙니다')); };
        img.onload = function () {
          var long = Math.max(img.width, img.height);
          if (long <= MAX_EDGE) {
            resolve({
              name: file.name,
              mediaType: file.type,
              data: dataUrl.slice(dataUrl.indexOf(',') + 1)
            });
            return;
          }
          var scale = MAX_EDGE / long;
          var canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          /* PNG 로 재인코딩 — 스크린샷의 글자 경계를 보존한다 */
          var resized = canvas.toDataURL('image/png');
          resolve({
            name: file.name,
            mediaType: 'image/png',
            data: resized.slice(resized.indexOf(',') + 1)
          });
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  function addFiles(files) {
    var list = [];
    for (var i = 0; i < files.length; i++) list.push(files[i]);

    var accepted = list.filter(function (f) { return ALLOWED_TYPES.indexOf(f.type) > -1; });
    if (accepted.length < list.length) {
      setStatus('PNG · JPEG · GIF · WebP 이미지만 첨부할 수 있습니다', 'warn');
    }
    if (!accepted.length) return;

    var room = MAX_IMAGES - attached.length;
    if (room <= 0) {
      setStatus('이미지는 최대 ' + MAX_IMAGES + '장까지 첨부할 수 있습니다', 'warn');
      return;
    }
    if (accepted.length > room) {
      accepted = accepted.slice(0, room);
      setStatus('이미지는 최대 ' + MAX_IMAGES + '장까지 첨부할 수 있습니다', 'warn');
    }

    Promise.all(accepted.map(prepareImage)).then(function (prepared) {
      attached = attached.concat(prepared);
      renderThumbs();
    }, function (err) {
      setStatus(err.message, 'error');
    });
  }

  function renderThumbs() {
    thumbsEl.innerHTML = '';
    attached.forEach(function (img, i) {
      var card = document.createElement('div');
      card.className = 'ai-thumb';

      var preview = document.createElement('img');
      preview.src = 'data:' + img.mediaType + ';base64,' + img.data;
      preview.alt = img.name;
      card.appendChild(preview);

      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'ai-thumb-del';
      del.textContent = '✕';
      del.title = '첨부 삭제';
      del.addEventListener('click', function () {
        attached.splice(i, 1);
        renderThumbs();
      });
      card.appendChild(del);

      thumbsEl.appendChild(card);
    });
    thumbsEl.hidden = attached.length === 0;
  }

  /* ── 상태 표시 ─────────────────────────────────── */
  function setStatus(msg, kind) {
    statusEl.textContent = msg || '';
    statusEl.className = 'ai-status' + (kind ? ' is-' + kind : '');
    statusEl.hidden = !msg;
  }

  function setBusy(on) {
    busy = on;
    genBtn.disabled = on;
    genBtn.textContent = on ? '생성 중…' : '폼 생성';
    clearInterval(elapsedTimer);
    if (on) {
      var started = Date.now();
      setStatus('AI 가 폼을 만들고 있습니다… (0초)', 'busy');
      elapsedTimer = setInterval(function () {
        var sec = Math.round((Date.now() - started) / 1000);
        setStatus('AI 가 폼을 만들고 있습니다… (' + sec + '초)', 'busy');
      }, 1000);
    }
  }

  /* ── API 호출 ─────────────────────────────────── */
  function buildContent(prompt) {
    var content = [];
    attached.forEach(function (img) {
      content.push({
        type: 'image',
        source: { type: 'base64', media_type: img.mediaType, data: img.data }
      });
    });

    var text = prompt;
    if (contextCheck.checked) {
      text += '\n\n[현재 편집 중인 폼 정의 — 이 내용을 바탕으로 수정한 전체 폼을 반환하세요]\n'
            + JSON.stringify(api.getDefinition());
    }
    content.push({ type: 'text', text: text });
    return content;
  }

  function requestForm(apiKey, prompt) {
    return fetch(API_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': API_VERSION,
        /* 브라우저에서 직접 호출하려면 필요 — 키가 이 브라우저에 노출됨을 인지한다는 선언 */
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: buildSystemPrompt(),
        tools: [FORM_TOOL],
        messages: [{ role: 'user', content: buildContent(prompt) }]
      })
    }).then(function (res) {
      return res.json().then(function (body) {
        if (!res.ok) throw new Error(apiErrorMessage(res.status, body));
        return body;
      }, function () {
        throw new Error('서버 응답을 해석할 수 없습니다 (HTTP ' + res.status + ')');
      });
    });
  }

  function apiErrorMessage(status, body) {
    var detail = (body && body.error && body.error.message) ? body.error.message : '';
    if (status === 401) return 'API 키가 올바르지 않습니다. 키를 다시 확인해 주세요.';
    if (status === 403) return '이 API 키에는 권한이 없습니다. ' + detail;
    if (status === 429) return '요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.';
    if (status === 413) return '첨부 이미지가 너무 큽니다. 장수를 줄이거나 더 작은 이미지를 사용하세요.';
    if (status >= 500) return 'Anthropic 서버가 혼잡합니다. 잠시 후 다시 시도해 주세요.';
    return '요청이 거부되었습니다 (HTTP ' + status + ')' + (detail ? ' — ' + detail : '');
  }

  /* 응답에서 폼 정의 추출 — 도구 호출이 정상 경로,
   * 모델이 텍스트로 답한 경우를 대비해 JSON 블록도 한 번 시도한다 */
  function extractDefinition(body) {
    if (body.stop_reason === 'refusal') {
      throw new Error('요청이 안전 정책으로 거부되었습니다. 내용을 바꿔 다시 시도해 주세요.');
    }

    var blocks = Array.isArray(body.content) ? body.content : [];
    for (var i = 0; i < blocks.length; i++) {
      if (blocks[i].type === 'tool_use' && blocks[i].name === FORM_TOOL.name) return blocks[i].input;
    }

    var text = blocks.filter(function (b) { return b.type === 'text'; })
                     .map(function (b) { return b.text; }).join('\n');
    var start = text.indexOf('{');
    var end = text.lastIndexOf('}');
    if (start > -1 && end > start) {
      try { return JSON.parse(text.slice(start, end + 1)); } catch (e) { /* 아래 오류로 */ }
    }

    if (body.stop_reason === 'max_tokens') {
      throw new Error('폼이 너무 커서 응답이 잘렸습니다. 단계를 나누거나 범위를 좁혀 다시 시도해 주세요.');
    }
    throw new Error('AI 응답에서 폼 정의를 찾지 못했습니다. 다시 시도해 주세요.');
  }

  function generate() {
    if (busy) return;

    var apiKey = keyInput.value.trim();
    var prompt = promptInput.value.trim();

    if (!apiKey) {
      setStatus('먼저 Anthropic API 키를 입력해 주세요', 'error');
      keyInput.focus();
      return;
    }
    if (!prompt && !attached.length) {
      setStatus('만들고 싶은 폼을 설명하거나 화면 스크린샷을 첨부해 주세요', 'error');
      promptInput.focus();
      return;
    }

    saveKey(apiKey);
    setBusy(true);

    requestForm(apiKey, prompt || '첨부한 화면과 동일한 폼을 만들어 주세요.')
      .then(extractDefinition)
      .then(function (definition) {
        if (!api.applyDefinition(definition)) {
          throw new Error('AI 가 만든 폼 정의의 형식이 올바르지 않습니다. 다시 시도해 주세요.');
        }
        setBusy(false);
        setStatus('', '');
        api.closeModal('ai-modal');
        api.toast('AI 가 만든 폼을 캔버스에 적용했습니다 — 되돌리기: Ctrl+Z');
      })
      .catch(function (err) {
        setBusy(false);
        /* fetch 자체가 실패하면 TypeError — 네트워크 차단이나 file:// 로 연 경우 */
        var msg = (err instanceof TypeError)
          ? 'API 에 연결하지 못했습니다. 인터넷 연결을 확인하고, 파일을 직접 연 상태(file://)라면 로컬 서버로 실행해 주세요.'
          : err.message;
        setStatus(msg, 'error');
      });
  }

  /* ── 초기화 ───────────────────────────────────── */
  function init() {
    keyInput = document.getElementById('ai-key');
    keyToggle = document.getElementById('ai-key-toggle');
    promptInput = document.getElementById('ai-prompt');
    dropZone = document.getElementById('ai-drop');
    fileInput = document.getElementById('ai-file-input');
    thumbsEl = document.getElementById('ai-thumbs');
    contextCheck = document.getElementById('ai-use-current');
    statusEl = document.getElementById('ai-status');
    genBtn = document.getElementById('ai-generate');

    keyInput.value = loadKey();

    document.getElementById('btn-ai').addEventListener('click', function () {
      setStatus('', '');
      api.openModal('ai-modal');
      (keyInput.value ? promptInput : keyInput).focus();
    });

    keyToggle.addEventListener('click', function () {
      var shown = keyInput.type === 'text';
      keyInput.type = shown ? 'password' : 'text';
      keyToggle.textContent = shown ? '표시' : '가리기';
    });

    genBtn.addEventListener('click', generate);

    /* Ctrl+Enter 로 바로 생성 */
    promptInput.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        generate();
      }
    });

    /* 첨부 — 클릭 / 드래그앤드랍 / 붙여넣기 */
    dropZone.addEventListener('click', function () { fileInput.click(); });
    dropZone.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
    });
    fileInput.addEventListener('change', function () {
      addFiles(fileInput.files);
      fileInput.value = ''; /* 같은 파일을 다시 골라도 change 가 발생하도록 초기화 */
    });

    ['dragenter', 'dragover'].forEach(function (type) {
      dropZone.addEventListener(type, function (e) {
        e.preventDefault();
        dropZone.classList.add('is-over');
      });
    });
    ['dragleave', 'drop'].forEach(function (type) {
      dropZone.addEventListener(type, function (e) {
        e.preventDefault();
        dropZone.classList.remove('is-over');
      });
    });
    dropZone.addEventListener('drop', function (e) {
      if (e.dataTransfer && e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
    });

    /* 모달이 열려 있을 때만 클립보드 이미지를 첨부로 받는다 (스크린샷 붙여넣기) */
    document.addEventListener('paste', function (e) {
      var modal = document.getElementById('ai-modal');
      if (modal.hidden || !e.clipboardData) return;
      var files = [];
      for (var i = 0; i < e.clipboardData.items.length; i++) {
        var item = e.clipboardData.items[i];
        if (item.kind === 'file') {
          var file = item.getAsFile();
          if (file) files.push(file);
        }
      }
      if (files.length) {
        e.preventDefault();
        addFiles(files);
      }
    });
  }

  init();
})();
