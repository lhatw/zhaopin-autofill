/**
 * verify-docx.js — 在 Node 中验证 docx 解析链路
 * 运行：node test/verify-docx.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
['lib/fields.js', 'lib/resume-parser.js', 'lib/docx-parser.js'].forEach(f => {
  vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
});

const buf = fs.readFileSync(path.join(__dirname, 'sample-resume.docx'));
const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);

DocxParser.parse(ab).then(text => {
  console.log('=== docx 提取文本 ===');
  console.log(text);
  const r = ResumeParser.parseText(text);
  console.log('\n=== 交给简历解析器后 ===');
  console.log('姓名:', r.basic.name, '| 手机:', r.basic.phone, '| 邮箱:', r.basic.email);
  console.log('学校:', r.education[0].school, '| 学历:', r.education[0].degree, '| 专业:', r.education[0].major);
  console.log('公司:', r.work[0].company, '| 职位:', r.work[0].position);
  console.log('薪资:', r.other.expectedSalary, '| 技能:', r.other.skills);

  const checks = [
    ['姓名', r.basic.name === '示例用户'],
    ['手机', r.basic.phone === '13800000000'],
    ['学校', r.education[0].school === '北京大学'],
    ['公司', r.work[0].company === '上海测试科技有限公司'],
    ['技能', /Python/.test(r.other.skills)]
  ];
  const pass = checks.filter(c => c[1]).length;
  console.log('\n断言:', pass + '/' + checks.length, '通过');
  if (pass !== checks.length) process.exitCode = 1;
}).catch(err => {
  console.error('解析失败:', err.message);
  process.exitCode = 1;
});
