/**
 * verify-physical.js — 验证身高/体重/视力/户籍等字段能被解析和匹配
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
['lib/fields.js', 'lib/matcher.js', 'lib/resume-parser.js'].forEach(f => {
  vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
});

// 模拟用户 docx 简历里的字段（字段名与网申页面略有差异）
const resumeText = [
  '姓名：示例用户',
  '身高：175',
  '体重：65',
  '健康状况：良好',
  '血型：A型',
  '左眼裸视：4.6',
  '右眼裸视：4.7',
  '左眼矫正：5.0',
  '右眼矫正：5.0',
  '辨色力：正常',
  '户籍性质：农业',
  '生源地：安徽省马鞍山市含山县',
  '固定电话：0555-1234567',
  '邮编：238100',
  '通讯地址：安徽省马鞍山市含山县某某路1号',
  '专业方向：人工智能'
].join('\n');

const resume = ResumeParser.parseText(resumeText);
console.log('=== 解析结果 ===');
console.log('身高:', resume.basic.height, '| 体重:', resume.basic.weight, '| 健康:', resume.basic.health);
console.log('左眼裸视:', resume.basic.leftEyeNaked, '| 右眼矫正:', resume.basic.rightEyeCorrected, '| 辨色力:', resume.basic.colorVision);
console.log('户籍性质:', resume.basic.householdType, '| 生源地:', resume.basic.sourcePlace);
console.log('固定电话:', resume.basic.landline, '| 邮编:', resume.basic.zipCode);
console.log('通讯地址:', resume.basic.mailingAddress, '| 专业方向:', resume.education[0].majorDirection);

function f(o) {
  return Object.assign({ index: 0, element: {}, tag: 'input', type: 'text', label: '', ariaLabel: '',
    placeholder: '', name: '', id: '', dataLabel: '', title: '', parentText: '', required: false,
    value: '', visible: true, options: [] }, o);
}

// 模拟网申页面上那些字段的叫法
const cases = [
  ['身高', f({ label: '身高', name: 'height', type: 'number' }), 'basic.height'],
  ['体重', f({ label: '体重', name: 'weight', type: 'number' }), 'basic.weight'],
  ['健康状况', f({ label: '健康状况', tag: 'select', type: 'select' }), 'basic.health'],
  ['血型', f({ label: '血型', tag: 'select', type: 'select' }), 'basic.bloodType'],
  ['左眼裸视', f({ label: '左眼裸视', name: 'leftEyeVision' }), 'basic.leftEyeNaked'],
  ['右眼裸视', f({ label: '右眼裸视', name: 'rightEyeVision' }), 'basic.rightEyeNaked'],
  ['左眼矫正', f({ label: '左眼矫正', name: 'leftCorrected' }), 'basic.leftEyeCorrected'],
  ['右眼矫正', f({ label: '右眼矫正', name: 'rightCorrected' }), 'basic.rightEyeCorrected'],
  ['辨色力', f({ label: '辨色力', tag: 'select', type: 'select' }), 'basic.colorVision'],
  ['户籍性质', f({ label: '户籍性质', tag: 'select', type: 'select' }), 'basic.householdType'],
  ['生源地', f({ label: '生源地', name: 'sourcePlace' }), 'basic.sourcePlace'],
  ['固定电话', f({ label: '固定电话', name: 'landline' }), 'basic.landline'],
  ['邮编', f({ label: '邮政编码', name: 'zipcode' }), 'basic.zipCode'],
  ['通讯地址', f({ label: '通讯地址', name: 'mailingAddress' }), 'basic.mailingAddress'],
  ['专业方向', f({ label: '专业方向', name: 'majorDirection' }), 'education.majorDirection']
];

console.log('\n=== 字段匹配 ===');
let pass = 0;
cases.forEach(([name, field, expected]) => {
  const m = Matcher.matchField(field, resume, {});
  const ok = m.key === expected;
  if (ok) pass++;
  console.log((ok ? '✓' : '✗'), name.padEnd(6), '→', (m.key || '未匹配').padEnd(24),
    'score=' + m.score.toFixed(2), 'value=' + String(m.value).slice(0, 20));
});
console.log('\n身体/户籍字段识别断言:', pass + '/' + cases.length, '通过');
if (pass !== cases.length) process.exitCode = 1;
