/**
 * docx-parser.js — 本地解析 .docx（OOXML / ZIP），提取正文文本
 * 不依赖任何第三方库：手写轻量 ZIP 读取 + DecompressionStream('deflate-raw')
 * 解析结果与纯文本简历走同一个 ResumeParser.parseText
 */
(function (root) {
  'use strict';

  function u16(bytes, offset) {
    return (bytes[offset] | (bytes[offset + 1] << 8)) >>> 0;
  }

  function u32(bytes, offset) {
    return ((bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16)) +
      (bytes[offset + 3] * 0x1000000)) >>> 0;
  }

  function findSignature(bytes, signature, fromEnd) {
    var max = bytes.length - 4;
    if (fromEnd) {
      for (var i = max; i >= 0 && i >= max - 66000; i--) {
        if (u32(bytes, i) === signature) return i;
      }
    } else {
      for (var j = 0; j <= max; j++) {
        if (u32(bytes, j) === signature) return j;
      }
    }
    return -1;
  }

  function decodeXml(s) {
    return String(s)
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'").replace(/&amp;/g, '&')
      .replace(/&#x([0-9a-f]+);/gi, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
      .replace(/&#(\d+);/g, function (m, d) { return String.fromCharCode(+d); });
  }

  /**
   * 从 document.xml 提取段落文本（包含表格内的 w:p）
   */
  function extractText(xml) {
    var s = String(xml);
    s = s.replace(/<w:tab\b[^>]*\/>/g, '\t').replace(/<w:br\b[^>]*\/>/g, '\n');
    var paragraphs = s.match(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g) || [];
    var lines = [];
    paragraphs.forEach(function (p) {
      var parts = p.match(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g) || [];
      var line = parts.map(function (t) {
        return decodeXml(t.replace(/^<w:t[^>]*>/, '').replace(/<\/w:t>$/, ''));
      }).join('');
      lines.push(line);
    });
    return lines.join('\n');
  }

  /**
   * 从 ZIP 中读取指定文件（仅处理 docx 所需的单条目）
   */
  function readZipEntry(arrayBuffer, wantedName) {
    var bytes = new Uint8Array(arrayBuffer);
    var eocd = findSignature(bytes, 0x06054b50, true);
    if (eocd < 0) throw new Error('不是有效的 docx 文件（找不到 ZIP 目录）');

    var entries = u16(bytes, eocd + 10);
    var cdOffset = u32(bytes, eocd + 16);
    var pos = cdOffset;
    var found = null;

    for (var i = 0; i < entries && pos + 46 <= bytes.length; i++) {
      if (u32(bytes, pos) !== 0x02014b50) break;
      var method = u16(bytes, pos + 10);
      var compSize = u32(bytes, pos + 20);
      var nameLen = u16(bytes, pos + 28);
      var extraLen = u16(bytes, pos + 30);
      var commentLen = u16(bytes, pos + 32);
      var localOffset = u32(bytes, pos + 42);
      var name = new TextDecoder('utf-8').decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
      if (name === wantedName) {
        found = { method: method, compSize: compSize, localOffset: localOffset };
        break;
      }
      pos += 46 + nameLen + extraLen + commentLen;
    }
    if (!found) throw new Error('docx 中找不到 ' + wantedName);

    var lp = found.localOffset;
    if (u32(bytes, lp) !== 0x04034b50) throw new Error('docx 条目头损坏');
    var localNameLen = u16(bytes, lp + 26);
    var localExtraLen = u16(bytes, lp + 28);
    var dataStart = lp + 30 + localNameLen + localExtraLen;
    var compressed = bytes.subarray(dataStart, dataStart + found.compSize);

    if (found.method === 0) return Promise.resolve(new TextDecoder('utf-8').decode(compressed));
    if (found.method !== 8) return Promise.reject(new Error('不支持的压缩方式：' + found.method));

    if (typeof DecompressionStream === 'undefined') {
      return Promise.reject(new Error('当前浏览器不支持解压 docx，请另存为 .txt 后导入'));
    }

    var stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(stream).arrayBuffer().then(function (buf) {
      return new TextDecoder('utf-8').decode(new Uint8Array(buf));
    });
  }

  /**
   * 公开入口：ArrayBuffer → 纯文本
   */
  function parse(arrayBuffer) {
    return readZipEntry(arrayBuffer, 'word/document.xml').then(extractText);
  }

  root.DocxParser = { parse: parse, extractText: extractText };
})(typeof globalThis !== 'undefined' ? globalThis : this);
