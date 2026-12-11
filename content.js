/**
 * content.js — 页面端核心：DOM 扫描、事件注入、悬浮确认面板、动态监听、未知字段自学习
 * 这是复刻招聘盯最关键的部分：让 React/Vue 受控组件真正接受我们写入的值
 */
(function () {
  'use strict';

  var state = null;
  var resume = null;
  var customFields = {};
  var fields = [];
  var host = null;        // 悬浮面板宿主元素
  var shadow = null;
  var observeTimer = null;
  var selectionMode = false;
  var selectionRoot = null;
  var hoverOutline = null;

  // ---------- 初始化 ----------
  function init() {
    loadState();
    bindMessages();
    observeDOM();
  }

  function loadState() {
    chrome.runtime.sendMessage({ type: 'GET_STATE' }, function (resp) {
      if (!resp || !resp.ok) return;
      state = resp.state;
      resume = resp.activeResume;
      customFields = state.customFields || {};
      if (state.settings && state.settings.autoScan) {
        setTimeout(function () { scanAndRender(false); }, 400);
      }
    });
  }

  function bindMessages() {
    chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
      if (!msg || msg.type.indexOf('CONTENT_') !== 0) return false;
      switch (msg.type) {
        case 'CONTENT_SCAN':
          scanAndRender(true);
          sendResponse({ ok: true, count: fields.length });
          return true;
        case 'CONTENT_FILL':
          doFill(msg.mode || 'all', msg.accepted || null);
          sendResponse({ ok: true });
          return true;
        case 'CONTENT_TOGGLE_PANEL':
          togglePanel();
          sendResponse({ ok: true, open: !!host });
          return true;
        case 'CONTENT_SELECT_MODE':
          startSelection();
          sendResponse({ ok: true });
          return true;
        default:
          return false;
      }
    });
  }

  // ---------- DOM 扫描与匹配 ----------
  var MAX_FIELDS = 400;

  // 判断一个节点是否位于插件自身 UI 内部（含 shadow root）
  function isSelfNode(node) {
    if (!node) return false;
    if (node.nodeType === 1) {
      if (node.id === 'wb-autofill-host' || node.classList.contains('wb-learn-tip') || node.classList.contains('wb-toast')) return true;
      if (node.hasAttribute && node.hasAttribute('data-wb-ui')) return true;
    }
    var p = node.parentNode || node.host;
    while (p) {
      if (p.nodeType === 1) {
        if (p.id === 'wb-autofill-host' || p.hasAttribute && p.hasAttribute('data-wb-ui')) return true;
        if (p.classList && (p.classList.contains('wb-learn-tip') || p.classList.contains('wb-toast'))) return true;
      }
      p = p.parentNode || p.host;
    }
    return false;
  }

  function collectFields() {
    var scope = selectionRoot || document;
    // 整体重新扫描，不累积；插件自身 UI 由 matcher 排除
    var list = Matcher.scanFields(scope, { limit: MAX_FIELDS });
    // 同源 iframe（限量）
    try {
      var frames = document.querySelectorAll('iframe');
      Array.prototype.forEach.call(frames, function (frame) {
        if (list.length >= MAX_FIELDS) return;
        var d;
        try { d = frame.contentDocument; } catch (e) { return; }
        if (!d || !d.body) return;
        Matcher.scanFields(d, { limit: MAX_FIELDS - list.length }).forEach(function (f) { list.push(f); });
      });
    } catch (e) { /* 跨域 iframe 无法访问 */ }
    return list;
  }

  // 用元素引用去重，避免同一控件重复出现
  function dedupeFields(list) {
    var seen = new Set();
    return list.filter(function (f) {
      if (seen.has(f.element)) return false;
      seen.add(f.element);
      return true;
    });
  }

  function scanAndRender(show) {
    if (resume === null) {
      chrome.runtime.sendMessage({ type: 'GET_STATE' }, function (resp) {
        if (resp && resp.ok) { state = resp.state; resume = resp.activeResume; scanAndRender(show); }
      });
      return;
    }
    // 整体替换，杜绝累积膨胀
    fields = dedupeFields(collectFields()).slice(0, MAX_FIELDS);
    Matcher.matchAll(fields, resume, customFields);
    fields.forEach(function (f) {
      if (!f.match || !f.match.key || f.match.score < 0.72) bindLearning(f);
    });
    if (show || (state && state.settings.showPanel)) renderPanel();
  }

  // ---------- 填表执行 ----------
  function nativeSetter(el, value) {
    var proto;
    if (el.tagName === 'TEXTAREA') proto = HTMLTextAreaElement.prototype;
    else if (el.tagName === 'SELECT') proto = HTMLSelectElement.prototype;
    else proto = HTMLInputElement.prototype;
    var desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) {
      desc.set.call(el, value == null ? '' : String(value));
    } else {
      el.value = value == null ? '' : String(value);
    }
  }

  function fireEvents(el) {
    try {
      if (typeof InputEvent !== 'undefined') {
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: el.value }));
      } else {
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.dispatchEvent(new Event('blur', { bubbles: true }));
    } catch (e) { /* 某些自定义元素不支持 InputEvent */ }
  }

  function escapeSelector(s) {
    return String(s).replace(/([ #;&,.+*~':"!^$[\]()=>|@])/g, '\\$1').replace(/\//g, '\\/');
  }

  function textOf(el) {
    return el ? String(el.textContent || el.innerText || '').replace(/\s+/g, ' ').trim() : '';
  }

  function fillSelect(field, value) {
    var el = field.element;
    var opts = Array.prototype.slice.call(el.options || []);
    var target = null;
    for (var i = 0; i < opts.length; i++) {
      if (opts[i].value === value) { target = opts[i]; break; }
    }
    if (!target) {
      for (var j = 0; j < opts.length; j++) {
        var t = (opts[j].text || '').trim();
        if (t && value && (t === value || t.indexOf(value) !== -1 || value.indexOf(t) !== -1)) { target = opts[j]; break; }
      }
    }
    if (!target) return false;
    nativeSetter(el, target.value);
    fireEvents(el);
    return true;
  }

  function fillRadio(field, value) {
    var el = field.element;
    var name = el.name;
    var group = [];
    try {
      group = name ? Array.prototype.slice.call(document.querySelectorAll('input[type="radio"][name="' + escapeSelector(name) + '"]')) : [el];
    } catch (e) { group = [el]; }
    if (!group.length) group = [el];
    for (var i = 0; i < group.length; i++) {
      var r = group[i];
      var labelText = '';
      if (r.labels && r.labels.length) labelText = r.labels[0].textContent.trim();
      if (!labelText && r.parentElement) labelText = r.parentElement.textContent.trim().slice(0, 20);
      if (labelText && value && (labelText === value || labelText.indexOf(value) !== -1 || value.indexOf(labelText) !== -1)) {
        r.click();
        fireEvents(r);
        return true;
      }
      if (r.value === value) { r.click(); fireEvents(r); return true; }
    }
    return false;
  }

  /**
   * 处理 Ant Design / Element 等自定义下拉：点击展开 → 输入 → 选中选项
   */
  function fillCustomCombobox(field, value) {
    var el = field.element;
    var input = el.tagName === 'INPUT' ? el : (el.querySelector('input') || el);
    try { el.click(); } catch (e) {}
    nativeSetter(input, value);
    fireEvents(input);
    setTimeout(function () {
      var pops = document.querySelectorAll('.ant-select-dropdown:not(.ant-select-dropdown-hidden), .el-select-dropdown:not(.el-select-dropdown__popper--hidden), [role="listbox"]');
      for (var p = 0; p < pops.length; p++) {
        var items = pops[p].querySelectorAll('[role="option"], .ant-select-item-option, .el-select-dropdown__item, li');
        for (var i = 0; i < items.length; i++) {
          var txt = (items[i].textContent || '').trim();
          if (txt && value && (txt === value || txt.indexOf(value) !== -1)) {
            items[i].click();
            return;
          }
        }
      }
    }, 150);
    return true;
  }

  function fillOne(field, value, overwrite) {
    var el = field.element;
    if (!el || !value) return false;
    if (!overwrite && el.value && String(el.value).trim()) return false;

    try {
      if (field.tag === 'select') return fillSelect(field, value);
      if (field.type === 'radio') return fillRadio(field, value);
      if (field.type === 'checkbox') {
        if (/^(是|yes|true|1|有|已|同意)$/i.test(value)) { if (!el.checked) el.click(); return true; }
        if (/^(否|no|false|0|无|未)$/i.test(value)) { if (el.checked) el.click(); return true; }
        // 非布尔值：按选项文本与值比对
        var labelText = (el.labels && el.labels.length) ? textOf(el.labels[0]) : textOf(el.parentElement);
        if (labelText && value && (labelText.indexOf(value) !== -1 || value.indexOf(labelText) !== -1)) {
          if (!el.checked) el.click();
          fireEvents(el);
          return true;
        }
        return false;
      }
      var isCustomCombo = el.getAttribute('role') === 'combobox' ||
        (el.parentElement && /ant-select|el-select|select2/.test(el.parentElement.className || ''));
      if (isCustomCombo) return fillCustomCombobox(field, value);

      var finalValue = value;
      if (field.match && field.match.key && /Date|date/.test(field.match.key)) {
        finalValue = Matcher.formatDate(value, field.placeholder || field.label);
      }
      if (el.getAttribute('contenteditable') === 'true') {
        el.textContent = finalValue;
      } else {
        nativeSetter(el, finalValue);
      }
      fireEvents(el);
      return true;
    } catch (e) {
      return false;
    }
  }

  function doFill(mode, accepted) {
    if (!resume) {
      notify('请先到插件弹窗中录入或选择一份简历', 'warn');
      return;
    }
    var confidence = (state && state.settings.confidence) || 0.72;
    var overwrite = mode !== 'incremental';
    var filled = 0, skipped = 0;

    // 填表期间暂停扫描，输入事件造成的 DOM 变化不触发重扫
    scanPaused = true;
    fields.forEach(function (f, i) {
      var m = f.match || {};
      var enabled = accepted && accepted.picked ? accepted.picked[i] !== false : true;
      if (!enabled) { skipped++; return; }
      if (!m.key || m.score < 0.42) { skipped++; bindLearning(f); return; }
      if (mode !== 'all' && m.score < confidence && !accepted) { skipped++; return; }
      var value = (accepted && accepted.values && accepted.values[i]) || m.value;
      if (!value) { skipped++; return; }
      if (fillOne(f, value, overwrite)) filled++; else skipped++;
    });
    setTimeout(function () { scanPaused = false; }, 800);

    chrome.runtime.sendMessage({
      type: 'ADD_LOG',
      url: location.href,
      title: document.title,
      filled: filled,
      skipped: skipped,
      mode: mode
    });
    notify('已填入 ' + filled + ' 个字段，跳过 ' + skipped + ' 个。请核对后自行提交。', 'ok');
    updateStats(filled, skipped);
  }

  // ---------- 动态页面监听 ----------
  var scanPaused = false; // 渲染面板/填表期间暂停扫描，避免自触发
  function observeDOM() {
    var observer = new MutationObserver(function (records) {
      if (!state || !state.settings.autoScan || scanPaused || !resume) return;
      // 关键：忽略插件自身 UI 造成的变化，否则面板渲染会无限触发扫描
      var meaningful = records.some(function (r) {
        if (isSelfNode(r.target)) return false;
        var nodes = Array.prototype.slice.call(r.addedNodes || []).concat(Array.prototype.slice.call(r.removedNodes || []));
        return nodes.some(function (n) { return !isSelfNode(n); });
      });
      if (!meaningful) return;
      clearTimeout(observeTimer);
      observeTimer = setTimeout(function () {
        if (scanPaused) return;
        // 整体重扫一次（去重 + 上限），只在新字段真正出现时才重绘
        var before = fields.length;
        scanPaused = true;
        try {
          fields = dedupeFields(collectFields()).slice(0, MAX_FIELDS);
          Matcher.matchAll(fields, resume, customFields);
        } finally {
          scanPaused = false;
        }
        // 字段数变化才重绘面板，避免无意义渲染
        if (host && fields.length !== before) renderPanel();
      }, 500);
    });
    observer.observe(document.documentElement || document.body, { childList: true, subtree: true });
  }

  // ---------- 未知字段自学习 ----------
  function bindLearning(field) {
    var el = field.element;
    if (el.__wbLearnBound || !el.isConnected) return;
    el.__wbLearnBound = true;
    el.addEventListener('blur', function () {
      var val = (el.value || '').trim();
      if (!val || el.__wbLearned) return;
      el.__wbLearned = true;
      var label = field.label || field.placeholder || field.name || field.id;
      if (!label) return;
      var guess = '';
      if (/^1[3-9]\d{9}$/.test(val)) guess = 'basic.phone';
      else if (/@/.test(val)) guess = 'basic.email';
      else if (/^[\u4e00-\u9fa5]{2,4}$/.test(val)) guess = 'basic.name';
      showLearnTip(el, label, guess);
    });
  }

  function showLearnTip(anchor, label, guess) {
    var tip = document.createElement('div');
    tip.className = 'wb-learn-tip';
    tip.textContent = '记住「' + label + '」这个字段的填法？';
    var sel = document.createElement('select');
    Fields.FIELD_SCHEMA.forEach(function (item) {
      var o = document.createElement('option');
      o.value = item.key;
      o.textContent = item.label;
      if (guess && item.key === guess) o.selected = true;
      sel.appendChild(o);
    });
    var yes = document.createElement('button');
    yes.textContent = '保存';
    var no = document.createElement('button');
    no.textContent = '忽略';
    tip.appendChild(sel); tip.appendChild(yes); tip.appendChild(no);
    document.body.appendChild(tip);
    var r = anchor.getBoundingClientRect();
    tip.style.top = (r.bottom + window.scrollY + 6) + 'px';
    tip.style.left = Math.min(r.left + window.scrollX, window.innerWidth - 320) + 'px';
    yes.onclick = function () {
      chrome.runtime.sendMessage({ type: 'SAVE_CUSTOM_FIELD', label: label, targetKey: sel.value });
      customFields[Fields.normalize(label)] = sel.value;
      tip.remove();
      notify('已记住该字段，下次自动填充', 'ok');
    };
    no.onclick = function () { tip.remove(); };
    setTimeout(function () { if (tip.parentNode) tip.remove(); }, 10000);
  }

  // ---------- 悬浮面板 ----------
  var PANEL_STYLE = `
    :host{all:initial;font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;}
    *{box-sizing:border-box;}
    .wb-panel{position:fixed;right:18px;top:18px;width:400px;max-height:min(78vh,720px);
      background:#fff;color:#1f2937;border:1px solid #e5e7eb;border-radius:12px;
      box-shadow:0 12px 36px rgba(15,23,42,.18);display:flex;flex-direction:column;z-index:2147483647;overflow:hidden;}
    .wb-head{display:flex;align-items:center;gap:8px;padding:12px 14px;background:linear-gradient(135deg,#2563eb,#4f46e5);color:#fff;cursor:move;user-select:none;}
    .wb-logo{font-weight:700;font-size:15px;}
    .wb-stat{font-size:12px;opacity:.85;margin-left:auto;}
    .wb-close{border:0;background:transparent;color:#fff;font-size:20px;line-height:1;cursor:pointer;padding:0 2px;}
    .wb-toolbar{display:flex;gap:6px;padding:8px 12px;border-bottom:1px solid #eef2f7;}
    .wb-toolbar button{flex:1;border:1px solid #e5e7eb;background:#f9fafb;border-radius:6px;padding:5px 4px;font-size:12px;color:#374151;cursor:pointer;}
    .wb-toolbar button.active{background:#eff6ff;border-color:#93c5fd;color:#1d4ed8;}
    .wb-list{overflow:auto;padding:8px 12px;min-height:80px;}
    .wb-item{display:flex;gap:8px;align-items:flex-start;padding:8px 0;border-bottom:1px dashed #eef2f7;}
    .wb-item:last-child{border-bottom:0;}
    .wb-pick{margin-top:4px;accent-color:#2563eb;}
    .wb-info{flex:0 0 116px;min-width:0;}
    .wb-label{font-size:12px;font-weight:600;color:#111827;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
    .wb-key{font-size:10px;color:#9ca3af;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
    .wb-badge{display:inline-block;font-size:10px;padding:1px 5px;border-radius:8px;margin-left:4px;}
    .wb-badge.high{background:#dcfce7;color:#166534;}
    .wb-badge.mid{background:#fef3c7;color:#92400e;}
    .wb-badge.low{background:#fee2e2;color:#991b1b;}
    .wb-value{flex:1;min-width:0;border:1px solid #d1d5db;border-radius:6px;padding:5px 7px;font-size:12px;color:#111827;outline:none;}
    .wb-value:focus{border-color:#2563eb;box-shadow:0 0 0 2px rgba(37,99,235,.12);}
    .wb-foot{display:flex;gap:6px;padding:10px 12px;border-top:1px solid #eef2f7;background:#f8fafc;}
    .wb-foot button{flex:1;border:0;border-radius:6px;padding:8px 4px;font-size:12px;font-weight:600;cursor:pointer;}
    .wb-primary{background:#2563eb;color:#fff;}
    .wb-secondary{background:#e0e7ff;color:#3730a3;}
    .wb-selection{background:#f1f5f9;color:#475569;}
    .wb-toast{position:fixed;left:50%;bottom:30px;transform:translateX(-50%);background:#111827;color:#fff;
      padding:10px 16px;border-radius:8px;font-size:13px;z-index:2147483647;box-shadow:0 8px 24px rgba(0,0,0,.2);}
    .wb-empty{padding:24px;text-align:center;color:#9ca3af;font-size:13px;}
  `;

  function ensurePanel() {
    if (host) return;
    host = document.createElement('div');
    host.id = 'wb-autofill-host';
    host.setAttribute('data-wb-ui', 'panel');
    shadow = host.attachShadow({ mode: 'open' });
    var style = document.createElement('style');
    style.textContent = PANEL_STYLE;
    shadow.appendChild(style);
    document.body.appendChild(host);
    makeDraggable();
  }

  function makeDraggable() {
    var head = shadow.querySelector('.wb-head');
    if (!head) return;
    var dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
    head.addEventListener('mousedown', function (e) {
      if (e.target.classList.contains('wb-close')) return;
      dragging = true;
      sx = e.clientX; sy = e.clientY;
      var panel = shadow.querySelector('.wb-panel');
      var r = panel.getBoundingClientRect();
      ox = r.left; oy = r.top;
      e.preventDefault();
    });
    document.addEventListener('mousemove', function (e) {
      if (!dragging) return;
      var panel = shadow.querySelector('.wb-panel');
      if (!panel) return;
      panel.style.left = (ox + e.clientX - sx) + 'px';
      panel.style.top = (oy + e.clientY - sy) + 'px';
      panel.style.right = 'auto';
    });
    document.addEventListener('mouseup', function () { dragging = false; });
  }

  var currentFilter = 'all';

  function renderPanel() {
    scanPaused = true;
    try {
      renderPanelInner();
    } finally {
      // 渲染产生的 DOM 变化需要一小段时间才被 MutationObserver 消费，延迟解锁
      setTimeout(function () { scanPaused = false; }, 600);
    }
  }

  function renderPanelInner() {
    ensurePanel();
    var list = shadow.querySelector('.wb-list');
    if (!list) {
      var panel = document.createElement('div');
      panel.className = 'wb-panel';
      panel.innerHTML =
        '<div class="wb-head"><span class="wb-logo">简历闪填</span><span class="wb-stat"></span><button class="wb-close">×</button></div>' +
        '<div class="wb-toolbar">' +
        '<button data-filter="all" class="active">全部</button>' +
        '<button data-filter="pending">待确认</button>' +
        '<button data-filter="none">未匹配</button>' +
        '<button data-act="scan">重新扫描</button></div>' +
        '<div class="wb-list"></div>' +
        '<div class="wb-foot">' +
        '<button class="wb-primary" data-fill="all">一键填入</button>' +
        '<button class="wb-secondary" data-fill="incremental">增量填入</button>' +
        '<button class="wb-selection" data-fill="selection">选区填入</button></div>';
      shadow.appendChild(panel);
      panel.querySelector('.wb-close').onclick = function () { togglePanel(); };
      panel.querySelector('.wb-toolbar').onclick = function (e) {
        var b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.filter) {
          currentFilter = b.dataset.filter;
          Array.prototype.forEach.call(shadow.querySelectorAll('.wb-toolbar button[data-filter]'), function (x) {
            x.classList.toggle('active', x === b);
          });
          renderPanel();
        } else if (b.dataset.act === 'scan') {
          scanAndRender(false);
        }
      };
      panel.querySelector('.wb-foot').onclick = function (e) {
        var b = e.target.closest('button[data-fill]');
        if (!b) return;
        if (b.dataset.fill === 'selection') { startSelection(); return; }
        var picked = {};
        var values = {};
        Array.prototype.forEach.call(shadow.querySelectorAll('.wb-item'), function (item) {
          var i = +item.dataset.i;
          picked[i] = item.querySelector('.wb-pick').checked;
          values[i] = item.querySelector('.wb-value').value;
        });
        doFill(b.dataset.fill, { picked: picked, values: values });
      };
    }

    var statEl = shadow.querySelector('.wb-stat');
    if (statEl) {
      var matched = fields.filter(function (f) { return f.match && f.match.key; }).length;
      var high = fields.filter(function (f) { return f.match && f.match.score >= 0.72; }).length;
      statEl.textContent = '字段 ' + fields.length + ' · 已识别 ' + matched + ' · 高置信 ' + high;
    }

    list = shadow.querySelector('.wb-list');
    list.innerHTML = '';
    var shown = fields.filter(function (f) {
      if (currentFilter === 'pending') return f.match && f.match.score > 0 && f.match.score < 0.72;
      if (currentFilter === 'none') return !f.match || !f.match.key;
      return true;
    });
    if (!shown.length) {
      list.innerHTML = '<div class="wb-empty">当前页面没有识别到可填写字段</div>';
      return;
    }
    shown.forEach(function (f) {
      var m = f.match || {};
      var label = f.label || f.placeholder || f.name || f.id || (f.tag + '[' + f.index + ']');
      var score = m.score || 0;
      var cls = score >= 0.72 ? 'high' : (score >= 0.5 ? 'mid' : 'low');
      var item = document.createElement('div');
      item.className = 'wb-item';
      item.dataset.i = fields.indexOf(f);
      item.innerHTML =
        '<input type="checkbox" class="wb-pick"' + (m.key ? ' checked' : '') + '>' +
        '<div class="wb-info"><div class="wb-label" title="' + escapeAttr(label) + '">' + escapeHtml(label) +
        '<span class="wb-badge ' + cls + '">' + score.toFixed(2) + '</span></div>' +
        '<div class="wb-key" title="' + escapeAttr(m.key || '未匹配') + '">' + escapeHtml(m.key || '未匹配') + '</div></div>' +
        '<input class="wb-value" value="' + escapeAttr(m.value || '') + '" placeholder="' + escapeAttr(f.placeholder || '未识别，可手动输入') + '">';
      list.appendChild(item);
    });
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c];
    });
  }
  function escapeAttr(s) {
    return escapeHtml(s).replace(/"/g, '&quot;');
  }

  function togglePanel() {
    if (host) {
      host.remove();
      host = null;
      shadow = null;
    } else {
      scanAndRender(true);
    }
  }

  function updateStats(filled, skipped) {
    var stat = shadow && shadow.querySelector('.wb-stat');
    if (stat) stat.textContent = '已填 ' + filled + ' · 跳过 ' + skipped;
  }

  function notify(text, type) {
    var t = document.createElement('div');
    t.className = 'wb-toast';
    t.textContent = text;
    document.body.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.remove(); }, 3800);
  }

  // ---------- 选区填表 ----------
  function startSelection() {
    if (selectionMode) return;
    selectionMode = true;
    notify('请在页面上点击要填写的表单区域', 'ok');
    hoverOutline = document.createElement('div');
    hoverOutline.style.cssText = 'position:fixed;pointer-events:none;border:2px dashed #2563eb;background:rgba(37,99,235,.06);z-index:2147483646;display:none;';
    document.body.appendChild(hoverOutline);

    function onMove(e) {
      var el = e.target;
      if (!el || el === hoverOutline) return;
      var r = el.getBoundingClientRect();
      hoverOutline.style.display = 'block';
      hoverOutline.style.left = r.left + 'px';
      hoverOutline.style.top = r.top + 'px';
      hoverOutline.style.width = r.width + 'px';
      hoverOutline.style.height = r.height + 'px';
    }
    function onClick(e) {
      e.preventDefault();
      e.stopPropagation();
      selectionRoot = e.target;
      cleanup();
      scanAndRender(true);
      notify('已选定区域，现在可以在面板中确认并填入', 'ok');
    }
    function cleanup() {
      document.removeEventListener('mousemove', onMove, true);
      document.removeEventListener('click', onClick, true);
      if (hoverOutline && hoverOutline.parentNode) hoverOutline.remove();
      hoverOutline = null;
      selectionMode = false;
    }
    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('click', onClick, true);
    setTimeout(cleanup, 15000);
  }

  init();
})();
