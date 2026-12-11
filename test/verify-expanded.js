/**
 * verify-expanded.js — 验证增强后的字段识别覆盖面
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
['lib/fields.js', 'lib/matcher.js', 'lib/resume-parser.js'].forEach(f => {
  vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
});

const sample = [
  '姓名：王五', '手机号：13700002222', '邮箱：wangwu@example.com', '性别：男',
  '民族：汉族', '籍贯：浙江杭州', '工作年限：5年', 'QQ：12345678', '微信：wangwu55',
  '英语水平：CET-6', '紧急联系人：王父', '紧急联系人电话：13600003333',
  '学校：浙江大学', '学历：本科', '专业：软件工程',
  '公司：杭州某某网络科技有限公司', '职位：前端工程师',
  '期望薪资：25K', '期望行业：互联网', '期望职位：前端开发工程师',
  '离职原因：寻求更大发展空间', '专业技能：JavaScript、React、Node.js'
].join('\n');
const resume = ResumeParser.parseText(sample);

function f(o) {
  return Object.assign({
    index: 0, element: {}, tag: 'input', type: 'text', label: '', ariaLabel: '',
    placeholder: '', name: '', id: '', dataLabel: '', title: '', parentText: '',
    required: false, value: '', visible: true, options: []
  }, o);
}

const cases = [
  ['姓名', f({ label: '请输入您的真实姓名', name: 'candidateName' }), 'basic.name'],
  ['手机', f({ label: '手机号码', name: 'ph' }), 'basic.phone'],
  ['邮箱', f({ placeholder: '请输入常用邮箱', name: 'emailAddr' }), 'basic.email'],
  ['性别', f({ label: '性别', type: 'radio', tag: 'input' }), 'basic.gender'],
  ['民族', f({ label: '民族', tag: 'select', type: 'select' }), 'basic.nation'],
  ['籍贯', f({ dataLabel: '户籍所在地', name: 'native' }), 'basic.nativePlace'],
  ['工作年限', f({ label: '工作年限', type: 'number' }), 'basic.workYears'],
  ['QQ', f({ label: 'QQ号码', name: 'qq' }), 'basic.qq'],
  ['微信', f({ ariaLabel: '微信号', name: 'wechatId' }), 'basic.wechat'],
  ['英语', f({ label: '英语等级', tag: 'select', type: 'select' }), 'basic.englishLevel'],
  ['紧急联系人', f({ label: '紧急联系人', name: 'emergencyName' }), 'basic.emergencyContact'],
  ['紧急电话', f({ label: '紧急联系人电话', name: 'emergencyPhone' }), 'basic.emergencyPhone'],
  ['学校', f({ label: '毕业院校', name: 'schoolName' }), 'education.school'],
  ['学历', f({ label: '最高学历', tag: 'select', type: 'select' }), 'education.degree'],
  ['公司', f({ label: '任职单位', name: 'employer' }), 'work.company'],
  ['职位', f({ label: '担任职位', name: 'positionApplied' }), 'work.position'],
  ['期望薪资', f({ placeholder: '薪资期望', name: 'expectedPay' }), 'other.expectedSalary'],
  ['期望行业', f({ label: '意向行业', name: 'industry' }), 'other.expectedIndustry'],
  ['离职原因', f({ label: '离职原因', tag: 'textarea', type: 'textarea' }), 'other.reason'],
  ['技能', f({ label: '技能清单', tag: 'textarea', type: 'textarea' }), 'other.skills']
];

console.log('=== 增强后字段识别 ===');
let pass = 0;
cases.forEach(([name, field, expected]) => {
  const m = Matcher.matchField(field, resume, {});
  const ok = m.key === expected;
  if (ok) pass++;
  console.log((ok ? '✓' : '✗'), name.padEnd(6), '→', (m.key || '未匹配').padEnd(26),
    'score=' + m.score.toFixed(2), 'value=' + String(m.value).slice(0, 18));
});
console.log('\n识别断言:', pass + '/' + cases.length, '通过');
console.log('解析字段示例 — 民族:', resume.basic.nation, '| 籍贯:', resume.basic.nativePlace,
  '| 工作年限:', resume.basic.workYears, '| 期望行业:', resume.other.expectedIndustry);
if (pass < cases.length * 0.85) process.exitCode = 1;
