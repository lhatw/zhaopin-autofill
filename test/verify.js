/**
 * verify.js — Node 环境下验证匹配引擎与简历解析器（不涉及 DOM）
 * 运行：node test/verify.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
function load(file) {
  const code = fs.readFileSync(path.join(root, file), 'utf8');
  vm.runInThisContext(code, { filename: file });
}
load('lib/fields.js');
load('lib/matcher.js');
load('lib/resume-parser.js');

const sampleText = [
  '姓名：示例用户', '性别：男', '手机号：13800000000', '邮箱：user@example.com',
  '现居地：北京', '期望薪资：20K', '学校：清华大学', '学历：本科',
  '专业：计算机科学与技术', '入学时间：2020.09', '毕业时间：2024.06',
  '公司：北京某某科技有限公司', '职位：后端开发实习生',
  '专业技能：Java、Python、SpringBoot', 'GitHub：https://github.com/example'
].join('\n');

const resume = ResumeParser.parseText(sampleText);
console.log('=== 简历解析结果 ===');
console.log('姓名:', resume.basic.name, '| 手机:', resume.basic.phone, '| 邮箱:', resume.basic.email);
console.log('学校:', resume.education[0] && resume.education[0].school,
  '| 学历:', resume.education[0] && resume.education[0].degree,
  '| 专业:', resume.education[0] && resume.education[0].major);
console.log('公司:', resume.work[0] && resume.work[0].company,
  '| 职位:', resume.work[0] && resume.work[0].position,
  '| 期望薪资:', resume.other.expectedSalary);

function field(o) {
  return Object.assign({
    index: 0, element: {}, tag: 'input', type: 'text', label: '', ariaLabel: '',
    placeholder: '', name: '', id: '', parentText: '', required: false,
    value: '', visible: true, options: []
  }, o);
}

// 模拟测试页上那些不统一的字段命名
const fields = [
  field({ label: '姓名', name: 'candidateName' }),
  field({ label: '手机号码', name: 'phoneNumber' }),
  field({ label: '电子邮箱', name: 'emailAddress' }),
  field({ label: '现居地', name: 'currentCity' }),
  field({ label: '毕业院校', name: 'schoolName' }),
  field({ label: '所学专业', name: 'majorName' }),
  field({ label: '最高学历', tag: 'select', type: 'select' }),
  field({ label: '入学日期', name: 'enrollDate', placeholder: 'YYYY-MM-DD' }),
  field({ label: '任职单位', name: 'employer' }),
  field({ label: '担任职位', name: 'jobTitle' }),
  field({ label: '薪资期望', name: 'expectedPay' }),
  field({ label: '意向城市', name: 'desiredCity' }),
  field({ label: '岗位职责', tag: 'textarea', type: 'textarea' }),
  field({ label: '个人主页', name: 'homepageUrl' })
];

console.log('\n=== 字段语义匹配结果 ===');
Matcher.matchAll(fields, resume, {});
fields.forEach((f, i) => {
  const m = f.match;
  console.log(String(i + 1).padStart(2), f.label.padEnd(6), '→', (m.key || '未匹配').padEnd(24),
    'score=' + m.score.toFixed(2), 'value=' + String(m.value).slice(0, 28));
});

const expectations = [
  ['姓名', 'basic.name'], ['手机号码', 'basic.phone'], ['电子邮箱', 'basic.email'],
  ['毕业院校', 'education.school'], ['所学专业', 'education.major'],
  ['任职单位', 'work.company'], ['担任职位', 'work.position'], ['薪资期望', 'other.expectedSalary']
];
let pass = 0;
expectations.forEach(([label, key]) => {
  const f = fields.find(x => x.label === label);
  if (f && f.match.key === key) pass++;
  else console.log('  ✗ 期望', label, '→', key, '实际', f && f.match.key);
});
console.log('\n匹配断言:', pass + '/' + expectations.length, '通过');

console.log('\n=== 日期格式 ===');
console.log('2020.09 →', Matcher.formatDate('2020.09', 'YYYY-MM-DD'));
console.log('2024年6月 →', Matcher.formatDate('2024年6月', 'YYYY年MM月DD日'));
console.log('2023.09.01 →', Matcher.formatDate('2023.09.01', 'MM/DD/YYYY'));

if (pass !== expectations.length) process.exitCode = 1;
