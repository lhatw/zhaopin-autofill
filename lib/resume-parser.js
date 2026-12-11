/**
 * resume-parser.js — 简历文本 / JSON / CSV 解析器
 * 复刻招聘盯「多种文件格式简历支持」的本地规则版（无外部依赖，离线可用）
 * PDF / Word 建议由用户在弹窗中粘贴文本；结构化 File 由 popup 用 FileReader 读入后传入
 */
(function (root) {
  'use strict';

  var Fields = root.Fields;

  function blankResume() {
    return {
      basic: { name: '', phone: '', email: '', gender: '', age: '', birthDate: '', idCard: '', city: '', politicalStatus: '', maritalStatus: '', nation: '', nativePlace: '', workYears: '', emergencyContact: '', emergencyPhone: '', qq: '', wechat: '', englishLevel: '', education: '', height: '', weight: '', health: '', bloodType: '', leftEyeNaked: '', rightEyeNaked: '', leftEyeCorrected: '', rightEyeCorrected: '', colorVision: '', householdType: '', sourcePlace: '', landline: '', zipCode: '', mailingAddress: '' },
      education: [],
      work: [],
      project: [],
      other: { expectedSalary: '', expectedCity: '', availability: '', skills: '', certificates: '', awards: '', selfIntro: '', homepage: '', github: '', expectedIndustry: '', expectedPosition: '', reason: '', reference: '', attachment: '' },
      customFields: {}
    };
  }

  /**
   * 从「字段：值」形式的文本中取值
   */
  function labeledValue(lines, labels) {
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      for (var j = 0; j < labels.length; j++) {
        var re = new RegExp('^' + labels[j] + '\\s*[:：]\\s*(.+)$');
        var m = line.match(re);
        if (m) return m[1].trim();
      }
    }
    return '';
  }

  /**
   * 抽取日期区间，如 2020.09-2024.06 / 2020年9月 至 2024年6月
   */
  function extractDateRange(text) {
    var re = /((?:19|20)\d{2})\s*[.\-/年]\s*(\d{1,2})\s*月?\s*(?:-|~|—|至|到)\s*((?:19|20)\d{2})?\s*[.\-/年]?\s*(\d{1,2})?/;
    var m = text.match(re);
    if (!m) return { start: '', end: '' };
    return {
      start: m[1] + '-' + ('0' + m[2]).slice(-2),
      end: (m[3] || m[1]) + '-' + ('0' + (m[4] || m[2])).slice(-2)
    };
  }

  // 支持识别的「字段：值」键名（长的放前面，避免短名抢先匹配）
  var LABEL_KEYS = [
    '姓名', '名字', '性别', '年龄', '出生日期', '生日',
    '手机号码', '手机号', '移动电话', '联系电话', '电话',
    '电子邮箱', '邮件地址', '邮箱',
    '身份证号', '身份证号码', '现居地', '所在城市', '居住地', '城市', '政治面貌', '婚姻状况',
    '毕业院校', '院校名称', '学校', '学历', '学位', '所学专业', '专业',
    '入学时间', '入学日期', '毕业时间', '毕业日期',
    '公司名称', '公司', '工作单位', '任职单位', '实习公司', '职位', '岗位', '职务', '入职时间', '离职时间',
    '项目名称', '项目角色', '项目描述',
    '期望薪资', '薪资期望', '期望薪酬', '期望城市', '意向城市', '期望工作城市',
    '到岗时间', '可到岗时间', '专业技能', '技能', '证书', '获奖情况', '奖项',
    '个人主页', '主页', '博客', 'GitHub', 'github', '自我评价', '自我介绍',
    '民族', '籍贯', '户籍所在地', '工作年限', '工龄', '从业年限', '紧急联系人', '紧急联系人电话',
    'QQ', 'qq', '微信', '英语水平', '英语等级', '外语水平', '最高学历', '文化程度',
    '期望行业', '意向行业', '期望职位', '意向职位', '求职意向', '离职原因', '推荐人',
    '身高', '体重', '健康状况', '健康情况', '身体情况', '血型',
    '左眼裸视', '右眼裸视', '左眼裸眼视力', '右眼裸眼视力', '左裸视', '右裸视',
    '左眼矫正', '右眼矫正', '左眼矫正视力', '右眼矫正视力', '辨色力', '色觉',
    '户籍性质', '户口性质', '户籍类型', '生源地', '生源所在地',
    '固定电话', '座机', '家庭电话', '邮编', '邮政编码', '通讯地址', '通信地址', '联系地址',
    '专业方向', '研究方向'
  ];

  /**
   * 纯文本规则解析：两阶段
   * 阶段 1 把「字段：值」收集成字典；阶段 2 合并成一条简历档案，避免每行生成一条空记录
   */
  function parseText(text) {
    var r = blankResume();
    if (!text) return r;
    var lines = String(text).split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    var full = lines.join('\n');

    // ---- 阶段 1：收集「字段：值」----
    var kv = {};
    lines.forEach(function (line) {
      for (var i = 0; i < LABEL_KEYS.length; i++) {
        var m = line.match(new RegExp('^' + LABEL_KEYS[i] + '\\s*[:：]\\s*(.+)$'));
        if (m) { kv[LABEL_KEYS[i]] = m[1].trim(); break; }
      }
    });

    // ---- 阶段 2：基本信息 ----
    var phoneM = full.match(/(?<!\d)1[3-9]\d{9}(?!\d)/) || full.match(/(?<!\d)(\d{3}[- ]?\d{8})(?!\d)/);
    var idM = full.match(/(?<!\d)(\d{17}[\dXx])(?!\d)/);
    var ageM = full.match(/年龄\s*[:：]\s*(\d{1,3})/);
    var genderM = full.match(/性别\s*[:：]\s*([男女])/);
    var urlM = full.match(/https?:\/\/[^\s，,。]+/);
    var ghM = full.match(/github\.com\/[\w.\-]+/i);

    r.basic.name = kv['姓名'] || kv['名字'] || (lines[0] && /^[\u4e00-\u9fa5]{2,4}$/.test(lines[0]) ? lines[0] : '');
    r.basic.phone = kv['手机号码'] || kv['手机号'] || kv['联系电话'] || kv['移动电话'] || kv['电话'] || (phoneM ? phoneM[0].replace(/[ -]/g, '') : '');
    r.basic.email = kv['电子邮箱'] || kv['邮件地址'] || kv['邮箱'] || ((full.match(/[\w.\-+]+@[\w.\-]+\.[a-zA-Z]{2,}/) || [])[0] || '');
    r.basic.gender = kv['性别'] || (genderM ? genderM[1] : '');
    r.basic.age = kv['年龄'] || (ageM ? ageM[1] : '');
    r.basic.birthDate = kv['出生日期'] || kv['生日'] || '';
    r.basic.idCard = kv['身份证号'] || kv['身份证号码'] || (idM ? idM[1] : '');
    r.basic.city = kv['现居地'] || kv['所在城市'] || kv['居住地'] || kv['城市'] || '';
    r.basic.politicalStatus = kv['政治面貌'] || '';
    r.basic.maritalStatus = kv['婚姻状况'] || '';

    // ---- 阶段 3：教育经历（合并为一条，其余学校行作为补充条目）----
    var school = kv['毕业院校'] || kv['院校名称'] || kv['学校'] ||
      ((full.match(/[\u4e00-\u9fa5A-Za-z]{2,20}(?:大学|学院)/) || [])[0] || '');
    var degree = kv['学历'] || kv['学位'] ||
      ((full.match(/博士研究生|硕士研究生|博士|硕士|本科|大专|高中/) || [])[0] || '');
    var major = kv['所学专业'] || kv['专业'] ||
      ((full.match(/专业\s*[:：]\s*([\u4e00-\u9fa5A-Za-z]{2,20})/) || [])[1] || '');
    var eduRange = extractDateRange([kv['入学时间'] || kv['入学日期'], kv['毕业时间'] || kv['毕业日期']].filter(Boolean).join(' 至 '));
    r.education.push({
      school: school, degree: degree, major: major,
      startDate: kv['入学时间'] || kv['入学日期'] || eduRange.start,
      endDate: kv['毕业时间'] || kv['毕业日期'] || eduRange.end,
      desc: ''
    });
    lines.forEach(function (line) {
      if (/^(?:学校|毕业院校|院校名称|入学|毕业|学历|学位|专业|所学专业)\s*[:：]/.test(line)) return;
      var extra = (line.match(/([\u4e00-\u9fa5A-Za-z]{2,20}(?:大学|学院))/) || [])[0];
      if (extra && extra !== school) {
        r.education.push({ school: extra, degree: '', major: '', startDate: '', endDate: '', desc: '' });
      }
    });

    // ---- 阶段 4：工作 / 实习 ----
    var company = kv['公司名称'] || kv['公司'] || kv['工作单位'] || kv['任职单位'] || kv['实习公司'] ||
      ((full.match(/[\u4e00-\u9fa5A-Za-z]{2,25}(?:有限责任公司|有限公司|集团)/) || [])[0] || '');
    var position = kv['职位'] || kv['岗位'] || kv['职务'] ||
      ((full.match(/(?:担任|任)\s*([\u4e00-\u9fa5A-Za-z]{2,15})/) || [])[1] || '');
    var workRange = extractDateRange([kv['入职时间'], kv['离职时间']].filter(Boolean).join(' 至 '));
    r.work.push({
      company: company, position: position,
      startDate: kv['入职时间'] || workRange.start,
      endDate: kv['离职时间'] || workRange.end,
      desc: ''
    });

    // ---- 阶段 5：求职意向 / 其他 ----
    var skillKeys = ['Java', 'Python', 'JavaScript', 'TypeScript', 'React', 'Vue', 'C++', 'Go', 'SQL', 'MySQL', 'Redis', 'Git', 'Linux', 'SpringBoot', '产品', '设计', '数据分析', '英语', 'CET'];
    var skillLines = lines.filter(function (l) {
      return skillKeys.some(function (k) { return l.toLowerCase().indexOf(k.toLowerCase()) !== -1; });
    });
    r.other.expectedSalary = kv['期望薪资'] || kv['薪资期望'] || kv['期望薪酬'] || '';
    r.other.expectedCity = kv['期望城市'] || kv['意向城市'] || kv['期望工作城市'] || '';
    r.other.availability = kv['到岗时间'] || kv['可到岗时间'] || '';
    r.other.skills = kv['专业技能'] || kv['技能'] || (skillLines.length ? skillLines.join('、').slice(0, 500) : '');
    r.other.certificates = kv['证书'] || '';
    r.other.awards = kv['获奖情况'] || kv['奖项'] || '';
    r.other.selfIntro = kv['自我评价'] || kv['自我介绍'] || '';
    r.other.homepage = kv['个人主页'] || kv['主页'] || kv['博客'] || (urlM && !/github/i.test(urlM[0]) ? urlM[0] : '');
    r.other.github = kv['GitHub'] || kv['github'] || (ghM ? 'https://' + ghM[0] : '');

    // 扩展字段
    r.basic.nation = kv['民族'] || '';
    r.basic.nativePlace = kv['籍贯'] || kv['户籍所在地'] || '';
    r.basic.workYears = kv['工作年限'] || kv['工龄'] || kv['从业年限'] || '';
    r.basic.emergencyContact = kv['紧急联系人'] || '';
    r.basic.emergencyPhone = kv['紧急联系人电话'] || '';
    r.basic.qq = kv['QQ'] || kv['qq'] || '';
    r.basic.wechat = kv['微信'] || '';
    r.basic.englishLevel = kv['英语水平'] || kv['英语等级'] || kv['外语水平'] || '';
    r.basic.education = kv['最高学历'] || kv['文化程度'] || r.education[0].degree || '';
    r.other.expectedIndustry = kv['期望行业'] || kv['意向行业'] || '';
    r.other.expectedPosition = kv['期望职位'] || kv['意向职位'] || kv['求职意向'] || '';
    r.other.reason = kv['离职原因'] || '';
    r.other.reference = kv['推荐人'] || '';

    // 身体 / 体检信息
    r.basic.height = kv['身高'] || '';
    r.basic.weight = kv['体重'] || '';
    r.basic.health = kv['健康状况'] || kv['健康情况'] || kv['身体情况'] || '';
    r.basic.bloodType = kv['血型'] || '';
    r.basic.leftEyeNaked = kv['左眼裸视'] || kv['左眼裸眼视力'] || kv['左裸视'] || '';
    r.basic.rightEyeNaked = kv['右眼裸视'] || kv['右眼裸眼视力'] || kv['右裸视'] || '';
    r.basic.leftEyeCorrected = kv['左眼矫正'] || kv['左眼矫正视力'] || '';
    r.basic.rightEyeCorrected = kv['右眼矫正'] || kv['右眼矫正视力'] || '';
    r.basic.colorVision = kv['辨色力'] || kv['色觉'] || '';

    // 户籍 / 联系补充
    r.basic.householdType = kv['户籍性质'] || kv['户口性质'] || kv['户籍类型'] || '';
    r.basic.sourcePlace = kv['生源地'] || kv['生源所在地'] || '';
    r.basic.landline = kv['固定电话'] || kv['座机'] || kv['家庭电话'] || '';
    r.basic.zipCode = kv['邮编'] || kv['邮政编码'] || '';
    r.basic.mailingAddress = kv['通讯地址'] || kv['通信地址'] || kv['联系地址'] || '';

    // 教育补充
    var majorDirection = kv['专业方向'] || kv['研究方向'] || '';
    if (majorDirection && r.education.length) r.education[0].majorDirection = majorDirection;
    return r;
  }

  /**
   * 解析 CSV / 结构化表：支持 key,value 两列，或第一行表头
   */
  function parseCSV(text) {
    var r = blankResume();
    var rows = String(text).split(/\r?\n/).filter(function (l) { return l.trim(); }).map(function (line) {
      return line.split(/[,\t]/).map(function (c) { return c.replace(/^"|"$/g, '').trim(); });
    });
    if (!rows.length) return r;
    var isKeyValue = rows[0].length === 2 && Fields.getResumeValue(r, Fields.normalize(rows[0][0])) === '';
    rows.forEach(function (row) {
      var key = Fields.normalize(row[0]);
      var value = row[1] || '';
      if (!key || !value) return;
      if (key.indexOf('name') !== -1 || key.indexOf('姓名') !== -1) r.basic.name = value;
      else if (key.indexOf('phone') !== -1 || key.indexOf('手机') !== -1 || key.indexOf('电话') !== -1) r.basic.phone = value;
      else if (key.indexOf('email') !== -1 || key.indexOf('邮箱') !== -1) r.basic.email = value;
      else if (key.indexOf('school') !== -1 || key.indexOf('学校') !== -1 || key.indexOf('院校') !== -1) { r.education[0] = r.education[0] || {}; r.education[0].school = value; }
      else if (key.indexOf('degree') !== -1 || key.indexOf('学历') !== -1) { r.education[0] = r.education[0] || {}; r.education[0].degree = value; }
      else if (key.indexOf('major') !== -1 || key.indexOf('专业') !== -1) { r.education[0] = r.education[0] || {}; r.education[0].major = value; }
      else if (key.indexOf('company') !== -1 || key.indexOf('公司') !== -1) { r.work[0] = r.work[0] || {}; r.work[0].company = value; }
      else if (key.indexOf('position') !== -1 || key.indexOf('职位') !== -1) { r.work[0] = r.work[0] || {}; r.work[0].position = value; }
      else if (key.indexOf('salary') !== -1 || key.indexOf('薪资') !== -1) r.other.expectedSalary = value;
      else r.customFields[key] = value;
    });
    return r;
  }

  /**
   * 统一入口：按文件名 / 内容自动选择解析器
   */
  function parse(fileName, content) {
    var name = (fileName || '').toLowerCase();
    if (name.endsWith('.json')) {
      try {
        var obj = JSON.parse(content);
        return normalizeProfile(obj);
      } catch (e) {
        return blankResume();
      }
    }
    if (name.endsWith('.csv') || name.endsWith('.tsv')) return parseCSV(content);
    return parseText(content);
  }

  /**
   * 把外部 JSON 补齐为标准结构，防止缺字段
   */
  function normalizeProfile(obj) {
    var base = blankResume();
    if (!obj || typeof obj !== 'object') return base;
    ['basic', 'other', 'customFields'].forEach(function (group) {
      if (obj[group] && typeof obj[group] === 'object') {
        Object.keys(base[group]).forEach(function (k) {
          if (obj[group][k] != null) base[group][k] = obj[group][k];
        });
        if (group === 'customFields') base.customFields = obj.customFields;
      }
    });
    ['education', 'work', 'project'].forEach(function (group) {
      if (Array.isArray(obj[group]) && obj[group].length) base[group] = obj[group];
    });
    return base;
  }

  root.ResumeParser = {
    blankResume: blankResume,
    parse: parse,
    parseText: parseText,
    parseCSV: parseCSV,
    normalizeProfile: normalizeProfile
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
