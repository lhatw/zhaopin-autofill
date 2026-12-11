/**
 * verify-loop.js — 验证扫描不会因插件自身 UI 而累积膨胀
 * 模拟：扫描 → 面板渲染产生新 DOM → 再次扫描，字段数应保持不变
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
['lib/fields.js', 'lib/matcher.js'].forEach(f => {
  vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
});

// 模拟最小 DOM 环境（够 isSelfUI / 信号提取用）
function makeEl(tag, attrs) {
  const el = {
    tagName: tag.toUpperCase(),
    nodeType: 1,
    attributes: attrs || {},
    value: (attrs && attrs.value) || '',
    disabled: false, readOnly: false,
    parentNode: null, parentElement: null,
    isConnected: true,
    children: [],
    classList: {
      _s: new Set((attrs && attrs.class || '').split(/\s+/).filter(Boolean)),
      contains(c) { return this._s.has(c); }
    },
    getAttribute(k) { return (this.attributes[k] === undefined) ? null : this.attributes[k]; },
    setAttribute(k, v) { this.attributes[k] = v; },
    hasAttribute(k) { return this.attributes[k] !== undefined; },
    querySelector() { return null; },
    getBoundingClientRect() { return { width: 100, height: 20 }; },
    closest(sel) {
      let n = this;
      while (n) {
        if (sel.includes('#wb-autofill-host') && n.id === 'wb-autofill-host') return n;
        if (sel.includes('.wb-learn-tip') && n.classList.contains('wb-learn-tip')) return n;
        n = n.parentNode || n.host;
      }
      return null;
    }
  };
  if (attrs && attrs.id) el.id = attrs.id;
  return el;
}

// 场景 1：面板输入框应被排除
const pageInput = makeEl('input', { name: 'candidateName', label: '姓名' });
const panelHost = makeEl('div', { id: 'wb-autofill-host', 'data-wb-ui': 'panel' });
const panelInput = makeEl('input', { class: 'wb-value' });
panelInput.parentNode = panelHost;
panelHost.children = [panelInput];

// 用 querySelectorAll 返回混合节点
const fakeScope = {
  querySelectorAll(sel) {
    if (sel.includes('input')) return [pageInput, panelInput];
    return [];
  }
};

const fields1 = Matcher.scanFields(fakeScope, { limit: 400 });
console.log('第一次扫描字段数:', fields1.length, '(期望 1，面板输入框被排除)');

// 场景 2：模拟面板渲染新增更多输入框后再次扫描
const morePanelInputs = [makeEl('input', { class: 'wb-value' }), makeEl('input', { class: 'wb-pick', type: 'checkbox' })];
morePanelInputs.forEach(i => { i.parentNode = panelHost; });
panelHost.children = panelHost.children.concat(morePanelInputs);
fakeScope.querySelectorAll = function (sel) {
  if (sel.includes('input')) return [pageInput].concat(panelHost.children);
  return [];
};

const fields2 = Matcher.scanFields(fakeScope, { limit: 400 });
console.log('面板膨胀后扫描字段数:', fields2.length, '(期望仍为 1)');

const ok = fields1.length === 1 && fields2.length === 1;
console.log('\n循环防护断言:', ok ? '通过' : '失败');
if (!ok) process.exitCode = 1;
