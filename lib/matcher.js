/**
 * matcher.js — 表单字段扫描 + 多信号语义匹配引擎（增强版）
 * 相比初版：更多信号源、更宽松的可见性、Shadow DOM、radio 去重、动态阈值
 */
(function (root) {
  'use strict';

  var Fields = root.Fields;
  var doc = typeof document !== 'undefined' ? document : null;

  // 信号权重（按信息含量分配）
  var SIGNAL_WEIGHTS = [
    ['label', 0.32],
    ['ariaLabel', 0.13],
    ['placeholder', 0.13],
    ['name', 0.16],
    ['id', 0.10],
    ['dataLabel', 0.10],
    ['title', 0.04],
    ['parentText', 0.02]
  ];

  // 从字段文本里剔除的提示词与噪声
  var NOISE_WORDS = /^(请输入|请选择|请填写|填写|选择|输入|必填|选填|必选|请|您的|你的|本人|考生|应聘者|候选人|申请人)+/;

  function cleanText(text) {
    return (text || '').replace(/\s+/g, ' ').replace(/[*:：*]+$/, '').trim();
  }

  function textOf(el) {
    if (!el) return '';
    return cleanText(el.textContent || el.innerText || '');
  }

  function isVisible(el) {
    if (!el || el.type === 'hidden' || el.getAttribute('aria-hidden') === 'true') return false;
    try {
      var st = window.getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
      // 只排除明确零尺寸的原生控件，自定义包装元素允许通过
      if (el.tagName !== 'DIV' && el.tagName !== 'SPAN') {
        var r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) return false;
      }
    } catch (e) { /* 保守放行 */ }
    return true;
  }

  /**
   * 沿 DOM 向上找 label：支持 label 包裹、兄弟节点、祖先文本、fieldset legend
   */
  function findLabelText(el) {
    if (el.labels && el.labels.length) {
      var t = textOf(el.labels[0]);
      if (t) return t;
    }
    var labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy && doc) {
      var ids = labelledBy.split(/\s+/);
      for (var k = 0; k < ids.length; k++) {
        var ref = doc.getElementById(ids[k]);
        if (ref && textOf(ref)) return textOf(ref);
      }
    }
    var describedBy = el.getAttribute('aria-describedby');
    if (describedBy && doc) {
      var rd = doc.getElementById(describedBy.split(/\s+/)[0]);
      if (rd && textOf(rd)) return textOf(rd);
    }
    // 向前找兄弟节点文本（国内系统常见）
    var prev = el.previousElementSibling;
    var hops = 0;
    while (prev && hops < 3) {
      var pt = textOf(prev);
      if (pt && pt.length <= 40 && !/^(提交|确定|取消|保存|下一步|上一步|返回)$/.test(pt)) return pt;
      prev = prev.previousElementSibling;
      hops++;
    }
    // 父级及以上，逐级看短文本，并考虑 fieldset legend
    var parent = el.parentElement;
    for (var i = 0; parent && i < 4; i++) {
      var legend = parent.querySelector && parent.querySelector('legend');
      if (legend && textOf(legend)) return textOf(legend);
      var ptext = textOf(parent);
      if (ptext && ptext.length >= 2 && ptext.length <= 60) return ptext;
      parent = parent.parentElement;
    }
    return '';
  }

  function findDataLabel(el) {
    var attrs = ['data-label', 'data-field', 'data-name', 'data-key', 'data-title', 'data-placeholder', 'data-field-name', 'fieldname', 'data-column'];
    for (var i = 0; i < attrs.length; i++) {
      var v = el.getAttribute(attrs[i]);
      if (v && v.trim()) return v.trim();
    }
    return '';
  }

  /**
   * 提取单个控件的全部信号
   */
  function extractSignals(el, index) {
    var label = findLabelText(el);
    var parentText = '';
    var p = el.parentElement;
    if (p) {
      var pt = textOf(p);
      if (pt && pt.length <= 80 && pt !== label) parentText = pt;
    }
    var type = (el.getAttribute('type') || el.type || 'text').toLowerCase();
    var radioName = (type === 'radio' && el.name) ? el.name : '';
    return {
      index: index,
      element: el,
      tag: el.tagName.toLowerCase(),
      type: type,
      label: label,
      ariaLabel: el.getAttribute('aria-label') || '',
      placeholder: el.getAttribute('placeholder') || '',
      name: el.getAttribute('name') || '',
      id: el.getAttribute('id') || '',
      dataLabel: findDataLabel(el),
      title: el.getAttribute('title') || '',
      parentText: parentText,
      radioName: radioName,
      required: el.required || el.getAttribute('aria-required') === 'true',
      value: el.value || '',
      visible: isVisible(el),
      options: el.tagName === 'SELECT' ? Array.prototype.map.call(el.options, function (o) {
        return { value: o.value, text: textOf(o) };
      }) : []
    };
  }

  /**
   * 判断元素是否属于插件自身的 UI（悬浮面板、自学习气泡等），必须排除
   * 否则会把面板里的输入框当成简历字段，并与 MutationObserver 形成无限循环
   */
  function isSelfUI(el) {
    if (!el || !el.closest) return false;
    if (el.closest('#wb-autofill-host, .wb-learn-tip, .wb-toast')) return true;
    if (el.closest('[data-wb-ui]')) return true;
    // 向上遍历 shadow root 的宿主
    var node = el;
    while (node) {
      if (node.id === 'wb-autofill-host' || (node.getAttribute && node.getAttribute('data-wb-ui') != null)) return true;
      node = node.parentNode || (node.host || null);
    }
    return false;
  }

  /**
   * 扫描可填控件，含自定义下拉、contenteditable、Shadow DOM（开放模式）
   */
  function scanFields(rootEl, options) {
    var scope = rootEl || doc;
    if (!scope) return [];
    options = options || {};
    var limit = options.limit || 400;
    var selector = 'input, select, textarea, [contenteditable="true"], [role="textbox"], [role="combobox"], [role="searchbox"]';
    var nodes = scope.querySelectorAll(selector);
    var result = [];
    var radioSeen = {};

    Array.prototype.forEach.call(nodes, function (el) {
      if (result.length >= limit) return;
      if (isSelfUI(el)) return;
      if (!isVisible(el)) return;
      var type = (el.getAttribute('type') || el.type || '').toLowerCase();
      if (['hidden', 'submit', 'button', 'reset', 'image', 'file'].indexOf(type) !== -1) return;
      if (el.disabled || el.readOnly) return;

      // radio 同名只保留一个代表，避免整组重复出现在面板
      if (type === 'radio' && el.name) {
        if (radioSeen[el.name]) return;
        radioSeen[el.name] = true;
      }
      // 自定义包装元素与其内部 input 二选一
      if (el.getAttribute && el.getAttribute('role') === 'combobox' && el.querySelector('input')) return;

      result.push(extractSignals(el, result.length));
    });

    // 开放 Shadow DOM 递归扫描（一层足够覆盖绝大多数组件库）
    Array.prototype.forEach.call(scope.querySelectorAll('*'), function (hostEl) {
      if (result.length >= limit) return;
      if (!hostEl.shadowRoot || isSelfUI(hostEl)) return;
      var inner = hostEl.shadowRoot.querySelectorAll(selector);
      Array.prototype.forEach.call(inner, function (el) {
        if (result.length >= limit) return;
        if (isSelfUI(el)) return;
        if (!isVisible(el) || el.disabled || el.readOnly) return;
        var type = (el.getAttribute('type') || el.type || '').toLowerCase();
        if (['hidden', 'submit', 'button', 'reset', 'image', 'file'].indexOf(type) !== -1) return;
        var sig = extractSignals(el, result.length);
        // Shadow DOM 内取不到外层文本时，用 host 的属性补信号
        if (!sig.label) sig.label = hostEl.getAttribute('aria-label') || hostEl.getAttribute('placeholder') || '';
        if (!sig.dataLabel) sig.dataLabel = findDataLabel(hostEl);
        result.push(sig);
      });
    });

    return result;
  }

  function trimmedSignal(signal) {
    var s = cleanText(signal || '');
    if (!s) return '';
    // 过长的文本（大段父容器内容、搜索结果）不参与语义匹配，避免误匹配爆炸
    if (s.length > 40) return '';
    // 明显是动态内容/搜索结果/数字序列的文本，丢弃
    if (/^(搜索|查询|加载|请选择下列|以下为)/.test(s)) return '';
    if (/^[\d.,\s%¥￥—-]+$/.test(s)) return '';
    // 英文控件名里的驼峰/下划线已被 normalize 处理，这里只去提示词
    return s.replace(NOISE_WORDS, '') || s;
  }

  /**
   * 计算字段与标准字段的匹配得分：加权平均 + 最高单项信号兜底
   */
  function scoreField(field, schemaItem) {
    var total = 0;
    var used = 0;
    var bestSingle = 0;
    SIGNAL_WEIGHTS.forEach(function (pair) {
      var signal = trimmedSignal(field[pair[0]]);
      if (!signal) return;
      var best = 0;
      schemaItem.aliases.forEach(function (alias) {
        var s = Fields.aliasSimilarity(signal, alias);
        if (s > best) best = s;
      });
      if (best > bestSingle) bestSingle = best;
      total += pair[1] * best;
      used += pair[1];
    });
    if (!used) return 0;
    var weighted = total / used;
    // 单一强信号（如只有 name="phoneNumber"）也应被识别
    var score = Math.max(weighted, bestSingle * 0.78);
    if (used < 0.2) score *= 0.9;
    return score;
  }

  /**
   * 自定义字段映射查找
   */
  function lookupCustom(field, customFields) {
    if (!customFields) return null;
    var signals = [field.label, field.ariaLabel, field.placeholder, field.name, field.id, field.dataLabel, field.parentText];
    for (var i = 0; i < signals.length; i++) {
      var key = Fields.normalize(trimmedSignal(signals[i]));
      if (key && customFields[key]) return customFields[key];
    }
    return null;
  }

  /**
   * 按字段类型推断兜底值（用户简历里没写但类型明确时给出合理建议）
   */
  function inferByType(field) {
    if (field.type === 'email' || /email|mail/i.test(field.name + field.id)) return 'basic.email';
    if (field.type === 'tel' || /phone|mobile|tel/i.test(field.name + field.id)) return 'basic.phone';
    return null;
  }

  /**
   * 匹配单个字段
   */
  function matchField(field, resume, customFields) {
    var customKey = lookupCustom(field, customFields);
    if (customKey) {
      return { key: customKey, score: 0.99, source: 'custom', value: Fields.stringifyValue(Fields.getResumeValue(resume, customKey)) };
    }

    var best = null;
    var bestScore = 0;
    Fields.FIELD_SCHEMA.forEach(function (item) {
      var s = scoreField(field, item);
      if (s > bestScore) { bestScore = s; best = item; }
    });

    if (best && bestScore > 0) {
      if (field.tag === 'select' && ['select', 'radio'].indexOf(best.type) !== -1) bestScore += 0.04;
      if (field.type === 'textarea' && best.type === 'textarea') bestScore += 0.03;
      if (field.type === 'radio' && best.type === 'radio') bestScore += 0.05;
      if (bestScore > 1) bestScore = 1;
    }

    // 类型兜底：语义分偏低但 input type 明确时，给一个中置信度建议
    if ((!best || bestScore < 0.4)) {
      var inferred = inferByType(field);
      if (inferred) {
        best = { key: inferred };
        bestScore = Math.max(bestScore, 0.55);
      }
    }

    // 降低门槛：低于 0.32 才判未匹配，中低置信度留给面板让用户确认
    if (!best || bestScore < 0.32) {
      return { key: null, score: bestScore, source: 'none', value: '' };
    }

    var group = best.key.split('.')[0];
    var arr = resume && resume[group];
    var index = field.repeatIndex || 0;
    var value;
    if (Array.isArray(arr) && arr.length) {
      var item = arr[Math.min(index, arr.length - 1)] || arr[0];
      value = Fields.stringifyValue(item[best.key.split('.').slice(1).join('.')]);
    } else {
      value = Fields.stringifyValue(Fields.getResumeValue(resume, best.key));
    }

    return { key: best.key, score: bestScore, source: bestScore >= 0.6 ? 'rule' : 'weak', value: value };
  }

  function matchAll(fields, resume, customFields) {
    var seenCounts = {};
    fields.forEach(function (f) {
      var m = matchField(f, resume, customFields);
      f.match = m;
      if (m.key) {
        seenCounts[m.key] = (seenCounts[m.key] || 0) + 1;
        f.repeatIndex = seenCounts[m.key] - 1;
        var group = m.key.split('.')[0];
        var arr = resume && resume[group];
        if (Array.isArray(arr) && arr.length) {
          var item = arr[Math.min(f.repeatIndex, arr.length - 1)] || arr[0];
          m.value = Fields.stringifyValue(item[m.key.split('.').slice(1).join('.')]);
        }
      }
    });
    return fields;
  }

  function formatDate(value, hint) {
    if (!value) return '';
    var raw = String(value);
    var digits = raw.match(/\d+/g);
    if (!digits || digits.length < 2) return raw;
    var year = '';
    for (var i = 0; i < digits.length; i++) {
      if (digits[i].length === 4 && +digits[i] > 1900 && +digits[i] < 2100) { year = digits[i]; break; }
    }
    if (!year) return raw;
    var rest = digits.filter(function (d) { return d !== year; });
    var month = rest.filter(function (d) { return +d >= 1 && +d <= 12; })[0] || '01';
    var day = rest.filter(function (d) { return d !== month && +d >= 1 && +d <= 31; })[0] || '01';
    if (month.length === 1) month = '0' + month;
    if (day.length === 1) day = '0' + day;
    var h = String(hint || '');
    if (/年/.test(h)) return year + '年' + month + '月' + day + '日';
    if (/mm\/dd\/yyyy/i.test(h)) return month + '/' + day + '/' + year;
    if (/dd\/mm\/yyyy/i.test(h)) return day + '/' + month + '/' + year;
    if (/yyyy\/mm/i.test(h)) return year + '/' + month + '/' + day;
    return year + '-' + month + '-' + day;
  }

  root.Matcher = {
    scanFields: scanFields,
    extractSignals: extractSignals,
    scoreField: scoreField,
    matchField: matchField,
    matchAll: matchAll,
    formatDate: formatDate,
    SIGNAL_WEIGHTS: SIGNAL_WEIGHTS
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
