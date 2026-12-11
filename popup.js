/**
 * popup.js — 弹窗交互：简历导入/切换/导出、填充设置、页面通信、投递记录
 */
(function () {
  'use strict';

  var state = null;
  var activeResume = null;
  var $ = function (id) { return document.getElementById(id); };

  var SAMPLE = [
    '姓名：示例用户',
    '性别：男',
    '手机号：13800000000',
    '邮箱：user@example.com',
    '现居地：北京',
    '政治面貌：共青团员',
    '期望薪资：20K',
    '期望城市：北京',
    '到岗时间：一个月内',
    '学校：清华大学',
    '学历：本科',
    '专业：计算机科学与技术',
    '入学时间：2020.09',
    '毕业时间：2024.06',
    '公司：北京某某科技有限公司',
    '职位：后端开发实习生',
    '入职时间：2023.07',
    '离职时间：2023.12',
    '专业技能：Java、Python、SpringBoot、MySQL、Redis',
    'GitHub：https://github.com/example',
    '自我评价：计算机专业背景，熟悉后端开发与分布式系统，有较强学习能力。'
  ].join('\n');

  function init() {
    bindTabs();
    bindResume();
    bindFill();
    bindLogs();
    load();
  }

  function load() {
    chrome.runtime.sendMessage({ type: 'GET_STATE' }, function (resp) {
      if (!resp || !resp.ok) return;
      state = resp.state;
      activeResume = resp.activeResume;
      renderResumes();
      renderSettings();
      renderLogs();
    });
  }

  function bindTabs() {
    document.querySelector('.tabs').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-tab]');
      if (!b) return;
      Array.prototype.forEach.call(document.querySelectorAll('.tabs button'), function (x) {
        x.classList.toggle('active', x === b);
      });
      Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (x) {
        x.classList.toggle('active', x.id === 'tab-' + b.dataset.tab);
      });
    });
  }

  // ---------- 简历 ----------
  function bindResume() {
    $('resumeSelect').addEventListener('change', function () {
      chrome.runtime.sendMessage({ type: 'SET_ACTIVE', id: this.value }, function () { load(); });
    });
    $('parseTextBtn').addEventListener('click', function () {
      var text = $('resumeText').value;
      if (!text.trim()) { setMsg('importMsg', '请先粘贴简历文本或选择文件', true); return; }
      saveParsed('粘贴的简历', ResumeParser.parseText(text));
    });
    $('resumeFile').addEventListener('change', function () {
      var file = this.files && this.files[0];
      if (!file) return;
      var isDocx = /\.docx$/i.test(file.name);
      var reader = new FileReader();
      reader.onerror = function () { setMsg('importMsg', '文件读取失败', true); };
      reader.onload = function () {
        if (isDocx) {
          DocxParser.parse(reader.result).then(function (text) {
            if (!text.trim()) { setMsg('importMsg', '未从 Word 文档中读取到文字，请确认文档内容', true); return; }
            saveParsed(file.name.replace(/\.[^.]+$/, ''), ResumeParser.parseText(text));
          }).catch(function (err) {
            setMsg('importMsg', 'Word 解析失败：' + err.message, true);
          });
        } else {
          saveParsed(file.name.replace(/\.[^.]+$/, ''), ResumeParser.parse(file.name, reader.result));
        }
      };
      if (isDocx) reader.readAsArrayBuffer(file);
      else reader.readAsText(file, 'UTF-8');
    });
    $('sampleBtn').addEventListener('click', function () {
      $('resumeText').value = SAMPLE;
      setMsg('importMsg', '已填入示例，点击「解析并保存」即可体验');
    });
    $('deleteResumeBtn').addEventListener('click', function () {
      var id = $('resumeSelect').value;
      if (!id || !confirm('确定删除这份简历吗？')) return;
      chrome.runtime.sendMessage({ type: 'DELETE_RESUME', id: id }, function () {
        $('resumeText').value = '';
        load();
      });
    });
    $('exportBtn').addEventListener('click', function () {
      if (!activeResume) { setMsg('importMsg', '当前没有简历', true); return; }
      var blob = new Blob([JSON.stringify(activeResume, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'resume-profile.json';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });
  }

  function saveParsed(name, data) {
    chrome.runtime.sendMessage({ type: 'SAVE_RESUME', name: name, data: data }, function (resp) {
      if (resp && resp.ok) {
        $('resumeText').value = '';
        setMsg('importMsg', '已保存：' + name + '，可在上方切换使用');
        load();
      }
    });
  }

  function renderResumes() {
    var sel = $('resumeSelect');
    sel.innerHTML = '';
    var resumes = (state && state.resumes) || [];
    if (!resumes.length) {
      var o = document.createElement('option');
      o.textContent = '尚未导入简历';
      sel.appendChild(o);
      $('resumePreview').textContent = '导入简历后可在这里预览解析结果。\n支持粘贴文本或 .txt / .json / .csv 文件；PDF / Word 请复制正文后粘贴。';
      return;
    }
    resumes.forEach(function (r) {
      var o = document.createElement('option');
      o.value = r.id;
      o.textContent = r.name;
      if (r.id === state.activeId) o.selected = true;
      sel.appendChild(o);
    });
    var p = activeResume || {};
    var b = p.basic || {};
    var lines = [
      ['姓名', b.name], ['手机', b.phone], ['邮箱', b.email], ['性别', b.gender],
      ['学校', (p.education && p.education[0] && p.education[0].school)],
      ['学历', (p.education && p.education[0] && p.education[0].degree)],
      ['专业', (p.education && p.education[0] && p.education[0].major)],
      ['公司', (p.work && p.work[0] && p.work[0].company)],
      ['职位', (p.work && p.work[0] && p.work[0].position)],
      ['期望薪资', p.other && p.other.expectedSalary]
    ];
    $('resumePreview').innerHTML = lines.filter(function (x) { return x[1]; })
      .map(function (x) { return '<b>' + x[0] + '：</b>' + escapeHtml(x[1]); }).join('\n') || '简历为空';
  }

  // ---------- 填表 ----------
  function bindFill() {
    document.querySelectorAll('input[name="mode"]').forEach(function (r) {
      r.addEventListener('change', function () {
        saveSettings({ mode: this.value });
      });
    });
    $('confidence').addEventListener('input', function () {
      var v = (+this.value / 100).toFixed(2);
      $('confVal').textContent = v;
      saveSettings({ confidence: +v });
    });
    $('scanBtn').addEventListener('click', function () {
      toTab(function () {
        tabSend({ type: 'CONTENT_SCAN' }, function (resp) {
          setMsg('fillMsg', resp && resp.ok ? ('扫描完成，识别 ' + resp.count + ' 个字段，已打开确认面板') : (resp && resp.msg) || '扫描失败，请刷新页面后重试');
        });
      });
    });
    $('panelBtn').addEventListener('click', function () {
      toTab(function () {
        tabSend({ type: 'CONTENT_TOGGLE_PANEL' }, function () { setMsg('fillMsg', '已切换确认面板'); });
      });
    });
    $('fillBtn').addEventListener('click', function () {
      var mode = document.querySelector('input[name="mode"]:checked').value;
      toTab(function () {
        tabSend({ type: 'CONTENT_SCAN' }, function () {
          tabSend({ type: 'CONTENT_FILL', mode: mode }, function () {
            setMsg('fillMsg', '已执行填入，请核对页面内容');
          });
        });
      });
    });
    $('selectBtn').addEventListener('click', function () {
      toTab(function () {
        tabSend({ type: 'CONTENT_SELECT_MODE' }, function () {
          setMsg('fillMsg', '选区模式已开启，请回到网页点击要填写的表单区域');
        });
      });
    });
  }

  function renderSettings() {
    if (!state || !state.settings) return;
    var mode = state.settings.mode || 'all';
    document.querySelectorAll('input[name="mode"]').forEach(function (r) { r.checked = r.value === mode; });
    var c = Math.round((state.settings.confidence || 0.72) * 100);
    $('confidence').value = c;
    $('confVal').textContent = (c / 100).toFixed(2);
  }

  function saveSettings(patch) {
    chrome.runtime.sendMessage({ type: 'SAVE_SETTINGS', settings: patch });
  }

  // 给当前标签页发消息；浏览器受限页面会给出友好提示
  function toTab(cb) {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      if (!tabs || !tabs[0] || /^chrome:\/\//.test(tabs[0].url || '')) {
        setMsg('fillMsg', '请在普通招聘网页中使用（浏览器内部页面不支持）', true);
        return;
      }
      cb(tabs[0].id);
    });
  }

  function tabSend(msg, cb) {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      if (!tabs || !tabs[0]) { cb && cb({ ok: false, msg: '没有活动标签页' }); return; }
      chrome.tabs.sendMessage(tabs[0].id, msg, function (resp) {
        if (chrome.runtime.lastError) {
          cb && cb({ ok: false, msg: '无法连接到页面，请刷新后重试' });
        } else {
          cb && cb(resp || { ok: true });
        }
      });
    });
  }

  // ---------- 投递记录 ----------
  function bindLogs() {
    $('clearLogsBtn').addEventListener('click', function () {
      if (!confirm('确定清空本机投递记录吗？')) return;
      chrome.runtime.sendMessage({ type: 'CLEAR_LOGS' }, function () { load(); });
    });
  }

  function renderLogs() {
    var logs = (state && state.logs) || [];
    $('logCount').textContent = logs.length;
    var box = $('logList');
    if (!logs.length) {
      box.innerHTML = '<div class="log-empty">还没有投递记录</div>';
      return;
    }
    box.innerHTML = logs.map(function (l) {
      var t = new Date(l.time);
      var time = t.getFullYear() + '-' + ('0' + (t.getMonth() + 1)).slice(-2) + '-' + ('0' + t.getDate()).slice(-2) + ' ' +
        ('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2);
      var host = '';
      try { host = new URL(l.url).hostname; } catch (e) { host = l.url; }
      return '<div class="log-item"><div class="log-url" title="' + escapeAttr(l.url) + '">' + escapeHtml(host) + '</div>' +
        '<div class="log-meta">' + time + ' · 填入 ' + l.filled + ' 项 · 跳过 ' + l.skipped + ' 项 · ' + l.mode + '</div></div>';
    }).join('');
  }

  function setMsg(id, text, warn) {
    var el = $(id);
    el.textContent = text;
    el.classList.toggle('warn', !!warn);
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c];
    });
  }
  function escapeAttr(s) { return escapeHtml(s).replace(/"/g, '&quot;'); }

  init();
})();
