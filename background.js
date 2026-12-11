/**
 * background.js — Manifest V3 Service Worker
 * 职责：消息中枢、简历/设置/投递记录持久化，所有数据仅存本地 chrome.storage.local
 */
'use strict';

var DEFAULT_STATE = {
  resumes: [],
  activeId: '',
  settings: {
    mode: 'all',          // all 一键全填 / incremental 增量填 / selection 选区填
    confidence: 0.72,     // 高置信度阈值
    showPanel: true,      // 是否显示悬浮确认面板
    autoScan: true        // 打开页面时是否自动扫描
  },
  logs: [],
  customFields: {}
};

function clone(o) { return JSON.parse(JSON.stringify(o)); }

chrome.runtime.onInstalled.addListener(function () {
  chrome.storage.local.get(DEFAULT_STATE, function (data) {
    var next = {};
    Object.keys(DEFAULT_STATE).forEach(function (k) {
      if (data[k] === undefined) next[k] = clone(DEFAULT_STATE[k]);
    });
    if (Object.keys(next).length) chrome.storage.local.set(next);
  });
});

function getState(callback) {
  chrome.storage.local.get(null, function (data) {
    var state = clone(DEFAULT_STATE);
    Object.keys(data || {}).forEach(function (k) { state[k] = data[k]; });
    callback(state);
  });
}

function getActiveResume(state) {
  var found = (state.resumes || []).filter(function (r) { return r.id === state.activeId; })[0];
  return found ? found.data : null;
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg || !msg.type) return false;

  switch (msg.type) {
    case 'GET_STATE':
      getState(function (state) {
        sendResponse({ ok: true, state: state, activeResume: getActiveResume(state) });
      });
      return true;

    case 'SAVE_RESUME':
      getState(function (state) {
        var resumes = state.resumes || [];
        var id = msg.id || uid();
        var existing = resumes.filter(function (r) { return r.id === id; })[0];
        var item = {
          id: id,
          name: msg.name || ('简历 ' + (resumes.length + 1)),
          data: msg.data,
          updatedAt: new Date().toISOString()
        };
        if (existing) {
          resumes = resumes.map(function (r) { return r.id === id ? item : r; });
        } else {
          resumes.push(item);
        }
        chrome.storage.local.set({ resumes: resumes, activeId: state.activeId || id }, function () {
          sendResponse({ ok: true, id: id, resumes: resumes });
        });
      });
      return true;

    case 'DELETE_RESUME':
      getState(function (state) {
        var resumes = (state.resumes || []).filter(function (r) { return r.id !== msg.id; });
        var activeId = state.activeId === msg.id ? (resumes[0] ? resumes[0].id : '') : state.activeId;
        chrome.storage.local.set({ resumes: resumes, activeId: activeId }, function () {
          sendResponse({ ok: true, resumes: resumes, activeId: activeId });
        });
      });
      return true;

    case 'SET_ACTIVE':
      chrome.storage.local.set({ activeId: msg.id }, function () { sendResponse({ ok: true }); });
      return true;

    case 'SAVE_SETTINGS':
      getState(function (state) {
        var settings = Object.assign({}, state.settings, msg.settings || {});
        chrome.storage.local.set({ settings: settings }, function () { sendResponse({ ok: true, settings: settings }); });
      });
      return true;

    case 'SAVE_CUSTOM_FIELD':
      getState(function (state) {
        var custom = Object.assign({}, state.customFields || {});
        var key = FieldsNormalize(msg.label);
        custom[key] = msg.targetKey;
        chrome.storage.local.set({ customFields: custom }, function () { sendResponse({ ok: true, customFields: custom }); });
      });
      return true;

    case 'ADD_LOG':
      getState(function (state) {
        var logs = state.logs || [];
        logs.unshift({
          id: uid(),
          url: msg.url || '',
          title: msg.title || '',
          time: new Date().toISOString(),
          filled: msg.filled || 0,
          skipped: msg.skipped || 0,
          mode: msg.mode || 'all'
        });
        logs = logs.slice(0, 100);
        chrome.storage.local.set({ logs: logs }, function () { sendResponse({ ok: true, logs: logs }); });
      });
      return true;

    case 'CLEAR_LOGS':
      chrome.storage.local.set({ logs: [] }, function () { sendResponse({ ok: true }); });
      return true;

    default:
      return false;
  }
});

// background 里不加载 fields.js，这里做一份轻量归一化，避免依赖
function FieldsNormalize(text) {
  if (!text) return '';
  return String(text).toLowerCase()
    .replace(/[\s\u00a0_\-.·:：/\\()（）\[\]【】"'《》,，。;；?？!！*#]/g, '');
}
