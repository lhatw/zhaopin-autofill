/**
 * fields.js — 标准简历字段 Schema、别名词典与文本归一化工具
 * 复刻招聘盯「字段语义映射」的第一部分：把五花八门的字段命名还原成标准词汇
 */
(function (root) {
  'use strict';

  // 标准字段定义：key 为简历 JSON 中的路径，aliases 为页面上可能出现的叫法
  var FIELD_SCHEMA = [
    // ---- 基本信息 ----
    { key: 'basic.name', label: '姓名', group: 'basic', type: 'text', aliases: ['姓名', '名字', '真实姓名', '候选人姓名', '您的姓名', '本人姓名', 'name', 'fullname', 'full name', 'username'] },
    { key: 'basic.phone', label: '手机号', group: 'basic', type: 'text', aliases: ['手机号', '手机号码', '联系电话', '联系电话号码', '电话', '手机', '联系方式', '手机号码', '移动电话', 'phone', 'mobile', 'tel', 'telephone', 'cellphone', 'cell', 'ph', 'phno'] },
    { key: 'basic.email', label: '邮箱', group: 'basic', type: 'text', aliases: ['邮箱', '电子邮箱', '电子邮件', '邮件地址', '邮箱地址', 'email', 'emailaddress', 'email address', 'mail', 'e-mail'] },
    { key: 'basic.gender', label: '性别', group: 'basic', type: 'radio', aliases: ['性别', 'gender', 'sex'] },
    { key: 'basic.age', label: '年龄', group: 'basic', type: 'number', aliases: ['年龄', 'age'] },
    { key: 'basic.birthDate', label: '出生日期', group: 'basic', type: 'date', aliases: ['出生日期', '出生年月', '生日', '出生时间', 'birthdate', 'birthday', 'birth', 'dateofbirth'] },
    { key: 'basic.idCard', label: '身份证号', group: 'basic', type: 'text', aliases: ['身份证号', '身份证号码', '身份证', '证件号码', '证件号', 'idcard', 'idnumber', 'idno'] },
    { key: 'basic.city', label: '现居地', group: 'basic', type: 'text', aliases: ['现居地', '所在城市', '居住地', '当前城市', '目前居住地', '常住地址', 'city', 'location', 'address', 'residence'] },
    { key: 'basic.politicalStatus', label: '政治面貌', group: 'basic', type: 'select', aliases: ['政治面貌', '政治背景', '政治身份', 'politicalstatus', 'political'] },
    { key: 'basic.maritalStatus', label: '婚姻状况', group: 'basic', type: 'select', aliases: ['婚姻状况', '婚否', '已婚未婚', 'maritalstatus', 'marital'] },

    // ---- 教育经历 ----
    { key: 'education.school', label: '学校', group: 'education', type: 'text', aliases: ['学校', '毕业院校', '院校名称', '就读学校', '毕业学校', '学校名称', '高等院校', '所在院校', 'school', 'university', 'college', 'institute'] },
    { key: 'education.degree', label: '学历', group: 'education', type: 'select', aliases: ['学历', '最高学历', '学位', '学历层次', 'degree', 'education', 'academic'] },
    { key: 'education.major', label: '专业', group: 'education', type: 'text', aliases: ['专业', '所学专业', '专业名称', '学习专业', 'major', 'specialty', 'subject'] },
    { key: 'education.startDate', label: '入学时间', group: 'education', type: 'date', aliases: ['入学时间', '入学日期', '入学年月', '就读起始时间', '开始时间', '入学', 'startdate', 'starttime', 'entrance'] },
    { key: 'education.endDate', label: '毕业时间', group: 'education', type: 'date', aliases: ['毕业时间', '毕业日期', '毕年月', '结束时间', '毕业', 'enddate', 'endtime', 'graduation', 'graduate'] },

    // ---- 工作 / 实习 ----
    { key: 'work.company', label: '公司名称', group: 'work', type: 'text', aliases: ['公司名称', '公司', '工作单位', '任职单位', '实习公司', '就职公司', '企业名称', 'employer', 'company', 'organization', 'org'] },
    { key: 'work.position', label: '职位', group: 'work', type: 'text', aliases: ['职位', '岗位', '职务', '担任职位', '应聘岗位', '职位名称', 'position', 'title', 'jobtitle', 'job'] },
    { key: 'work.startDate', label: '入职时间', group: 'work', type: 'date', aliases: ['入职时间', '入职日期', '工作起始时间', '开始时间', '任职开始', 'startdate', 'starttime', 'from'] },
    { key: 'work.endDate', label: '离职时间', group: 'work', type: 'date', aliases: ['离职时间', '离职日期', '工作结束时间', '结束时间', '任职结束', 'enddate', 'endtime', 'to'] },
    { key: 'work.desc', label: '工作内容', group: 'work', type: 'textarea', aliases: ['工作内容', '工作职责', '工作描述', '岗位职责', '工作内容描述', '主要业绩', '职责描述', 'description', 'responsibility', 'duties'] },

    // ---- 项目 ----
    { key: 'project.name', label: '项目名称', group: 'project', type: 'text', aliases: ['项目名称', '项目', 'projectname', 'project'] },
    { key: 'project.role', label: '项目角色', group: 'project', type: 'text', aliases: ['项目角色', '担任角色', '在项目中的角色', 'role', 'projectrole'] },
    { key: 'project.desc', label: '项目描述', group: 'project', type: 'textarea', aliases: ['项目描述', '项目经历', '项目内容', '项目职责', '项目成果', 'projectdescription', 'projectdesc'] },

    // ---- 求职意向 / 其他 ----
    { key: 'other.expectedSalary', label: '期望薪资', group: 'other', type: 'text', aliases: ['期望薪资', '薪资期望', '期望薪酬', '期望月薪', '税前月薪', '薪资要求', '待遇要求', 'salary', 'expectedsalary', 'pay'] },
    { key: 'other.expectedCity', label: '期望城市', group: 'other', type: 'text', aliases: ['期望工作城市', '意向城市', '期望城市', '工作意向地', '求职意向城市', 'desiredcity', 'expectedcity'] },
    { key: 'other.availability', label: '到岗时间', group: 'other', type: 'text', aliases: ['到岗时间', '入职时间', '可入职时间', '最快到岗时间', '可到岗日期', 'available', 'availability', 'onboard'] },
    { key: 'other.skills', label: '专业技能', group: 'other', type: 'textarea', aliases: ['专业技能', '技能', '技能特长', '技能清单', '专业技能描述', 'skills', 'skill', 'abilities'] },
    { key: 'other.certificates', label: '证书', group: 'other', type: 'text', aliases: ['证书', '资格证书', '获得证书', '证书名称', 'certificates', 'certification', 'cert'] },
    { key: 'other.awards', label: '获奖情况', group: 'other', type: 'textarea', aliases: ['获奖情况', '获奖', '奖项', '荣誉', '所获荣誉', '奖励', 'awards', 'honors'] },
    { key: 'other.selfIntro', label: '自我评价', group: 'other', type: 'textarea', aliases: ['自我评价', '自我介绍', '个人简介', '自我描述', '个人评价', '关于我', 'summary', 'selfintroduction', 'profile', 'aboutme'] },
    { key: 'other.homepage', label: '个人主页', group: 'other', type: 'text', aliases: ['个人主页', '个人网站', '博客地址', '作品集', '主页', 'homepage', 'website', 'portfolio', 'blog'] },
    { key: 'other.github', label: 'GitHub', group: 'other', type: 'text', aliases: ['github', 'git地址', '代码仓库', '开源地址', 'gitlab'] },

    // ---- 扩展字段：国内网申高频项 ----
    { key: 'basic.nation', label: '民族', group: 'basic', type: 'text', aliases: ['民族', '民族成份', 'nation', 'nationality', 'ethnic'] },
    { key: 'basic.nativePlace', label: '籍贯', group: 'basic', type: 'text', aliases: ['籍贯', '户籍所在地', '户籍地', '祖籍', ' hometown', 'nativeplace', 'birthplace'] },
    { key: 'basic.workYears', label: '工作年限', group: 'basic', type: 'number', aliases: ['工作年限', '工作经验年限', '工龄', '从业年限', 'workexperience', 'yearsofexperience', 'experience'] },
    { key: 'basic.emergencyContact', label: '紧急联系人', group: 'basic', type: 'text', aliases: ['紧急联系人', '联系人姓名', '应急联系人', 'emergencycontact', 'reference'] },
    { key: 'basic.emergencyPhone', label: '紧急联系电话', group: 'basic', type: 'text', aliases: ['紧急联系人电话', '紧急联系电话', '联系人电话', '应急电话', 'emergencyphone'] },
    { key: 'basic.qq', label: 'QQ', group: 'basic', type: 'text', aliases: ['qq', 'qq号', 'qq号码', '腾讯qq'] },
    { key: 'basic.wechat', label: '微信', group: 'basic', type: 'text', aliases: ['微信', '微信号', 'wechat', 'weixin'] },
    { key: 'basic.englishLevel', label: '英语水平', group: 'basic', type: 'text', aliases: ['英语水平', '英语等级', '外语水平', '英语能力', 'englishlevel', 'english', 'cet'] },
    { key: 'other.expectedIndustry', label: '期望行业', group: 'other', type: 'text', aliases: ['期望行业', '意向行业', '目标行业', '求职行业', 'industry'] },
    { key: 'other.expectedPosition', label: '期望职位', group: 'other', type: 'text', aliases: ['期望职位', '意向职位', '目标职位', '期望岗位', '应聘职位意向', 'desiredposition', 'intendedjob'] },
    { key: 'other.reason', label: '离职原因', group: 'other', type: 'textarea', aliases: ['离职原因', '求职理由', '应聘原因', '申请理由', 'reason'] },
    { key: 'other.reference', label: '推荐人', group: 'other', type: 'text', aliases: ['推荐人', '内推人', '推荐人姓名', 'referrer', 'reference'] },
    { key: 'other.attachment', label: '附件链接', group: 'other', type: 'text', aliases: ['附件', '作品链接', '作品集链接', '简历附件', 'attachment', 'portfoliolink'] },

    // ---- 身体 / 体检信息（银行、国企、公考网申常见）----
    { key: 'basic.height', label: '身高', group: 'basic', type: 'number', aliases: ['身高', '身高cm', '身高厘米', 'height', 'stature'] },
    { key: 'basic.weight', label: '体重', group: 'basic', type: 'number', aliases: ['体重', '体重kg', '体重公斤', 'weight'] },
    { key: 'basic.health', label: '健康状况', group: 'basic', type: 'text', aliases: ['健康状况', '健康情况', '身体情况', '身体状态', 'health', 'healthstatus', 'physicalcondition'] },
    { key: 'basic.bloodType', label: '血型', group: 'basic', type: 'select', aliases: ['血型', 'bloodtype', 'blood'] },
    { key: 'basic.leftEyeNaked', label: '左眼裸视', group: 'basic', type: 'text', aliases: ['左眼裸视', '左眼裸眼视力', '左裸视', '左眼视力', 'lefteyevision', 'leftvision'] },
    { key: 'basic.rightEyeNaked', label: '右眼裸视', group: 'basic', type: 'text', aliases: ['右眼裸视', '右眼裸眼视力', '右裸视', '右眼视力', 'righteyevision', 'rightvision'] },
    { key: 'basic.leftEyeCorrected', label: '左眼矫正', group: 'basic', type: 'text', aliases: ['左眼矫正', '左眼矫正视力', '左矫正', '左眼校正视力', 'lefteyecorrected'] },
    { key: 'basic.rightEyeCorrected', label: '右眼矫正', group: 'basic', type: 'text', aliases: ['右眼矫正', '右眼矫正视力', '右矫正', '右眼校正视力', 'righteyecorrected'] },
    { key: 'basic.colorVision', label: '辨色力', group: 'basic', type: 'select', aliases: ['辨色力', '色觉', '色觉检查', '辨色', 'colorvision', 'colorsense'] },

    // ---- 户籍 / 联系补充 ----
    { key: 'basic.householdType', label: '户籍性质', group: 'basic', type: 'select', aliases: ['户籍性质', '户口性质', '户籍类型', '农业非农', '户籍类别', 'householdtype'] },
    { key: 'basic.sourcePlace', label: '生源地', group: 'basic', type: 'text', aliases: ['生源地', '生源所在地', '生源地区', 'sourceplace', 'origin'] },
    { key: 'basic.landline', label: '固定电话', group: 'basic', type: 'text', aliases: ['固定电话', '联系电话座机', '宅电', '家庭电话', '座机', '固定电话号码', 'landline', 'telephone', 'hometel'] },
    { key: 'basic.zipCode', label: '邮编', group: 'basic', type: 'text', aliases: ['邮编', '邮政编码', '邮政编码邮编', 'zipcode', 'postcode', 'postalcode'] },
    { key: 'basic.mailingAddress', label: '通讯地址', group: 'basic', type: 'text', aliases: ['通讯地址', '通信地址', '联系地址', '邮寄地址', '详细通讯地址', 'mailingaddress', 'postaladdress'] },

    // ---- 教育补充 ----
    { key: 'education.majorDirection', label: '专业方向', group: 'education', type: 'text', aliases: ['专业方向', '研究方向', '专业方向名称', 'majordirection', 'researchdirection'] }
  ];

  // 常见控件 ID 前缀噪声（WebForms 系统尤其多，如 ctl00_ContentPlaceHolder1_txtName）
  var NOISE_PREFIXES = ['ctl', 'contentplaceholder', 'txt', 'tb', 'ddl', 'sel', 'input', 'field', 'form', 'ctl00', 'content', 'main', 'maincontent', 'page', 'div', 'span'];

  // 常见缩写展开
  var ABBREV_MAP = {
    'ph': 'phone', 'tel': 'telephone', 'mob': 'mobile', 'no': 'number',
    'addr': 'address', 'edu': 'education', 'exp': 'experience',
    'desc': 'description', 'date': 'date', 'deg': 'degree'
  };

  /**
   * 全角转半角
   */
  function toHalfWidth(str) {
    return str.replace(/[\uFF01-\uFF5E]/g, function (ch) {
      return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0);
    }).replace(/\u3000/g, ' ');
  }

  /**
   * 文本归一化：全角转半角、小写、去标点空白、展开常见缩写
   */
  function normalize(text) {
    if (!text) return '';
    var s = toHalfWidth(String(text)).toLowerCase();
    s = s.replace(/[\s\u00a0_\-.·:：/\\()（）\[\]【】"'《》,，。;；?？!！*#]/g, '');
    // 去掉常见控件前缀（只在英文串中处理）
    NOISE_PREFIXES.forEach(function (p) {
      if (s.indexOf(p) === 0 && s.length > p.length + 1) s = s.slice(p.length);
    });
    if (ABBREV_MAP[s]) s = ABBREV_MAP[s];
    return s;
  }

  /**
   * 编辑距离相似度（0~1）
   */
  function levenshteinSimilarity(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    var m = a.length, n = b.length;
    if (m > 40 || n > 40) return 0; // 长文本不做编辑距离，避免开销
    var prev = new Array(n + 1), cur = new Array(n + 1);
    var i, j;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur[0] = i;
      for (j = 1; j <= n; j++) {
        cur[j] = Math.min(
          prev[j] + 1,
          cur[j - 1] + 1,
          prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1)
        );
      }
      for (j = 0; j <= n; j++) prev[j] = cur[j];
    }
    return 1 - prev[n] / Math.max(m, n);
  }

  /**
   * 单个别名与字段信号的相似度（0~1）
   */
  function aliasSimilarity(signal, alias) {
    var a = normalize(signal);
    var b = normalize(alias);
    if (!a || !b) return 0;
    if (a === b) return 1;
    // 包含关系：短的一方至少 2 个字符才算有效
    var short = a.length <= b.length ? a : b;
    var long = a.length <= b.length ? b : a;
    if (short.length >= 2 && long.indexOf(short) !== -1) {
      return 0.78 + 0.2 * (short.length / long.length);
    }
    // 英文按词匹配
    if (/^[a-z0-9]+$/.test(a) && /^[a-z0-9]+$/.test(b) && a.length >= 4 && b.length >= 4) {
      if (a.indexOf(b) !== -1 || b.indexOf(a) !== -1) return 0.8;
    }
    var lev = levenshteinSimilarity(a, b);
    return lev >= 0.6 ? lev * 0.75 : 0;
  }

  /**
   * 从简历对象里按 key 取值，支持点路径与数组首元素
   * 例：getResumeValue(data, 'education.school') 取 education[0].school
   */
  function getResumeValue(data, key) {
    if (!data || !key) return '';
    var parts = key.split('.');
    var cur = data;
    for (var i = 0; i < parts.length; i++) {
      if (cur == null) return '';
      if (Array.isArray(cur)) cur = cur[0];
      if (cur == null) return '';
      cur = cur[parts[i]];
    }
    if (Array.isArray(cur)) cur = cur[0];
    return cur == null ? '' : String(cur);
  }

  /**
   * 把可能的多值（数组/对象）转成可填入控件的字符串
   */
  function stringifyValue(value) {
    if (value == null) return '';
    if (Array.isArray(value)) return value.map(stringifyValue).filter(Boolean).join('、');
    if (typeof value === 'object') {
      var parts = [];
      Object.keys(value).forEach(function (k) {
        if (value[k] != null && value[k] !== '') parts.push(String(value[k]));
      });
      return parts.join('，');
    }
    return String(value);
  }

  root.Fields = {
    FIELD_SCHEMA: FIELD_SCHEMA,
    normalize: normalize,
    aliasSimilarity: aliasSimilarity,
    getResumeValue: getResumeValue,
    stringifyValue: stringifyValue
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
