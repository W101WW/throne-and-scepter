/* ============================================================
   王座与权杖 · 数据
   大陆、国家、地形、姓名与事件定义
   ============================================================ */
(function (root) {
  'use strict';

  const TERRAIN = {
    sea:       { name: '海洋', move: 1, def: 0,    tax: 0,    mp: 0,    color: '#142a33' },
    plains:    { name: '平原', move: 1, def: 0,    tax: 1.0,  mp: 1.0,  color: '#7f9157' },
    farmland:  { name: '沃野', move: 1, def: 0,    tax: 1.28, mp: 1.12, color: '#a3a75c' },
    forest:    { name: '森林', move: 2, def: 0.10, tax: 0.90, mp: 1.0,  color: '#5c7a50' },
    hills:     { name: '丘陵', move: 2, def: 0.22, tax: 0.80, mp: 0.88, color: '#8f8962' },
    mountains: { name: '山地', move: 3, def: 0.38, tax: 0.58, mp: 0.68, color: '#918f88' },
    desert:    { name: '沙漠', move: 2, def: 0.06, tax: 0.44, mp: 0.58, color: '#c3a96c' },
    tundra:    { name: '苔原', move: 2, def: 0.06, tax: 0.50, mp: 0.60, color: '#9aa79c' },
    marsh:     { name: '沼泽', move: 3, def: 0.16, tax: 0.68, mp: 0.78, color: '#6b7d60' }
  };

  const NATIONS = [
    {
      id: 'aldoria', name: '阿尔多利亚王国', short: '阿尔多利亚', adj: '阿尔多利亚',
      color: '#4d7fd0', dark: '#233f68', emblem: 'AL', culture: 'ald', capital: '阿尔登堡',
      dynasty: '冯·阿尔多恩家族',
      seed: [0.455, 0.455], weight: 1.10, difficulty: 1, military: 4,
      desc: '旧帝国最正统的继承者。富庶的中央平原供养着庞大的贵族议会，王冠的光辉与掣肘同样沉重。',
      persona: { aggr: 0.42, diplo: 0.72 },
      bonus: '开局发展度最高，适合稳健扩张。'
    },
    {
      id: 'vastermark', name: '瓦斯特马克大公国', short: '瓦斯特马克', adj: '瓦斯特马克',
      color: '#7e93ab', dark: '#38485c', emblem: 'VA', culture: 'vas', capital: '霜港',
      dynasty: '斯图尔加德家族',
      seed: [0.315, 0.185], weight: 0.92, difficulty: 2, military: 5,
      desc: '北境峡湾中的尚武之国。长船与冰原塑造了它的坚韧，也让它始终觊觎南方的沃土。',
      persona: { aggr: 0.62, diplo: 0.4 },
      bonus: '山地作战传统，军队维护费较低。'
    },
    {
      id: 'marenza', name: '马伦萨共和国', short: '马伦萨', adj: '马伦萨',
      color: '#2fa5a0', dark: '#165a5c', emblem: 'MA', culture: 'mar', capital: '金湾城',
      dynasty: '十二商会执政团',
      seed: [0.145, 0.505], weight: 0.80, difficulty: 2, military: 3,
      desc: '由十二个商会共同执政的海湾共和国。金钱是它唯一的信仰，账本比剑更锋利。',
      persona: { aggr: 0.3, diplo: 0.85 },
      bonus: '商业立国，税收与外交关系成长更快。'
    },
    {
      id: 'zahrim', name: '扎赫里姆苏丹国', short: '扎赫里姆', adj: '扎赫里姆',
      color: '#d3a52c', dark: '#7a5d13', emblem: 'ZA', culture: 'zah', capital: '金砂城',
      dynasty: '阿什拉夫王朝',
      seed: [0.565, 0.83], weight: 0.95, difficulty: 2, military: 5,
      desc: '南方沙海与绿洲的主人。商队带来香料与黄金，也带来对北方的永恒渴望。',
      persona: { aggr: 0.6, diplo: 0.55 },
      bonus: '沙漠行军不受惩罚，骑兵强悍。'
    },
    {
      id: 'korvath', name: '科尔瓦特沙皇国', short: '科尔瓦特', adj: '科尔瓦特',
      color: '#b0453f', dark: '#63221f', emblem: 'KO', culture: 'kor', capital: '大公城',
      dynasty: '科洛温王朝',
      seed: [0.79, 0.47], weight: 1.08, difficulty: 2, military: 6,
      desc: '东方草原上的巨熊。沙皇的意志由哥萨克长矛书写，扩张是它唯一的边疆政策。',
      persona: { aggr: 0.8, diplo: 0.32 },
      bonus: '人力雄厚，陆军规模庞大。'
    },
    {
      id: 'lumen', name: '卢门公国', short: '卢门', adj: '卢门',
      color: '#8a63c9', dark: '#47306e', emblem: 'LU', culture: 'lum', capital: '白塔城',
      dynasty: '白塔家族',
      seed: [0.405, 0.585], weight: 0.46, difficulty: 3, military: 3,
      desc: '夹在强国之间的古老公国。白塔的学者与密探维持着它脆弱的独立。',
      persona: { aggr: 0.28, diplo: 0.8 },
      bonus: '科技点数产出更高，善用外交求生。'
    },
    {
      id: 'tarsis', name: '塔尔西斯公国', short: '塔尔西斯', adj: '塔尔西斯',
      color: '#4f9160', dark: '#26502f', emblem: 'TA', culture: 'tar', capital: '银河口',
      dynasty: '德·塔西斯家族',
      seed: [0.255, 0.735], weight: 0.80, difficulty: 2, military: 4,
      desc: '西南丘陵与河谷中的骑士之国。葡萄园、石堡与世代相传的荣誉是它的全部。',
      persona: { aggr: 0.5, diplo: 0.58 },
      bonus: '丘陵防御加成额外提升。'
    },
    {
      id: 'highreach', name: '高脊王国', short: '高脊', adj: '高脊',
      color: '#d07a36', dark: '#77401a', emblem: 'HI', culture: 'hig', capital: '鹰巢堡',
      dynasty: '格里芬家族',
      seed: [0.875, 0.30], weight: 0.72, difficulty: 3, military: 5,
      desc: '横亘东部山脊的要塞王国。每一代国王都自称山口之主，也每一代都被群山所困。',
      persona: { aggr: 0.55, diplo: 0.45 },
      bonus: '首都堡垒极难攻陷，山地防御极强。'
    },
    {
      id: 'vela', name: '维拉自由市', short: '维拉', adj: '维拉',
      color: '#49b6d6', dark: '#1f6276', emblem: 'VE', culture: 'vel', capital: '维拉港',
      dynasty: '七行会议',
      seed: [0.555, 0.19], weight: 0.48, difficulty: 3, military: 2,
      desc: '北方海岸的商埠联邦。城墙内没有国王，只有议会、行会与永不停歇的码头。',
      persona: { aggr: 0.2, diplo: 0.9 },
      bonus: '贸易收入丰厚，雇佣兵便宜。'
    },
    {
      id: 'drakenwald', name: '德拉肯瓦尔德边区', short: '德拉肯瓦尔德', adj: '德拉肯瓦尔德',
      color: '#3f6b52', dark: '#1f3a2b', emblem: 'DR', culture: 'drak', capital: '狼林堡',
      dynasty: '沃尔夫家族',
      seed: [0.685, 0.285], weight: 0.72, difficulty: 2, military: 5,
      desc: '黑森林边缘的边防边区。猎人与边防军世代与林中的野兽和东方的骑兵周旋。',
      persona: { aggr: 0.66, diplo: 0.36 },
      bonus: '森林作战加成，步兵坚韧。'
    },
    {
      id: 'sahim', name: '萨希姆埃米尔国', short: '萨希姆', adj: '萨希姆',
      color: '#a06a4a', dark: '#563829', emblem: 'SA', culture: 'sah', capital: '月泉城',
      dynasty: '月泉埃米尔王朝',
      seed: [0.815, 0.70], weight: 0.76, difficulty: 3, military: 4,
      desc: '东南沙丘间的埃米尔国。它曾是强大帝国的边陲，如今靠香料与朝圣者维持体面。',
      persona: { aggr: 0.45, diplo: 0.62 },
      bonus: '沙漠补给消耗低，商路收入稳定。'
    },
    {
      id: 'holysee', name: '圣座主教国', short: '圣座', adj: '圣座',
      color: '#d9cfb0', dark: '#7c7459', emblem: 'SS', culture: 'holy', capital: '圣泉城',
      dynasty: '圣泉教廷',
      seed: [0.497, 0.632], weight: 0.26, difficulty: 3, military: 2,
      desc: '大陆信仰的中心。没有辽阔疆土，却有加冕诸王的权柄与遍布各国的耳目。',
      persona: { aggr: 0.12, diplo: 0.95 },
      bonus: '外交声誉极高，稳定度上限 +1。'
    },
    /* ===== V17：大陆扩容后的十二个新政权 ===== */
    {
      id: 'norvald', name: '诺瓦尔德伯爵领', short: '诺瓦尔德', adj: '诺瓦尔德',
      color: '#5b8ba8', dark: '#2a4759', emblem: 'NO', culture: 'vas', capital: '冰峡城',
      dynasty: '索尔海姆家族',
      seed: [0.165, 0.30], weight: 0.55, difficulty: 2, military: 4,
      desc: '西北冰海岸上的古老伯爵领。峡湾与浮冰隔绝了王庭的耳语，也磨砺出沉默而顽固的边民。',
      persona: { aggr: 0.48, diplo: 0.48 },
      bonus: '峡湾防御坚固，步兵维护费低廉。'
    },
    {
      id: 'caldwyn', name: '卡尔德温王国', short: '卡尔德温', adj: '卡尔德温',
      color: '#b07a4a', dark: '#5a3a22', emblem: 'CA', culture: 'ald', capital: '铁桦堡',
      dynasty: '卡尔德温家族',
      seed: [0.33, 0.29], weight: 0.72, difficulty: 2, military: 4,
      desc: '夹在北海与中央平原之间的骑士王国。铁桦林的良马与城堡让它成为任何北方霸主都必须拉拢的缓冲。',
      persona: { aggr: 0.45, diplo: 0.55 },
      bonus: '骑兵战力 +10%，外交联姻更易成功。'
    },
    {
      id: 'thalen', name: '塔伦自由邦', short: '塔伦', adj: '塔伦',
      color: '#6f9a56', dark: '#354e29', emblem: 'TH', culture: 'mar', capital: '银港',
      dynasty: '十三船主议会',
      seed: [0.31, 0.49], weight: 0.48, difficulty: 3, military: 3,
      desc: '西海岸的商船联盟，由十三位船主在银港议事厅共治。它的舰队不大，却让每一场战争都变得昂贵。',
      persona: { aggr: 0.25, diplo: 0.88 },
      bonus: '贸易与税收更高，雇佣军便宜。'
    },
    {
      id: 'veronne', name: '维罗纳公国', short: '维罗纳', adj: '维罗纳',
      color: '#9a5f8f', dark: '#4b2a45', emblem: 'VR', culture: 'lum', capital: '钟楼城',
      dynasty: '维罗内塞家族',
      seed: [0.585, 0.335], weight: 0.62, difficulty: 2, military: 4,
      desc: '中央平原东缘的钟楼公国。学者、钟表匠与重骑兵共同守护着这片被称为“小帝国”的富庶土地。',
      persona: { aggr: 0.4, diplo: 0.65 },
      bonus: '科技费用 -8%，首都发展度高。'
    },
    {
      id: 'ostmark', name: '奥斯特马克侯国', short: '奥斯特马克', adj: '奥斯特马克',
      color: '#c45a6e', dark: '#632a35', emblem: 'OS', culture: 'hig', capital: '苍鹰堡',
      dynasty: '奥斯特马克家族',
      seed: [0.77, 0.16], weight: 0.50, difficulty: 2, military: 5,
      desc: '北境山脊之外的边地侯国。这里的领主世代与严寒、狼群和来自森林的骑手作战，头衔比金币更有分量。',
      persona: { aggr: 0.62, diplo: 0.38 },
      bonus: '山地与森林作战加成，人力恢复更快。'
    },
    {
      id: 'solis', name: '索利斯王国', short: '索利斯', adj: '索利斯',
      color: '#e07b4f', dark: '#743c26', emblem: 'SO', culture: 'tar', capital: '日冕城',
      dynasty: '索拉诺家族',
      seed: [0.115, 0.685], weight: 0.66, difficulty: 2, military: 4,
      desc: '西南海岸的日之王国。金色的麦田与陡峭的葡萄园梯田，让它在骑士的荣誉之外还拥有源源不断的税赋。',
      persona: { aggr: 0.5, diplo: 0.56 },
      bonus: '沃野与丘陵产出更高，陆军士气 +5。'
    },
    {
      id: 'kaldor', name: '卡尔多共和国', short: '卡尔多', adj: '卡尔多',
      color: '#2f7f78', dark: '#17413e', emblem: 'KA', culture: 'mar', capital: '珊瑚港',
      dynasty: '九人元老院',
      seed: [0.20, 0.855], weight: 0.44, difficulty: 3, military: 3,
      desc: '西南尖角上的海港共和国。珊瑚港的船坞建造快船，也收留来自整片大陆的流亡者与冒险家。',
      persona: { aggr: 0.3, diplo: 0.82 },
      bonus: '商业共和体制：密探与行动槽更多，贸易兴盛。'
    },
    {
      id: 'myrra', name: '米拉城邦', short: '米拉', adj: '米拉',
      color: '#7d8f3f', dark: '#3e4a1d', emblem: 'MY', culture: 'tar', capital: '赤陶城',
      dynasty: '赤陶议事会',
      seed: [0.405, 0.79], weight: 0.58, difficulty: 3, military: 3,
      desc: '南方河谷与沙海之间的绿洲城邦。赤陶城墙内挤满商队、佣兵与说书人，城邦的议会靠契约而非血统运转。',
      persona: { aggr: 0.32, diplo: 0.82 },
      bonus: '沙漠损耗降低，商人名额 +1。'
    },
    {
      id: 'ephira', name: '埃菲拉公国', short: '埃菲拉', adj: '埃菲拉',
      color: '#b28bc4', dark: '#5a3f68', emblem: 'EP', culture: 'lum', capital: '紫藤堡',
      dynasty: '埃菲拉家族',
      seed: [0.625, 0.635], weight: 0.46, difficulty: 3, military: 3,
      desc: '圣座以东的小公国。紫藤庄园与修道院环绕着白塔，历代公爵在虔诚与权谋之间保持着精妙的平衡。',
      persona: { aggr: 0.28, diplo: 0.78 },
      bonus: '宗教宽容，传教与稳定成本更低。'
    },
    {
      id: 'varkhan', name: '瓦尔汗汗国', short: '瓦尔汗', adj: '瓦尔汗',
      color: '#8b5e3c', dark: '#4a2e1a', emblem: 'VK', culture: 'kaz', capital: '铁帐城',
      dynasty: '瓦尔汗部',
      seed: [0.735, 0.63], weight: 0.68, difficulty: 2, military: 5,
      desc: '东部草原与沙海之间的汗国。可汗的金帐随水草迁徙，骑兵的箭雨比任何城墙都更令人畏惧。',
      persona: { aggr: 0.7, diplo: 0.4 },
      bonus: '骑兵战力 +15%，草原与沙漠行军更快。'
    },
    {
      id: 'kharzun', name: '哈祖恩部落联盟', short: '哈祖恩', adj: '哈祖恩',
      color: '#7c4d6b', dark: '#402635', emblem: 'KH', culture: 'kaz', capital: '灰岩城',
      dynasty: '哈祖恩诸部',
      seed: [0.92, 0.55], weight: 0.42, difficulty: 3, military: 4,
      desc: '大陆东缘的部落联盟。群山与荒原之间，各部首领在每年春天聚于灰岩城，推举共主，也商议劫掠的方向。',
      persona: { aggr: 0.66, diplo: 0.42 },
      bonus: '荒地损耗降低，步兵征募费用更低。'
    },
    {
      id: 'sarepta', name: '萨雷普塔埃米尔国', short: '萨雷普塔', adj: '萨雷普塔',
      color: '#c78a5c', dark: '#6b462d', emblem: 'SR', culture: 'sah', capital: '南海城',
      dynasty: '萨雷普塔王朝',
      seed: [0.635, 0.90], weight: 0.60, difficulty: 2, military: 4,
      desc: '南方海岸的古老埃米尔国。香炉、象牙与朝圣船帆在港口交织，使它成为沙海诸国中最富庶的边角。',
      persona: { aggr: 0.44, diplo: 0.64 },
      bonus: '贸易与香料收入丰厚，沙漠补给充足。'
    }
  ];

  const NAME_POOLS = {
    ald: {
      pre: ['奥尔德', '贝恩', '卡斯', '多恩', '埃伯', '法尔克', '格里姆', '哈德', '伊文', '卡尔德', '洛尔', '马尔', '诺德', '奥斯特', '里德', '萨尔', '塔恩', '乌尔姆', '维尔', '韦尔', '布兰', '迪特', '戈特', '海利', '兰茨', '施泰因', '沃尔', '赖因', '霍赫', '布伦', '阿尔特', '埃森', '布洛克', '达姆', '弗尔', '格林', '霍恩', '克伦', '利希', '穆尔', '诺伊', '拉登', '施瓦尔', '特劳', '魏森', '茨维'],
      suf: ['堡', '山', '原', '渡', '海姆', '施泰因', '多夫', '港', '桥', '谷', '奥', '里德']
    },
    vas: {
      pre: ['维克', '斯卡尔', '哈尔夫', '托尔', '乌尔夫', '贝格', '弗罗斯特', '诺德', '拉文', '斯滕', '埃尔德', '格里姆', '亚尔姆', '克努德', '洛夫', '米约尔', '奥姆', '斯韦', '蒂尔', '瓦尔德', '阿斯', '巴尔德', '芬', '格尔德', '希尔德', '英格', '凯特', '拉格', '西格', '瓦德'],
      suf: ['维克', '峡湾', '达尔', '海姆', '内斯', '斯塔德', '霍尔姆', '岩', '加德', '松德', '博', '通']
    },
    mar: {
      pre: ['贝尔', '科尔', '德尔', '菲奥', '热那', '卢卡', '蒙', '波尔', '拉夫', '圣', '塞尔', '托尔', '威尼斯', '阿马', '布拉', '奇维', '多洛', '法尔', '隆', '奥斯特', '皮耶', '里姆', '萨沃', '特尔', '维罗', '安科', '布里', '切萨', '曼', '诺瓦', '阿雷', '博洛', '卡尔', '多里', '费拉拉', '加埃', '里米', '锡耶', '乌尔比', '佩鲁', '阿尔贝', '布兰', '卡斯特', '切雷', '多梅', '法恩', '佛罗', '加莱', '兰迪', '梅迪', '蒙塔', '帕维亚', '皮萨', '拉文', '斯波', '乌尔比诺'],
      suf: ['亚', '拉', '诺', '托', '扎', '娜', '奥拉', '埃拉', '湾', '城']
    },
    zah: {
      pre: ['阿尔', '卡', '萨', '马', '哈', '拉', '扎', '达尔', '卡斯', '纳斯', '沙', '塔', '瓦德', '亚斯', '齐特', '比尔', '法', '贾尔', '哈尔', '拉姆', '阿布', '巴格', '达拉', '法赫', '加兹', '哈立', '伊本', '卡赫', '马迪', '穆罕', '纳迪', '拉希', '萨法', '塔里', '瓦西', '雅法'],
      suf: ['拉', '迪姆', '马尔', '沙赫', '基尔', '赞', '阿巴', '伊亚', '卡', '松', '尔', '德']
    },
    kor: {
      pre: ['沃尔', '克拉', '德米', '伊瓦', '博尔', '米尔', '兹文', '拉多', '斯维特', '亚尔', '别尔', '切尔', '多布', '戈尔', '卡兹', '列斯', '莫尔', '尼兹', '奥斯特', '佩尔', '罗斯', '斯拉', '季赫', '弗拉', '兹拉特'],
      suf: ['格勒', '诺夫', '斯克', '茨', '诺', '瓦', '波尔', '扬斯克', '基米尔', '亚特', '因', '奇']
    },
    lum: {
      pre: ['奥', '凯', '弗洛', '格拉', '卢', '诺', '奥尔', '普里', '奎', '塞', '提', '瓦', '维', '埃', '卡', '杜', '费', '拉', '米', '帕', '贝', '科', '德', '希', '伊', '洛', '马', '纳', '鲁', '萨', '安', '布鲁', '塞', '迪', '法', '吉', '列', '尼', '奥', '佩', '鲁克', '维塔'],
      suf: ['卢姆', '提亚', '尼乌姆', '维亚', '奥拉', '恩图姆', '乌姆', '阿蒂斯', '埃纳', '乌恩', '伊斯', '阿努姆']
    },
    tar: {
      pre: ['阿尔', '巴尔', '卡尔', '多尔', '埃斯特', '费尔', '格拉', '哈尔', '哈罗', '洛尔', '曼', '纳瓦', '奥利', '帕尔', '里奥', '萨尔', '塔尔', '巴伦', '扎尔', '梅德', '卡斯', '丰', '赫尔', '蒙', '普埃', '阿兰', '贝尼', '科尔多', '杜兰', '洛佩', '梅里', '纳兰', '佩尼', '鲁伊', '塞戈', '托莱', '瓦伦', '哈恩', '穆尔', '萨拉', '昆卡', '阿维', '贝哈', '卡塞', '埃武', '法鲁', '吉马', '莱里', '奥伦', '波尔', '圣塔', '维塞', '布拉加'],
      suf: ['奥纳', '恩特', '阿加', '伊多', '埃拉', '奥萨', '伊利亚', '阿多', '埃纳', '伊斯', '奥尔', '列尔']
    },
    hig: {
      pre: ['霍赫', '施泰因', '费尔斯', '阿德勒', '贝格', '克龙', '艾斯', '格里姆', '哈特', '约赫', '克拉姆', '诺德', '奥斯特', '劳赫', '施内', '塔尔', '沃尔', '察恩', '吉普夫', '汉格', '埃伯', '法尔克', '格拉尔', '霍恩', '阿尔卑', '布伦', '迪特', '格林', '伊森', '克洛', '林德', '米特', '罗森', '施瓦', '温特', '赫尔'],
      suf: ['万德', '格拉特', '施皮茨', '费尔斯', '约赫', '霍恩', '卡姆', '施泰因', '塔尔', '胡特', '埃克', '里格尔']
    },
    vel: {
      pre: ['维', '哈', '诺', '奥斯特', '斯卡', '吕', '米', '拉', '叙', '蒂', '乌尔', '瓦', '韦', '于', '埃', '博', '达', '菲', '加', '赫维', '阿', '恩', '弗', '格拉', '林', '莫', '斯', '托', '温', '耶'],
      suf: ['拉', '维克', '松德', '港', '内斯', '霍尔姆', '斯塔德', '尔', '英', '比', '厄', '斯特兰']
    },
    drak: {
      pre: ['德拉赫', '沃尔夫', '埃伯', '法尔克', '希尔施', '卢克斯', '莫尔', '内贝尔', '拉贝', '施瓦茨', '唐', '维尔德', '佐恩', '艾希', '多恩', '芬', '格里姆', '哈格', '科尔克', '米斯特', '博尔克', '杜斯特', '芬斯特', '霍尔特'],
      suf: ['瓦尔德', '海因', '布鲁赫', '莫尔', '格伦德', '福斯特', '塔尔', '埃克', '里德', '奥', '霍斯特', '莱特']
    },
    sah: {
      pre: ['萨', '哈', '马', '拉', '扎', '卡', '达', '纳', '塔', '瓦', '亚', '巴', '法', '贾', '加', '卢', '阿', '伊', '乌', '苏', '海', '米', '努', '沙', '吉', '哈', '拉', '马'],
      suf: ['希姆', '米尔', '兰', '扎德', '卡尔', '巴斯', '拉姆', '纳斯', '拉布', '西尔', '德', '阿法', '尔', '城', '港', '绿洲']
    },
    holy: {
      pre: ['圣泉', '圣光', '圣恩', '圣十字', '圣钟', '圣誓', '圣冕', '圣辉', '圣言', '圣火', '圣门', '圣露', '圣冠', '圣阶', '圣烛', '圣舟', '圣像', '圣羽', '圣杯', '圣典', '圣坛', '圣桥', '圣林', '圣星'],
      suf: ['城', '堡', '修道院', '港', '镇', '谷', '村', '关', '渡', '原']
    },
    kaz: {
      pre: ['阿', '巴', '哈', '卡', '库', '米', '纳', '萨', '塔', '乌', '伊', '扎', '别', '杰', '阔', '钦', '苏', '铁', '图', '也', '博', '鄂', '呼', '赛', '阿特', '巴图', '察合', '都尔', '额尔', '哈拉', '和硕', '科布', '阔克', '乃蛮', '土尔', '准噶'],
      suf: ['尔', '汗', '巴', '台', '克', '孜', '拉', '坦', '城', '营', '泉', '岭', '浩特', '郭勒', '塔拉', '布拉格', '淖尔', '库伦']
    },
    thal: {
      pre: ['潮汐', '珊瑚', '白帆', '潮冠', '海鸥', '盐风', '珍珠', '碧波', '潮门', '海星', '鲸湾', '浪琴', '礁石', '潮音', '珊瑚礁', '海贝', '潮痕', '翠澜', '海琥珀', '碧潮', '西汐', '望潮', '听涛', '渔火', '风帆', '海葡萄', '蓝礁', '潮生', '灯塔', '锚地', '浪花', '潮窗', '海稻', '银鳞', '潮冠西', '珊瑚湾', '白鹭', '海松', '潮岸', '盐田', '海月', '碧屿', '潮石', '帆影'],
      suf: ['港', '湾', '岛', '岬', '礁', '屿', '沙洲', '锚地', '海湾', '城', '堡', '镇', '渡口', '渔村', '灯塔', '浅滩', '群岛', '环礁']
    },
    mist: {
      pre: ['雾礁', '雾灯', '灰鸥', '冷雾', '雾帆', '青礁', '海雾', '雾角', '北雾', '雾钟', '雾港', '雾桥', '雾贝', '礁灯', '雾堤', '冷礁', '雾杉', '雾海', '灰帆', '雾珠', '烟屿', '雾湾', '雾石', '雾鸥', '雾汐', '暗礁', '雾帘', '雾坪', '明灯', '雾塔', '苍礁', '雾网', '雾舟', '雾岸', '雾林', '云雾', '雾岬', '雾泉', '雾屿', '雾礁北', '雾礁东', '雾礁南', '雾礁西', '雾港外', '雾灯湾', '雾杉岛'],
      suf: ['港', '湾', '岛', '岬', '礁', '屿', '沙洲', '锚地', '海湾', '城', '堡', '镇', '渡口', '渔村', '灯塔', '浅滩', '群岛', '环礁']
    }
  };

  const GENERAL_NAMES = {
    ald: ['赫尔曼', '奥托', '康拉德', '弗里德里希', '路德维希', '沃尔夫', '埃克哈特', '巴尔杜因'],
    vas: ['斯诺里', '比约恩', '哈拉尔', '西格德', '托尔斯坦', '埃里克', '冈纳', '罗夫'],
    mar: ['洛伦佐', '马可', '安德烈亚', '尼科洛', '弗朗切斯科', '巴尔托洛', '卢卡', '维托里奥'],
    zah: ['瓦利德', '哈桑', '拉希德', '塔里克', '贾法尔', '萨利姆', '伊本', '卡西姆'],
    kor: ['伊戈尔', '德米特里', '弗拉基米尔', '鲍里斯', '斯维亚托', '米哈伊尔', '雅罗斯拉夫', '安德烈'],
    lum: ['卢西恩', '奥古斯丁', '瓦莱里乌斯', '科尔武斯', '普里穆斯', '塞维鲁', '提图斯', '费利克斯'],
    tar: ['罗德里戈', '迭戈', '阿隆索', '费尔南多', '哈维尔', '努尼奥', '桑乔', '佩德罗'],
    hig: ['阿尔布雷希特', '格哈德', '鲁道夫', '延斯', '马蒂亚斯', '塞巴斯蒂安', '乌尔里希', '卡斯帕'],
    vel: ['奥拉夫', '马格努斯', '斯文', '哈康', '英瓦尔', '西格蒙德', '托基尔', '尼尔斯'],
    drak: ['戈特弗里德', '海因里希', '埃克哈特', '瓦尔泽', '迪特里希', '阿尔诺', '胡贝特', '洛塔尔'],
    sah: ['法里斯', '穆萨', '阿米尔', '纳迪尔', '萨迪', '哈米德', '伊萨', '优素福'],
    holy: ['贝内迪克特', '格里高利', '西尔维斯特', '乌尔班', '克莱门特', '英诺森', '庇护', '利奥'],
    kaz: ['巴赫拉姆', '库尔班', '铁木尔', '也速该', '赛义德', '博尔术', '鄂尔浑', '图鲁斯'],
    thal: ['潮生', '海岚', '闻涛', '听澜', '沧屿', '汐舟', '望舒', '潮平'],
    mist: ['雾隐', '灯屿', '青岚', '寒鸥', '礁声', '雾迟', '明礁', '北帆']
  };

  const INSTITUTIONS = [
    { id: 'renaissance', name: '文艺复兴', year: 1450, cost: 620, icon: '♜', desc: '大学与城市孕育新的思想。接纳后科技点积累 +5%。', mods: { techGain: 0.05 } },
    { id: 'printing', name: '印刷革命', year: 1500, cost: 910, icon: '▤', desc: '印刷机让知识传播得更快。接纳后科技点积累 +4%，科技成本 -3%。', mods: { techGain: 0.04, techCost: -0.03 } },
    { id: 'reformation', name: '宗教改革', year: 1517, cost: 980, icon: '✝', desc: '教权分裂震动旧秩序。接纳后宗教统一 +3，动乱 -2%。', mods: { religiousUnity: 3, unrest: -0.02 } },
    { id: 'global', name: '全球航路', year: 1540, cost: 1250, icon: '◉', desc: '远洋贸易改变世界。接纳后贸易 +5%，科技点积累 +3%。', mods: { trade: 0.05, techGain: 0.03 } },
    { id: 'scientific', name: '科学革命', year: 1565, cost: 1380, icon: '⚗', desc: '观察与实验取代旧权威。接纳后科技点积累 +6%，纪律 +2%。', mods: { techGain: 0.06, discipline: 0.02 } }
  ];

  // V21：海军提督特质（真正参与海战计算）
  const NAVAL_TRAITS = [
    { id: 'boarding', name: '接舷悍将', desc: '接舷阶段伤害 +20%' },
    { id: 'gunnery', name: '炮术大师', desc: '炮击阶段伤害 +15%' },
    { id: 'seamanship', name: '老于风涛', desc: '占位检定 +2，风暴损船概率减半' },
    { id: 'blockader', name: '封锁专家', desc: '所在海域封锁效率 +20%' },
    { id: 'vanguard', name: '先锋勇将', desc: '海战首轮炮击与接舷伤害 +30%' },
    { id: 'logistician', name: '舰队管家', desc: '我方舰船所受伤害 -12%' }
  ];

  // V21：三系科技各 16 级，每级有名称、解锁说明与真实修正
  const TECH_MAX = 16;
  const TECH_TRACKS = {
    adm: {
      name: '行政', icon: '⚖', color: '#d9b56a', desc: '税收、建设、国库与国务治理',
      levels: [
        { name: '部落记事', text: '建立最早的税册与户籍，税收 +1.5%。', mods: { tax: 0.015 } },
        { name: '田亩清丈', text: '重新丈量王畿田亩，建筑费用 -2%。', mods: { buildCost: -0.02 } },
        { name: '常设法庭', text: '王室法庭巡回审判，动乱 -1.5%。', mods: { unrest: -0.015 } },
        { name: '财政署', text: '设立中央财政署，税收 +2.5%。', mods: { tax: 0.025 } },
        { name: '行省文书', text: '统一行省公文制度，建筑费用 -3%。', mods: { buildCost: -0.03 } },
        { name: '铸币监管', text: '整顿铸币与成色，科技点积累 +3%。', mods: { techGain: 0.03 } },
        { name: '文官考课', text: '以考课黜陟地方官，税收 +2%。', mods: { tax: 0.02 } },
        { name: '王室档案', text: '建立王室档案库，科技点积累 +4%。', mods: { techGain: 0.04 } },
        { name: '国债制度', text: '以王室信用发行公债，贷款利息 -15%。', mods: { interest: -0.15 } },
        { name: '重商行政', text: '设商务专员督导作坊，生产 +5%。', mods: { production: 0.05 } },
        { name: '中央国库', text: '岁入直解国库，税收 +3%。', mods: { tax: 0.03 } },
        { name: '大学改革', text: '王室资助大学讲席，科技点积累 +5%。', mods: { techGain: 0.05 } },
        { name: '常备官僚', text: '职业官僚取代世袭书吏，建筑费用 -4%。', mods: { buildCost: -0.04 } },
        { name: '统计调查', text: '全国户口田赋大调查，生产 +4%。', mods: { production: 0.04 } },
        { name: '工坊特许', text: '特许手工工场扩张，生产 +6%。', mods: { production: 0.06 } },
        { name: '内阁制', text: '责任内阁统筹六部，税收 +4%、科技点积累 +4%。', mods: { tax: 0.04, techGain: 0.04 } }
      ]
    },
    dip: {
      name: '外交', icon: '✉', color: '#8fbfd6', desc: '贸易、使节、海军与对外声望',
      levels: [
        { name: '使节往来', text: '向邻国派遣常使，恶名累积 -5%。', mods: { ae: -0.05 } },
        { name: '海图测绘', text: '绘制近海航图，海权战力 +3%。', mods: { navyPower: 0.03 } },
        { name: '商约缔结', text: '与邻邦订立通商条约，贸易 +4%。', mods: { trade: 0.04 } },
        { name: '常驻使团', text: '设立常驻使馆，恶名累积 -8%。', mods: { ae: -0.08 } },
        { name: '航海条例', text: '统一造船规范，造船费用 -6%。', mods: { navyCost: -0.06 } },
        { name: '领事裁判', text: '在商埠设领事馆，贸易 +4%。', mods: { trade: 0.04 } },
        { name: '均势外交', text: '在列强间纵横捭阖，恶名累积 -10%。', mods: { ae: -0.10 } },
        { name: '远洋护航', text: '为商船队派遣护航舰，海权战力 +6%。', mods: { navyPower: 0.06 } },
        { name: '重商舰队', text: '商船与战舰合编，造船费用 -8%。', mods: { navyCost: -0.08 } },
        { name: '海权战略', text: '确立制海权学说，海权战力 +8%。', mods: { navyPower: 0.08 } },
        { name: '雇佣兵契约', text: '同瑞士与德意志佣兵立约，军费 -4%。', mods: { armyCost: -0.04 } },
        { name: '殖民特许状', text: '以特许状开拓远洋商路，贸易 +5%。', mods: { trade: 0.05 } },
        { name: '大国协调', text: '主导列强会议，恶名累积 -12%。', mods: { ae: -0.12 } },
        { name: '海上霸权', text: '舰队巡弋七海，海权战力 +10%。', mods: { navyPower: 0.10 } },
        { name: '全球使领', text: '使领网络遍及诸国，贸易 +6%、科技点积累 +3%。', mods: { trade: 0.06, techGain: 0.03 } },
        { name: '世界秩序', text: '以条约体系约束列强，恶名累积 -15%、贸易 +6%。', mods: { ae: -0.15, trade: 0.06 } }
      ]
    },
    mil: {
      name: '军事', icon: '⚔', color: '#d98c7a', desc: '陆军、海军、要塞与战争艺术',
      levels: [
        { name: '民兵操典', text: '编练地方民兵，人力增长 +4%。', mods: { manpower: 0.04 } },
        { name: '长矛方阵', text: '重组步兵方阵，纪律 +2%。', mods: { discipline: 0.02 } },
        { name: '筑城术', text: '改进城墙与箭楼，要塞防御 +3%。', mods: { fortDef: 0.03 } },
        { name: '火炮营', text: '解锁火炮团与卡拉克帆船，纪律 +2%。', mods: { discipline: 0.02 } },
        { name: '野战工事', text: '军队行军时构筑营垒，要塞防御 +4%。', mods: { fortDef: 0.04 } },
        { name: '轻型快帆', text: '解锁卡拉维尔帆船，海权战力 +4%。', mods: { navyPower: 0.04 } },
        { name: '职业军官', text: '以军校培养军官，纪律 +3%。', mods: { discipline: 0.03 } },
        { name: '棱堡体系', text: '星形棱堡取代高墙，要塞防御 +5%。', mods: { fortDef: 0.05 } },
        { name: '线列战术', text: '步兵以齐射与刺刀列阵，纪律 +3%。', mods: { discipline: 0.03 } },
        { name: '盖伦帆船', text: '解锁盖伦帆船，海权战力 +6%。', mods: { navyPower: 0.06 } },
        { name: '攻城炮术', text: '重型攻城炮改变围城，纪律 +3%。', mods: { discipline: 0.03 } },
        { name: '军事学院', text: '兴办陆军与海军学院，纪律 +3%、人力 +5%。', mods: { discipline: 0.03, manpower: 0.05 } },
        { name: '海陆协同', text: '陆海军联合作战，海权战力 +8%。', mods: { navyPower: 0.08 } },
        { name: '总参谋部', text: '常设参谋本部统筹战区，纪律 +4%。', mods: { discipline: 0.04 } },
        { name: '近代军制', text: '常备军与预备役结合，纪律 +4%、军费 -5%。', mods: { discipline: 0.04, armyCost: -0.05 } },
        { name: '军事革命', text: '全面军事革命，纪律 +5%、海权战力 +10%。', mods: { discipline: 0.05, navyPower: 0.10 } }
      ]
    }
  };

  // V21：可主动采纳的理念组（每组 5 条理念 + 完成奖励）
  const IDEA_COSTS = [240, 480, 760, 1080, 1440];
  const IDEA_REQ = [2, 4, 6, 8, 10];
  const IDEA_GROUPS = [
    {
      id: 'cameralism', name: '官房学派', icon: '⚖', track: 'adm', color: '#d9b56a',
      desc: '以国库、税制与王室工坊为核心的治国学问。', bonusText: '国库充盈：税收 +5% · 生产 +4%', bonusMods: { tax: 0.05, production: 0.04 },
      ideas: [
        { name: '统一税册', desc: '全国税册划一，偷漏税现象减少。', mods: { tax: 0.04 } },
        { name: '王室工坊', desc: '王室出资兴办工坊，带动百业。', mods: { production: 0.06 } },
        { name: '国债银行', desc: '设立王室银行承销国债。', mods: { interest: -0.20 } },
        { name: '驿道网络', desc: '修筑连通行省的官道与驿站。', mods: { buildCost: -0.05 } },
        { name: '御用商会', desc: '特许御用商会统购统销。', mods: { trade: 0.06 } }
      ]
    },
    {
      id: 'mercantilism', name: '重商主义', icon: '⛵', track: 'dip', color: '#8fbfd6',
      desc: '把贸易顺差与商船队视为国家命脉的学说。', bonusText: '商业霸权：贸易 +6% · 造船费用 -6%', bonusMods: { trade: 0.06, navyCost: -0.06 },
      ideas: [
        { name: '特许公司', desc: '授予海外贸易公司垄断特许。', mods: { trade: 0.06 } },
        { name: '护航舰队', desc: '为商船队配备护航战舰。', mods: { navyPower: 0.06 } },
        { name: '关税壁垒', desc: '以高关税保护本国工场。', mods: { trade: 0.05 } },
        { name: '海事法庭', desc: '统一海事法与船坞标准。', mods: { navyCost: -0.08 } },
        { name: '航运垄断', desc: '垄断关键航道的转运贸易。', mods: { trade: 0.08, ae: -0.05 } }
      ]
    },
    {
      id: 'standing', name: '常备军制', icon: '⚔', track: 'mil', color: '#d98c7a',
      desc: '以职业常备军取代临时征召的军事改革。', bonusText: '铁血陆军：纪律 +5% · 人力 +6%', bonusMods: { discipline: 0.05, manpower: 0.06 },
      ideas: [
        { name: '募兵制度', desc: '以军饷招募职业士兵。', mods: { manpower: 0.08 } },
        { name: '军械工场', desc: '王室军械工场批量打造装备。', mods: { armyCost: -0.05 } },
        { name: '步炮协同', desc: '步兵与炮兵按条令协同作战。', mods: { discipline: 0.03 } },
        { name: '辎重体系', desc: '建立随军辎重与补给站。', mods: { fortDef: 0.04 } },
        { name: '军官团', desc: '职业军官团成为军队骨干。', mods: { discipline: 0.04 } }
      ]
    },
    {
      id: 'maritime', name: '海权学派', icon: '🧭', track: 'dip', color: '#6fa8c9',
      desc: '相信制海权决定国运的航海与舰队理论。', bonusText: '七海舰队：海权战力 +8% · 造船费用 -5%', bonusMods: { navyPower: 0.08, navyCost: -0.05 },
      ideas: [
        { name: '造船规范', desc: '统一船坞流程与木料标准。', mods: { navyCost: -0.06 } },
        { name: '风帆战术', desc: '抢占上风位的舰队战术条令。', mods: { navyPower: 0.06 } },
        { name: '舰队操典', desc: '以旗语统一舰队阵型与航速。', mods: { navyPower: 0.05 } },
        { name: '海图学院', desc: '培养专职绘海官与领航员。', mods: { navyPower: 0.05, trade: 0.03 } },
        { name: '大洋海军', desc: '建造能在远洋长期作战的舰队。', mods: { navyPower: 0.08 } }
      ]
    },
    {
      id: 'diplomacy', name: '均势外交', icon: '✉', track: 'dip', color: '#b7a7d8',
      desc: '以联姻、使团与协调机制维持列强平衡。', bonusText: '欧陆协调：恶名 -10% · 贸易 +4%', bonusMods: { ae: -0.10, trade: 0.04 },
      ideas: [
        { name: '联姻网络', desc: '以王室联姻编织同盟网络。', mods: { ae: -0.08 } },
        { name: '常设使馆', desc: '在各国常驻使节与译员。', mods: { trade: 0.03 } },
        { name: '调停制度', desc: '主动仲裁邻国争端。', mods: { ae: -0.08 } },
        { name: '雇佣外交', desc: '以金钱与佣兵条约扩展影响。', mods: { armyCost: -0.04, ae: -0.04 } },
        { name: '大陆协调', desc: '构建集体安全与协调机制。', mods: { tolerance: 1, unrest: -0.02 } }
      ]
    },
    {
      id: 'fortress', name: '筑城学派', icon: '♜', track: 'mil', color: '#bfa58a',
      desc: '以棱堡、要塞链与国土纵深消耗来犯之敌。', bonusText: '金汤防线：要塞防御 +6% · 纪律 +3%', bonusMods: { fortDef: 0.06, discipline: 0.03 },
      ideas: [
        { name: '城墙修缮', desc: '加固旧城墙与城门。', mods: { fortDef: 0.04 } },
        { name: '棱堡设计', desc: '引入斜射面无死角的棱堡。', mods: { fortDef: 0.05 } },
        { name: '边地要塞', desc: '在崎岖边境修筑石堡链。', mods: { roughTerrain: 0.04 } },
        { name: '卫戍兵团', desc: '由常驻卫戍部队守卫要塞。', mods: { discipline: 0.02, armyCost: -0.03 } },
        { name: '国土纵深', desc: '以纵深防线迟滞敌军。', mods: { fortDef: 0.06, unrest: -0.02 } }
      ]
    },
    {
      id: 'piety', name: '信仰秩序', icon: '✝', track: 'adm', color: '#c9b98a',
      desc: '以教区、慈善与宗教会议稳固社会秩序。', bonusText: '信仰一统：宗教统一 +6 · 宽容 +1 · 动乱 -3%', bonusMods: { religiousUnity: 6, tolerance: 1, unrest: -0.03 },
      ideas: [
        { name: '教区学校', desc: '教区兴学推广读写与算术。', mods: { techGain: 0.04 } },
        { name: '宗教会议', desc: '召开教务会议化解教义争端。', mods: { tolerance: 1 } },
        { name: '慈善济贫', desc: '以济贫院与施粥安抚贫民。', mods: { unrest: -0.02 } },
        { name: '教产清查', desc: '清查教产并统一什一税。', mods: { religiousUnity: 3 } },
        { name: '信仰统一', desc: '确立国教的正统地位。', mods: { religiousUnity: 4, unrest: -0.03 } }
      ]
    }
  ];

  // 贸易节点用归一化坐标（0–1）定义，随地图网格缩放
  const TRADE_NODES = [
    { id: 'north', name: '北境航路', nx: 0.55, ny: 0.15, weight: 1.10, color: '#7fa8bf' },
    { id: 'west', name: '西海商路', nx: 0.15, ny: 0.44, weight: 1.71, color: '#9fb98a' },
    { id: 'gold', name: '金湾', nx: 0.48, ny: 0.48, weight: 0.70, color: '#d8b96a' },
    { id: 'south', name: '南陆集散地', nx: 0.34, ny: 0.76, weight: 0.68, color: '#c08a63' },
    { id: 'east', name: '东境关市', nx: 0.84, ny: 0.53, weight: 1.26, color: '#b58aa8' },
    { id: 'pilgrim', name: '圣城香路', nx: 0.67, ny: 0.74, weight: 0.77, color: '#c9b7d8' },
    { id: 'frost', name: '霜湾航路', nx: 0.31, ny: 0.19, weight: 1.10, color: '#8fb3c9' },
    { id: 'amber', name: '琥珀之路', nx: 0.69, ny: 0.28, weight: 0.89, color: '#d6a66a' },
    { id: 'incense', name: '熏香海岸', nx: 0.88, ny: 0.80, weight: 1.92, color: '#c08ab5' },
    { id: 'sun', name: '日冕商路', nx: 0.17, ny: 0.63, weight: 1.43, color: '#e0a95c' }
  ];

  const GREAT_WORKS = {
    palace: { name: '王宫', icon: '♛', cost: 4320, desc: '税收 +4% · 威望 +15 · 合法性 +5', mods: { tax: 0.04 } },
    cathedral: { name: '大教堂', icon: '✝', cost: 5280, desc: '宗教统一 +5 · 动乱 -2% · 稳定 +1', mods: { religiousUnity: 5, unrest: -0.02 } },
    road: { name: '皇家大道', icon: '≡', cost: 3840, desc: '贸易 +8% · 行军速度 +10%', mods: { trade: 0.08 } },
    arsenal: { name: '皇家兵工厂', icon: '⚔', cost: 5760, desc: '纪律 +3% · 人力 +10%', mods: { discipline: 0.03, manpower: 0.10 } }
  };

  // V23：将领特质扩展为 14 种，覆盖进攻 / 防守 / 机动 / 围城 / 后勤 / 成长
  const GENERAL_TRAITS = [
    { id: 'siege', name: '攻坚', desc: '进攻时战力 +8%，围城进度 +20%', kind: 'siege' },
    { id: 'hold', name: '坚守', desc: '防守时战力 +12%', kind: 'def' },
    { id: 'cav', name: '骁骑', desc: '骑兵占比超过 20% 时战力 +12%', kind: 'atk' },
    { id: 'log', name: '宿将', desc: '军团传统获取 +25%，部队损耗 -15%', kind: 'log' },
    { id: 'march', name: '疾行', desc: '所率军团行军速度 +16%', kind: 'man' },
    { id: 'art', name: '炮术大师', desc: '炮兵占比超过 15% 时进攻战力 +12%', kind: 'atk' },
    { id: 'trick', name: '奇袭', desc: '作为进攻方时首轮会战战力 +25%', kind: 'atk' },
    { id: 'iron', name: '铁壁', desc: '作为防守方时首轮会战战力 +20%', kind: 'def' },
    { id: 'drill', name: '练兵严明', desc: '所率军团战力 +4%，军队经验获取 +15%', kind: 'atk' },
    { id: 'beloved', name: '爱兵如子', desc: '士气恢复速度 +35%，部队损耗 -10%', kind: 'log' },
    { id: 'qmaster', name: '后勤官', desc: '补给上限 +20%，部队损耗 -20%', kind: 'log' },
    { id: 'raid', name: '劫掠者', desc: '围城进度 +12%，攻占后获得额外战利品', kind: 'siege' },
    { id: 'lucky', name: '福将', desc: '会战中战力 +6%，士气损失 -10%', kind: 'def' },
    { id: 'veteran', name: '百战', desc: '战力 +5%，将领经验获取 +25%', kind: 'xp' }
  ];

  const RULER_TRAITS = [
    { id: 'administrator', name: '行政家', good: true, desc: '税收 +5% · 建筑费用 -4%', mods: { tax: 0.05, buildCost: -0.04 } },
    { id: 'warrior', name: '军旅出身', good: true, desc: '纪律 +3% · 人力 +5%', mods: { discipline: 0.03, manpower: 0.05 } },
    { id: 'diplomat', name: '舌辩之士', good: true, desc: '贸易 +6% · 军费 -3%', mods: { trade: 0.06, armyCost: -0.03 } },
    { id: 'reformer', name: '改革者', good: true, desc: '科技费用 -5% · 动乱 +2%', mods: { techCost: -0.05, unrest: 0.02 } },
    { id: 'patron', name: '艺术赞助人', good: true, desc: '建筑费用 -3% · 科技费用 -2%', mods: { buildCost: -0.03, techCost: -0.02 } },
    { id: 'pious', name: '虔信者', good: true, desc: '动乱 -3% · 人力 +2%', mods: { unrest: -0.03, manpower: 0.02 } },
    { id: 'greedy', name: '贪婪', good: false, desc: '税收 +8% · 动乱 +3%', mods: { tax: 0.08, unrest: 0.03 } },
    { id: 'sickly', name: '体弱', good: false, desc: '纪律 -2% · 人力 -5%', mods: { discipline: -0.02, manpower: -0.05 } },
    { id: 'zealot', name: '宗教狂热', good: false, desc: '人力 +6% · 科技费用 +3%', mods: { manpower: 0.06, techCost: 0.03 } },
    { id: 'indolent', name: '怠惰', good: false, desc: '税收 -3% · 贸易 -3%', mods: { tax: -0.03, trade: -0.03 } }
  ];

  const ADVISOR_ROLES = {
    adm: { name: '行政', desc: '财政、建设与吏治', icon: '▤', titles: ['财政大臣', '掌玺大臣', '度支使'] },
    dip: { name: '外交', desc: '商路、谈判与谍报', icon: '✉', titles: ['外务大臣', '商务使节', '宫廷掌礼'] },
    mil: { name: '军事', desc: '军团、纪律与后勤', icon: '⚔', titles: ['军务大臣', '元帅副手', '城防总管'] }
  };
  const ADVISOR_NAMES = ['贝特朗', '克莱门特', '伊莎贝尔', '洛伦佐', '玛蒂尔达', '奥托', '塞尔吉奥', '阿德莱德', '菲利普', '康斯坦丝', '尤利安', '罗莎琳'];
  const ADVISOR_TRAITS = ['老练', '谨慎', '贪婪', '博学', '善战', '清廉'];

  const EVENTS = [
    {
      id: 'harvest', title: '丰收之年', icon: '❦', when: 'always', weight: 10,
      text: '风调雨顺，谷仓堆满。地方贵族请求王室减轻税负，商人们则希望趁机囤积居奇。',
      options: [
        { label: '征收什一税', hint: '+80 金币', effects: { gold: 80 } },
        { label: '减免赋税', hint: '+1 稳定度', effects: { stability: 1 } }
      ]
    },
    {
      id: 'court_plot', title: '宫廷阴谋', icon: '♟', when: 'always', weight: 8,
      text: '一封密信揭发数位廷臣暗中结党。宫廷里人人自危，王座下的阴影比往常更深。',
      options: [
        { label: '彻查到底', hint: '-40 金币，+1 稳定度', effects: { gold: -40, stability: 1 } },
        { label: '妥协安抚', hint: '-1 稳定度', effects: { stability: -1 } }
      ]
    },
    {
      id: 'border_raid', title: '边境劫掠', icon: '✹', when: 'peace', weight: 7,
      text: '边境村庄遭不明骑手劫掠，难民涌入城镇。地方守军请求增援。',
      options: [
        { label: '派兵清剿', hint: '-1,500 人力', effects: { manpower: -1500 } },
        { label: '出钱安抚', hint: '-60 金币', effects: { gold: -60 } }
      ]
    },
    {
      id: 'plague', title: '瘟疫蔓延', icon: '☠', when: 'always', weight: 5,
      text: '港口传来噩耗，疫病沿着商路蔓延。医师束手无策，教堂挤满了祈祷的人群。',
      options: [
        { label: '封锁疫区', hint: '-2,000 人力', effects: { manpower: -2000 } },
        { label: '祈求神明', hint: '-1 稳定度', effects: { stability: -1 } }
      ]
    },
    {
      id: 'great_general', title: '名将来投', icon: '⚔', when: 'war', weight: 7,
      text: '一位久经战阵的将军带着亲兵来到都城，愿为你效力。他要求一支军队与相应的尊重。',
      options: [
        { label: '委以重任', hint: '一支军队获得名将', effects: { general: 3 } },
        { label: '厚赐遣返', hint: '+50 金币', effects: { gold: 50 } }
      ]
    },
    {
      id: 'merchant_petition', title: '商人请愿', icon: '⚖', when: 'peace', weight: 8,
      text: '各大商会联名上书，请求降低过境税并授予新的贸易特许。国库与商人的耐心都在流逝。',
      options: [
        { label: '授予特许', hint: '-40 金币，+1 稳定度', effects: { gold: -40, stability: 1 } },
        { label: '加征关税', hint: '+60 金币，-1 稳定度', effects: { gold: 60, stability: -1 } }
      ]
    },
    {
      id: 'religious_strife', title: '教义之争', icon: '✝', when: 'always', weight: 6,
      text: '教士们在广场上公开辩论，言辞逐渐变成咒骂。民众分成两派，骚动正在酝酿。',
      options: [
        { label: '召开宗教会议', hint: '-50 金币，+1 稳定度', effects: { gold: -50, stability: 1 } },
        { label: '支持一方', hint: '+80 金币，-1 稳定度', effects: { gold: 80, stability: -1 } }
      ]
    },
    {
      id: 'university', title: '大学建立', icon: '❧', when: 'peace', weight: 5,
      text: '一群学者请求在都城建立大学。他们说，知识会比城墙更长久地守护这个国家。',
      options: [
        { label: '资助大学', hint: '-80 金币，+60 科技点', effects: { gold: -80, tech: 60 } },
        { label: '婉言拒绝', hint: '无变化', effects: {} }
      ]
    },
    {
      id: 'merc_captain', title: '佣兵队长', icon: '⛨', when: 'war', weight: 6,
      text: '一位佣兵队长在营地外求见，声称能带来四个团的老兵，价格公道，忠诚另议。',
      options: [
        { label: '雇用兵团', hint: '-80 金币，+4 团兵力', effects: { gold: -80, regiments: 4 } },
        { label: '谢绝', hint: '无变化', effects: {} }
      ]
    },
    {
      id: 'succession', title: '继承争议', icon: '♛', when: 'always', weight: 5,
      text: '一位远房亲属宣称王位应归其所有。若干大贵族态度暧昧，边境要塞的指挥官尚未表态。',
      options: [
        { label: '强力镇压', hint: '-40 金币，+1 稳定度', effects: { gold: -40, stability: 1 } },
        { label: '妥协分权', hint: '+80 金币，-1 稳定度', effects: { gold: 80, stability: -1 } }
      ]
    },
    {
      id: 'peasant_revolt', title: '农民起义', icon: '❦', when: 'lowStability', weight: 8,
      text: '赋税与饥荒压垮了乡村。数以千计的农民拿起草叉，烧毁了税吏的宅邸。',
      options: [
        { label: '招抚赈济', hint: '-70 金币', effects: { gold: -70 } },
        { label: '武力镇压', hint: '-2,000 人力，-1 稳定度', effects: { manpower: -2000, stability: -1 } }
      ]
    },
    {
      id: 'explorer', title: '远航归来', icon: '⚓', when: 'peace', weight: 5,
      text: '一艘远航船带回香料、异国鸟羽与一张画满海岸线的羊皮纸。船长请求王室的赏赐。',
      options: [
        { label: '重赏探险家', hint: '+120 金币', effects: { gold: 120 } },
        { label: '没收货物', hint: '+160 金币，-1 稳定度', effects: { gold: 160, stability: -1 } }
      ]
    },
    {
      id: 'army_review', title: '阅兵大典', icon: '✪', when: 'peace', weight: 5,
      text: '将军们请求举行一场盛大的阅兵，以震慑邻国并鼓舞士气。账房先生在一旁咳嗽。',
      options: [
        { label: '举行阅兵', hint: '-50 金币，全军士气提升', effects: { gold: -50, morale: 20 } },
        { label: '节省开支', hint: '无变化', effects: {} }
      ]
    },
    {
      id: 'royal_marriage', title: '王室联姻', icon: '◈', when: 'always', weight: 7,
      text: '一个邻国派来使节，提议以联姻巩固两国关系。肖像画上的对象看上去还算体面。',
      options: [
        { label: '缔结婚约', hint: '与随机邻国关系 +25', effects: { relationRandom: 25 } },
        { label: '婉拒', hint: '关系 -10', effects: { relationRandom: -10 } }
      ]
    },
    {
      id: 'fire', title: '京城大火', icon: '✹', when: 'always', weight: 4,
      text: '都城作坊区燃起大火，火势借着夜风蔓延。市民们在浓烟中抢救家产。',
      options: [
        { label: '拨款重建', hint: '-80 金币', effects: { gold: -80 } },
        { label: '暂缓处理', hint: '-1 稳定度', effects: { stability: -1 } }
      ]
    },
    {
      id: 'silver_mine', title: '银矿发现', icon: '⚒', when: 'always', weight: 5,
      text: '矿工在荒山中发现一条富银矿脉。消息传开，投机者与税吏同时涌向那里。',
      options: [
        { label: '王室开采', hint: '+150 金币', effects: { gold: 150 } },
        { label: '委托商人', hint: '+80 金币，+1 稳定度', effects: { gold: 80, stability: 1 } }
      ]
    },
    {
      id: 'veterans', title: '老兵请愿', icon: '✪', when: 'peace', weight: 5,
      text: '一群退役老兵在宫门外请愿，要求土地与抚恤。他们身上的伤疤是最好的证明。',
      options: [
        { label: '发放抚恤', hint: '-50 金币，+2,000 人力', effects: { gold: -50, manpower: 2000 } },
        { label: '安置屯田', hint: '+1 稳定度', effects: { stability: 1 } }
      ]
    },
    {
      id: 'insult', title: '外交羞辱', icon: '✉', when: 'always', weight: 5,
      text: '邻国使节在宴会上公然嘲讽你的君主。消息已经传遍各国宫廷，所有人都在等待回应。',
      options: [
        { label: '强硬回击', hint: '+1 稳定度，关系 -15', effects: { stability: 1, relationRandom: -15 } },
        { label: '隐忍不发', hint: '-1 稳定度', effects: { stability: -1 } }
      ]
    },
    {
      id: 'famine', title: '饥荒', icon: '❦', when: 'always', weight: 5,
      text: '连年的坏收成耗尽存粮，面包价格飞涨。城市里开始出现饿殍，粮仓外挤满了人。',
      options: [
        { label: '开仓赈灾', hint: '-70 金币', effects: { gold: -70 } },
        { label: '无暇顾及', hint: '-1 稳定度，-1,000 人力', effects: { stability: -1, manpower: -1000 } }
      ]
    },
    {
      id: 'spy_master', title: '谍报大师', icon: '⚿', when: 'war', weight: 5,
      text: '一位自称掌握敌国全部布防图的人求见。他开价不菲，但战争本身就是一场豪赌。',
      options: [
        { label: '重金收买', hint: '-60 金币，+30 科技点', effects: { gold: -60, tech: 30 } },
        { label: '将其驱逐', hint: '无变化', effects: {} }
      ]
    }
  ];


  /* ============================================================
     V2：政府、宗教、文化、贸易、理念、法律、阶层、任务
     ============================================================ */
  const RELIGIONS = {
    light:   { name: '圣光教', short: '圣光', color: '#d8c27a', icon: '✝', desc: '以圣座为中心的普世教会，强调秩序、庇护与什一税。' },
    newmoon: { name: '新月教', short: '新月', color: '#69b39a', icon: '☾', desc: '起源于南方沙海的信仰，商队、学者与骑兵共同传播。' },
    oldgods: { name: '旧神信仰', short: '旧神', color: '#9b8fc4', icon: 'ᚱ', desc: '森林、峡湾与草原上的古老诸神，重视血誓与自然。' }
  };

  const CULTURES = {
    ald: { name: '阿尔德人', group: 'west' }, vas: { name: '瓦斯人', group: 'north' },
    mar: { name: '马伦萨人', group: 'west' }, zah: { name: '扎赫里姆人', group: 'south' },
    kor: { name: '科尔瓦特人', group: 'east' }, lum: { name: '卢门人', group: 'west' },
    tar: { name: '塔尔西斯人', group: 'west' }, hig: { name: '高脊人', group: 'north' },
    vel: { name: '维拉人', group: 'west' }, drak: { name: '德拉肯人', group: 'north' },
    sah: { name: '萨希姆人', group: 'south' }, holy: { name: '圣座人', group: 'west' },
    kaz: { name: '卡兹人', group: 'east' },
    thal: { name: '塔拉人', group: 'isles' }, mist: { name: '雾礁人', group: 'isles' }
  };

  const GOVERNMENTS = {
    feudal:    { name: '封建君主制', desc: '王冠依赖封臣的剑与忠诚。', mods: { manpower: 0.05, legitimacy: 0.10 } },
    merchant:  { name: '商业共和制', desc: '议会由商会把持，账本就是宪法。', mods: { trade: 0.15, tax: 0.05, armyCost: -0.10, navyPower: 0.10, navyCost: -0.08 } },
    maritime:  { name: '海洋同盟', desc: '群岛的港口以共同的海军与海图结成同盟。', mods: { navyPower: 0.22, navyCost: -0.14, trade: 0.10, discipline: 0.02 } },
    theocracy: { name: '神权国', desc: '教权与王权合一，信仰就是法律。', mods: { tolerance: 1, unrest: -0.05, legitimacy: 0.10 } },
    tribal:    { name: '部落联盟', desc: '各部首领在战鼓声中推举共主。', mods: { manpower: 0.15, tax: -0.08, armyCost: -0.05 } },
    autocracy: { name: '专制沙皇国', desc: '沙皇的意志越过贵族，直达每一座村庄。', mods: { discipline: 0.04, manpower: 0.05, unrest: 0.03 } }
  };

  const TRADE_GOODS = {
    grain:    { name: '谷物', icon: '🌾', value: 1.00, color: '#c9b46a', terrain: ['plains', 'farmland'] },
    wine:     { name: '葡萄酒', icon: '🍷', value: 1.20, color: '#a35b63', terrain: ['farmland', 'hills'] },
    wool:     { name: '羊毛', icon: '🐑', value: 1.00, color: '#b9b2a1', terrain: ['plains', 'hills'] },
    cloth:    { name: '织物', icon: '🧵', value: 1.50, color: '#b98cae', terrain: ['plains', 'farmland'] },
    iron:     { name: '铁', icon: '⛏', value: 1.60, color: '#8d99a5', terrain: ['hills', 'mountains'] },
    salt:     { name: '盐', icon: '🧂', value: 1.30, color: '#d8d4c8', terrain: ['desert', 'marsh'] },
    timber:   { name: '木材', icon: '🪵', value: 1.10, color: '#8a6a45', terrain: ['forest', 'tundra'] },
    spices:   { name: '香料', icon: '🌶', value: 2.00, color: '#c96b46', terrain: ['desert', 'hills'] },
    silk:     { name: '丝绸', icon: '🧶', value: 2.20, color: '#d6a0b8', terrain: ['farmland', 'hills'] },
    gold:     { name: '黄金', icon: '◉', value: 2.80, color: '#e0c060', terrain: ['mountains', 'desert'] },
    fish:     { name: '渔获', icon: '🐟', value: 0.90, color: '#6f9fae', terrain: ['tundra', 'plains'] },
    livestock:{ name: '牲畜', icon: '🐎', value: 0.85, color: '#a6825a', terrain: ['plains', 'hills'] }
  };

  const LAWS = {
    central: {
      name: '地方治理', options: [
        { id: 'local', name: '地方自治', desc: '地方贵族自行治理，税收略低但秩序更稳。', mods: { tax: -0.05, manpower: 0.05, unrest: -0.05 } },
        { id: 'crown', name: '中央集权', desc: '派往各地的王室法官与税吏扩大王权。', mods: { tax: 0.08, unrest: 0.05, corruption: 0.10 } }
      ]
    },
    army: {
      name: '兵役制度', options: [
        { id: 'levy', name: '征召兵', desc: '农忙为农、战时为兵，人力充沛但训练不足。', mods: { manpower: 0.15, discipline: -0.03 } },
        { id: 'standing', name: '常备军', desc: '职业士兵常年操练，耗费较高但战力更强。', mods: { discipline: 0.05, manpower: -0.05, armyCost: 0.10 } }
      ]
    },
    faith: {
      name: '宗教政策', options: [
        { id: 'tolerant', name: '宗教宽容', desc: '允许异见存在，降低动乱但传教迟缓。', mods: { tolerance: 1, missionary: -0.20, unrest: -0.05 } },
        { id: 'zeal', name: '国教至上', desc: '以国家教会统一思想，传教迅猛但少数教派不满。', mods: { missionary: 0.30, tolerance: -1, unrest: 0.03 } }
      ]
    }
  };

  const ESTATES = [
    { id: 'nobles', name: '贵族', icon: '⚔', color: '#c9a45c', desc: '提供军官、骑兵与传统合法性，但反对集权。' },
    { id: 'clergy', name: '教会', icon: '✝', color: '#d8c27a', desc: '维持信仰统一与慈善，影响稳定与传教。' },
    { id: 'burghers', name: '商人', icon: '⚖', color: '#69b39a', desc: '经营集市与贸易，提供税收与贷款。' },
    { id: 'commons', name: '平民', icon: '🌾', color: '#b9b2a1', desc: '耕种、征募与生产的主力，最容易被税负激怒。' }
  ];

  const NATION_EXTRAS = {
    aldoria:    { government: 'feudal',    religion: 'light',   group: 'west',  prestige: 20, legitimacy: 86, corruption: 3, inflation: 0, laws: { central: 'crown', army: 'levy', faith: 'tolerant' } },
    vastermark: { government: 'feudal',    religion: 'oldgods', group: 'north', prestige: 14, legitimacy: 72, corruption: 5, inflation: 1, laws: { central: 'local', army: 'levy', faith: 'tolerant' } },
    marenza:    { government: 'merchant',  religion: 'light',   group: 'west',  prestige: 16, legitimacy: 76, corruption: 7, inflation: 2, laws: { central: 'local', army: 'standing', faith: 'tolerant' } },
    zahrim:     { government: 'feudal',    religion: 'newmoon', group: 'south', prestige: 18, legitimacy: 82, corruption: 5, inflation: 1, laws: { central: 'crown', army: 'levy', faith: 'zeal' } },
    korvath:    { government: 'autocracy', religion: 'oldgods', group: 'east',  prestige: 26, legitimacy: 74, corruption: 9, inflation: 2, laws: { central: 'crown', army: 'standing', faith: 'zeal' } },
    lumen:      { government: 'feudal',    religion: 'light',   group: 'west',  prestige: 10, legitimacy: 80, corruption: 2, inflation: 0, laws: { central: 'local', army: 'standing', faith: 'tolerant' } },
    tarsis:     { government: 'feudal',    religion: 'light',   group: 'west',  prestige: 19, legitimacy: 80, corruption: 4, inflation: 0, laws: { central: 'local', army: 'levy', faith: 'zeal' } },
    highreach:  { government: 'feudal',    religion: 'oldgods', group: 'north', prestige: 12, legitimacy: 70, corruption: 5, inflation: 1, laws: { central: 'local', army: 'levy', faith: 'tolerant' } },
    vela:       { government: 'merchant',  religion: 'light',   group: 'west',  prestige: 8,  legitimacy: 68, corruption: 6, inflation: 2, laws: { central: 'local', army: 'standing', faith: 'tolerant' } },
    drakenwald: { government: 'tribal',    religion: 'oldgods', group: 'north', prestige: 10, legitimacy: 64, corruption: 6, inflation: 1, laws: { central: 'local', army: 'levy', faith: 'zeal' } },
    sahim:      { government: 'tribal',    religion: 'newmoon', group: 'south', prestige: 12, legitimacy: 66, corruption: 7, inflation: 2, laws: { central: 'local', army: 'levy', faith: 'tolerant' } },
    holysee:    { government: 'theocracy', religion: 'light',   group: 'west',  prestige: 32, legitimacy: 92, corruption: 3, inflation: 0, laws: { central: 'crown', army: 'levy', faith: 'zeal' } },
    norvald:    { government: 'feudal',    religion: 'oldgods', group: 'north', prestige: 10, legitimacy: 70, corruption: 5, inflation: 1, laws: { central: 'local', army: 'levy', faith: 'tolerant' } },
    caldwyn:    { government: 'feudal',    religion: 'light',   group: 'west',  prestige: 15, legitimacy: 78, corruption: 4, inflation: 0, laws: { central: 'local', army: 'levy', faith: 'tolerant' } },
    thalen:     { government: 'merchant',  religion: 'light',   group: 'west',  prestige: 12, legitimacy: 74, corruption: 6, inflation: 2, laws: { central: 'local', army: 'standing', faith: 'tolerant' } },
    veronne:    { government: 'feudal',    religion: 'light',   group: 'west',  prestige: 16, legitimacy: 80, corruption: 3, inflation: 0, laws: { central: 'crown', army: 'standing', faith: 'tolerant' } },
    ostmark:    { government: 'feudal',    religion: 'oldgods', group: 'north', prestige: 10, legitimacy: 68, corruption: 5, inflation: 1, laws: { central: 'local', army: 'levy', faith: 'zeal' } },
    solis:      { government: 'feudal',    religion: 'light',   group: 'west',  prestige: 14, legitimacy: 80, corruption: 4, inflation: 0, laws: { central: 'local', army: 'levy', faith: 'zeal' } },
    kaldor:     { government: 'merchant',  religion: 'light',   group: 'west',  prestige: 9,  legitimacy: 70, corruption: 6, inflation: 2, laws: { central: 'local', army: 'standing', faith: 'tolerant' } },
    myrra:      { government: 'merchant',  religion: 'newmoon', group: 'south', prestige: 11, legitimacy: 72, corruption: 7, inflation: 2, laws: { central: 'local', army: 'levy', faith: 'tolerant' } },
    ephira:     { government: 'feudal',    religion: 'light',   group: 'west',  prestige: 12, legitimacy: 82, corruption: 3, inflation: 0, laws: { central: 'crown', army: 'levy', faith: 'tolerant' } },
    varkhan:    { government: 'tribal',    religion: 'oldgods', group: 'east',  prestige: 12, legitimacy: 66, corruption: 6, inflation: 2, laws: { central: 'local', army: 'levy', faith: 'zeal' } },
    kharzun:    { government: 'tribal',    religion: 'oldgods', group: 'east',  prestige: 8,  legitimacy: 60, corruption: 7, inflation: 2, laws: { central: 'local', army: 'levy', faith: 'zeal' } },
    sarepta:    { government: 'feudal',    religion: 'newmoon', group: 'south', prestige: 14, legitimacy: 78, corruption: 5, inflation: 1, laws: { central: 'local', army: 'levy', faith: 'tolerant' } }
  };

  const NATIONAL_IDEAS = {
    aldoria: [
      { name: '帝国法统', desc: '王冠被视为旧帝国的合法延续。', mods: { legitimacy: 0.15, tax: 0.05 } },
      { name: '中央平原', desc: '肥沃的河谷养活了密集的人口。', mods: { production: 0.10, manpower: 0.10 } },
      { name: '贵族议会', desc: '让贵族在议会中发声，比压服他们更便宜。', mods: { unrest: -0.08, tolerance: 1 } },
      { name: '王冠之光', desc: '宫廷的辉煌让欧洲君主侧目。', mods: { prestige: 0.6, discipline: 0.04 } }
    ],
    vastermark: [
      { name: '峡湾征召', desc: '每个自由民都是潜在的战士。', mods: { manpower: 0.15 } },
      { name: '山地猎手', desc: '在崎岖地形中如鱼得水。', mods: { roughTerrain: 0.12 } },
      { name: '冰霜韧性', desc: '严寒与长途行军磨不垮北境人。', mods: { attrition: -0.20 } },
      { name: '长船遗产', desc: '沿海市镇与远方商路仍有旧日联系。', mods: { trade: 0.10, tax: 0.04 } }
    ],
    marenza: [
      { name: '十二商会', desc: '商会共同执政，账本从不说谎。', mods: { trade: 0.15 } },
      { name: '银行家', desc: '贷款与汇兑让战争变得可以计算。', mods: { interest: -0.20, tax: 0.06 } },
      { name: '雇佣军合同', desc: '金币能买来最专业的刀剑。', mods: { discipline: 0.05, armyCost: -0.10 } },
      { name: '海港网络', desc: '每一座港口都是一条财富的支流。', mods: { production: 0.10, trade: 0.08 } }
    ],
    zahrim: [
      { name: '沙海商队', desc: '驼铃连接绿洲与远方市场。', mods: { trade: 0.15 } },
      { name: '绿洲农业', desc: '有限的水源被用到极致。', mods: { production: 0.12 } },
      { name: '沙漠骑兵', desc: '轻骑从沙丘后出现，又消失于热浪。', mods: { cavPower: 0.15 } },
      { name: '新月学者', desc: '星盘、药典与代数在宫廷中流传。', mods: { techCost: -0.08, tolerance: 1 } }
    ],
    korvath: [
      { name: '沙皇专制', desc: '没有贵族能阻挡沙皇的意志。', mods: { discipline: 0.05, manpower: 0.08 } },
      { name: '草原骑兵', desc: '辽阔草原养育了可怕的骑兵。', mods: { cavPower: 0.18 } },
      { name: '哥萨克', desc: '边境的自由战士为沙皇而战。', mods: { manpower: 0.12, attrition: -0.10 } },
      { name: '第三罗马', desc: '新的信仰中心在东方的穹顶下升起。', mods: { legitimacy: 0.10, prestige: 0.5 } }
    ],
    lumen: [
      { name: '白塔学者', desc: '学者与工匠受到王室庇护。', mods: { techCost: -0.12 } },
      { name: '密探网络', desc: '消息比军队更早抵达。', mods: { ae: -0.15, prestige: 0.3 } },
      { name: '古老公国', desc: '千年的法统不是一纸空文。', mods: { legitimacy: 0.15 } },
      { name: '中立外交', desc: '在强邻之间跳舞，也是一门艺术。', mods: { armyCost: -0.10, tolerance: 1 } }
    ],
    tarsis: [
      { name: '骑士传统', desc: '荣誉与冲锋是贵族的必修课。', mods: { cavPower: 0.12, discipline: 0.03 } },
      { name: '丘陵堡垒', desc: '每一座石堡都卡住一条道路。', mods: { fortDef: 0.15 } },
      { name: '葡萄园', desc: '河谷的葡萄酒远销各国。', mods: { production: 0.10, trade: 0.05 } },
      { name: '荣誉法典', desc: '誓言一旦出口，就不能收回。', mods: { prestige: 0.5, legitimacy: 0.08 } }
    ],
    highreach: [
      { name: '山地王国', desc: '高脊人熟悉每一条山口。', mods: { roughTerrain: 0.15 } },
      { name: '鹰巢要塞', desc: '要塞建在鹰都飞不上的地方。', mods: { fortDef: 0.20 } },
      { name: '山腹矿脉', desc: '铁与银从岩层深处流出。', mods: { production: 0.10, tax: 0.04 } },
      { name: '部族议会', desc: '山地部族在战旗下联合。', mods: { manpower: 0.12 } }
    ],
    vela: [
      { name: '自由市', desc: '城市的空气使人自由，也使人富有。', mods: { trade: 0.15, tax: 0.04 } },
      { name: '造船厂', desc: '木材、沥青与绳索堆满码头。', mods: { production: 0.10 } },
      { name: '佣兵合同', desc: '维拉的船长也出租士兵。', mods: { discipline: 0.04, armyCost: -0.08 } },
      { name: '海风', desc: '来自海上的财富从未停歇。', mods: { trade: 0.08, prestige: 0.3 } }
    ],
    drakenwald: [
      { name: '森林猎手', desc: '狼林中的每一棵树都是屏障。', mods: { roughTerrain: 0.18 } },
      { name: '狼林血誓', desc: '部族以血誓团结在狼旗下。', mods: { manpower: 0.12, legitimacy: 0.08 } },
      { name: '古老血统', desc: '德拉肯的贵族自称有狼神血脉。', mods: { legitimacy: 0.12, prestige: 0.3 } },
      { name: '掠夺传统', desc: '战争本身就是一种经济。', mods: { discipline: 0.04, armyCost: -0.10 } }
    ],
    sahim: [
      { name: '月泉商路', desc: '泉水与商队让沙漠边缘繁荣。', mods: { trade: 0.15 } },
      { name: '沙漠向导', desc: '没有向导的军队会死在沙里。', mods: { attrition: -0.25 } },
      { name: '部落联盟', desc: '松散的联盟在战时变得可怕。', mods: { manpower: 0.15 } },
      { name: '香料贸易', desc: '一小袋香料胜过一箱白银。', mods: { production: 0.10, trade: 0.06 } }
    ],
    holysee: [
      { name: '圣座', desc: '圣座的声音越过国界。', mods: { tolerance: 1, legitimacy: 0.15, prestige: 0.5 } },
      { name: '什一税', desc: '信徒的奉献支撑起教会。', mods: { tax: 0.10 } },
      { name: '修道院', desc: '修士开垦荒地、抄写典籍。', mods: { production: 0.10, techCost: -0.05 } },
      { name: '圣战', desc: '为信仰而战的人不惧怕死亡。', mods: { discipline: 0.05, manpower: 0.08 } }
    ],
    norvald: [
      { name: '冰峡渔场', desc: '寒冷的海流带来丰沛渔获。', mods: { production: 0.10, tax: 0.04 } },
      { name: '峡湾民兵', desc: '每个自由民都熟悉峡湾中的每条航线。', mods: { manpower: 0.12, discipline: 0.03 } },
      { name: '边地法团', desc: '古老的议事法团在伯爵领内拥有权威。', mods: { unrest: -0.06, legitimacy: 0.08 } },
      { name: '北境航路', desc: '冰海商船让偏远的峡湾不再闭塞。', mods: { trade: 0.10, attrition: -0.10 } }
    ],
    caldwyn: [
      { name: '铁桦骑队', desc: '铁桦林养育的良马是王国的利刃。', mods: { cavPower: 0.12 } },
      { name: '诸侯誓约', desc: '封臣在铁桦树下向国王宣誓效忠。', mods: { legitimacy: 0.12, prestige: 0.3 } },
      { name: '林地要塞', desc: '每座城堡都卡住林间要道。', mods: { fortDef: 0.12 } },
      { name: '联姻网络', desc: '卡尔德温的婚约遍布邻近诸国。', mods: { ae: -0.12, prestige: 0.3 } }
    ],
    thalen: [
      { name: '十三船主', desc: '十三张赞成票决定自由邦的方向。', mods: { trade: 0.15 } },
      { name: '银港钱庄', desc: '汇票与贷款让商船队从不缺钱。', mods: { interest: -0.20, tax: 0.05 } },
      { name: '商船护航', desc: '武装商船保护着每一段航线。', mods: { armyCost: -0.08, trade: 0.05 } },
      { name: '自由契约', desc: '契约而不是血统决定一个人的地位。', mods: { tolerance: 1, unrest: -0.05 } }
    ],
    veronne: [
      { name: '钟楼学院', desc: '钟表匠与学者在学院中切磋。', mods: { techCost: -0.10 } },
      { name: '重装骑士', desc: '维罗纳骑士身披最精良的板甲。', mods: { cavPower: 0.10, discipline: 0.03 } },
      { name: '工匠行会', desc: '钟楼、织机与武器工坊闻名大陆。', mods: { production: 0.10, buildCost: -0.05 } },
      { name: '小帝国法统', desc: '公爵自称古帝国西部的继承者。', mods: { legitimacy: 0.12, prestige: 0.3 } }
    ],
    ostmark: [
      { name: '边地军屯', desc: '边防军户在冻土上扎下根。', mods: { manpower: 0.12, attrition: -0.10 } },
      { name: '山林猎手', desc: '山中猎户比正规军更熟悉边境。', mods: { roughTerrain: 0.15 } },
      { name: '苍鹰要塞', desc: '苍鹰堡俯瞰着整条北境山口。', mods: { fortDef: 0.15 } },
      { name: '尚武传统', desc: '在奥斯特马克，战功胜过一切财富。', mods: { discipline: 0.04, cavPower: 0.06 } }
    ],
    solis: [
      { name: '金色麦田', desc: '西南海岸的麦浪一年两熟。', mods: { production: 0.10, tax: 0.05 } },
      { name: '日之骑士', desc: '骑士团在日冕旗下守护王国。', mods: { cavPower: 0.10, prestige: 0.3 } },
      { name: '海岬商埠', desc: '海岬上的商埠连接南北航线。', mods: { trade: 0.08 } },
      { name: '不落太阳', desc: '太阳王朝的统治如同正午般稳固。', mods: { legitimacy: 0.10, unrest: -0.05 } }
    ],
    kaldor: [
      { name: '珊瑚船坞', desc: '珊瑚港的船坞昼夜不停地建造快船。', mods: { trade: 0.12, production: 0.05 } },
      { name: '九人元老', desc: '元老院用契约维系共和国的团结。', mods: { legitimacy: 0.10, tax: 0.04 } },
      { name: '流亡者军团', desc: '来自大陆各地的流亡者在旗下服役。', mods: { armyCost: -0.10, discipline: 0.03 } },
      { name: '自由港', desc: '所有船只都可以在珊瑚港补给。', mods: { trade: 0.08, tolerance: 1 } }
    ],
    myrra: [
      { name: '赤陶集市', desc: '赤陶城的集市连接河谷与沙海。', mods: { trade: 0.15 } },
      { name: '绿洲水源', desc: '谁能分配泉水，谁就能统治商队。', mods: { production: 0.12, attrition: -0.10 } },
      { name: '佣兵契约', desc: '米拉的佣兵合同在南方广为流传。', mods: { armyCost: -0.10, discipline: 0.04 } },
      { name: '契约议会', desc: '富商与部族代表在议事厅中讨价还价。', mods: { tolerance: 1, prestige: 0.3 } }
    ],
    ephira: [
      { name: '紫藤修道院', desc: '修士在紫藤花下抄写经典。', mods: { religiousUnity: 5, production: 0.06 } },
      { name: '白塔学者', desc: '埃菲拉与卢门的学者往来密切。', mods: { techCost: -0.08 } },
      { name: '虔诚公爵', desc: '公爵的信仰令教廷也为之侧目。', mods: { legitimacy: 0.12, tolerance: 1 } },
      { name: '边境缓冲', desc: '在强邻之间保持平衡，是埃菲拉的生存之道。', mods: { ae: -0.10, fortDef: 0.08 } }
    ],
    varkhan: [
      { name: '草原铁骑', desc: '汗国的骑手在马背上长大。', mods: { cavPower: 0.16 } },
      { name: '金帐号令', desc: '可汗的号令通过金帐传遍草原。', mods: { manpower: 0.12, discipline: 0.03 } },
      { name: '逐水而居', desc: '汗国熟悉每一条商道与水井。', mods: { attrition: -0.15, roughTerrain: 0.08 } },
      { name: '商路保护', desc: '向汗国纳税的商队可以安全通过草原。', mods: { trade: 0.10, tax: 0.04 } }
    ],
    kharzun: [
      { name: '诸部会盟', desc: '每年的会盟决定战争与和平。', mods: { manpower: 0.12, legitimacy: 0.08 } },
      { name: '灰岩猎手', desc: '荒原与群山锻炼出最顽强的猎手。', mods: { roughTerrain: 0.15 } },
      { name: '荒原掠夺', desc: '劫掠是部落联盟的第二种经济。', mods: { armyCost: -0.10, discipline: 0.03 } },
      { name: '春天共主', desc: '共主只在战时拥有至高权威。', mods: { unrest: -0.05, prestige: 0.4 } }
    ],
    sarepta: [
      { name: '熏香贸易', desc: '南海城的香炉与象牙销往大陆各地。', mods: { trade: 0.15 } },
      { name: '南海船队', desc: '季风带来商船，也带来财富。', mods: { production: 0.08, trade: 0.06 } },
      { name: '沙漠驼队', desc: '驼队熟悉每一处隐蔽的水井。', mods: { attrition: -0.15 } },
      { name: '埃米尔法统', desc: '萨雷普塔王朝的血脉可追溯至沙海古国。', mods: { legitimacy: 0.10, tolerance: 1 } }
    ]
  };

  const MISSIONS = [
    { id: 'throne', title: '稳固王座', desc: '稳定度至少 +2，合法性至少 80。', reward: '+25 威望、+10 合法性', icon: '♛' },
    { id: 'treasury', title: '充盈国库', desc: '国库达到 1800 金币，月收入达到 130。', reward: '+560 金币、-1 通胀', icon: '◈' },
    { id: 'army', title: '锻造利剑', desc: '拥有至少 80% 部队上限，军事科技达到 4 级。', reward: '+5,000 人力、全军士气 +10', icon: '⚔' },
    { id: 'expand', title: '边界之外', desc: '领土比开局增加 1 个省份。', reward: '获得一个邻国省份的宣称', icon: '⛳' },
    { id: 'diplomacy', title: '合纵连横', desc: '与至少两个国家结盟，或与两个国家关系达到 100。', reward: '+50 威望、+1 稳定度', icon: '✉' },
    { id: 'hegemony', title: '大陆霸权', desc: '国力排名进入前三。', reward: '+480 金币、+10 合法性', icon: '♜' },
    { id: 'trade_empire', title: '贸易帝国', desc: '在至少两个贸易节点拥有 25% 份额。', reward: '+720 金币、+5 威望', icon: '⚖' },
    { id: 'institution', title: '时代的先声', desc: '接纳至少两个时代思潮。', reward: '+200 科技点（当前焦点）', icon: '▤' },
    { id: 'order', title: '铁腕秩序', desc: '稳定度至少 +2，且境内没有叛军。', reward: '+8,000 人力、+10 威望', icon: '⚑' },
    // 国家独特使命：每个国家一条长期目标，条件与奖励由 goal / rewardObj 驱动
    { id: 'nat_aldoria', nation: 'aldoria', title: '帝国之冠', desc: '将阿尔多利亚的疆域扩张到 315 个省份。', reward: '+1,200 金币、+20 威望', icon: '♛', goal: { type: 'prov', n: 440 }, rewardObj: { gold: 1200, prestige: 20 } },
    { id: 'nat_vastermark', nation: 'vastermark', title: '北海的霸主', desc: '将瓦斯特马克的疆域扩张到 295 个省份。', reward: '+1,080 金币、+15 威望', icon: '⚓', goal: { type: 'prov', n: 295 }, rewardObj: { gold: 1080, prestige: 15 } },
    { id: 'nat_marenza', nation: 'marenza', title: '金色商路', desc: '在三个贸易节点拥有至少 25% 的份额。', reward: '+1,440 金币、商人名额 +1', icon: '⚖', goal: { type: 'trade', n: 3, share: 0.25 }, rewardObj: { gold: 1440, merchant: 1 } },
    { id: 'nat_zahrim', nation: 'zahrim', title: '新月之旗', desc: '将扎赫里姆的疆域扩张到 310 个省份。', reward: '+1,080 金币、+15 威望', icon: '☾', goal: { type: 'prov', n: 350 }, rewardObj: { gold: 1080, prestige: 15 } },
    { id: 'nat_korvath', nation: 'korvath', title: '铁王座', desc: '将科尔瓦特的疆域扩张到 220 个省份。', reward: '+900 金币、+12,000 人力', icon: '♜', goal: { type: 'prov', n: 375 }, rewardObj: { gold: 900, manpower: 12000 } },
    { id: 'nat_lumen', nation: 'lumen', title: '圣光的长夜', desc: '将卢门的疆域扩张到 170 个省份。', reward: '+900 金币、+15 威望', icon: '✦', goal: { type: 'prov', n: 290 }, rewardObj: { gold: 900, prestige: 15 } },
    { id: 'nat_tarsis', nation: 'tarsis', title: '紫色帝国', desc: '将全国发展度提升到 880。', reward: '+1,080 金币、+200 科技点', icon: '♜', goal: { type: 'dev', n: 880 }, rewardObj: { gold: 1080, points: 200 } },
    { id: 'nat_highreach', nation: 'highreach', title: '山岭的统一', desc: '将高脊的疆域扩张到 230 个省份。', reward: '+900 金币、+9,000 人力', icon: '⛰', goal: { type: 'prov', n: 150 }, rewardObj: { gold: 900, manpower: 9000 } },
    { id: 'nat_vela', nation: 'vela', title: '商船与王冠', desc: '将月净收入提升到 190 金币。', reward: '+1,080 金币、+10 威望', icon: '⛵', goal: { type: 'income', n: 165 }, rewardObj: { gold: 1080, prestige: 10 } },
    { id: 'nat_drakenwald', nation: 'drakenwald', title: '旧神的复苏', desc: '将德拉肯瓦尔德的疆域扩张到 230 个省份。', reward: '+1,080 金币、+15 威望', icon: 'ᚱ', goal: { type: 'prov', n: 250 }, rewardObj: { gold: 1080, prestige: 15 } },
    { id: 'nat_sahim', nation: 'sahim', title: '沙海帝国', desc: '将萨希姆的疆域扩张到 245 个省份。', reward: '+1,200 金币、+20 威望', icon: '☀', goal: { type: 'prov', n: 225 }, rewardObj: { gold: 1200, prestige: 20 } },
    { id: 'nat_holysee', nation: 'holysee', title: '圣座之光', desc: '让圣光教在至少 120 个省份成为主流信仰。', reward: '+1,080 金币、+20 威望', icon: '✝', goal: { type: 'religion', n: 145 }, rewardObj: { gold: 1080, prestige: 20 } },
    { id: 'nat_norvald', nation: 'norvald', title: '北境伯爵', desc: '将诺瓦尔德的疆域扩张到 130 个省份。', reward: '+900 金币、+10 威望', icon: '❄', goal: { type: 'prov', n: 195 }, rewardObj: { gold: 900, prestige: 10 } },
    { id: 'nat_caldwyn', nation: 'caldwyn', title: '铁桦王冠', desc: '将卡尔德温的疆域扩张到 230 个省份。', reward: '+1,080 金币、+15 威望', icon: '♞', goal: { type: 'prov', n: 230 }, rewardObj: { gold: 1080, prestige: 15 } },
    { id: 'nat_thalen', nation: 'thalen', title: '银港商约', desc: '在三个贸易节点拥有至少 25% 的份额。', reward: '+1,440 金币、商人名额 +1', icon: '⚓', goal: { type: 'trade', n: 3, share: 0.25 }, rewardObj: { gold: 1440, merchant: 1 } },
    { id: 'nat_veronne', nation: 'veronne', title: '钟楼小帝国', desc: '将全国发展度提升到 620。', reward: '+1,080 金币、+200 科技点', icon: '⚙', goal: { type: 'dev', n: 760 }, rewardObj: { gold: 1080, points: 200 } },
    { id: 'nat_ostmark', nation: 'ostmark', title: '苍鹰之翼', desc: '将奥斯特马克的疆域扩张到 135 个省份。', reward: '+900 金币、+9,000 人力', icon: '⚔', goal: { type: 'prov', n: 165 }, rewardObj: { gold: 900, manpower: 9000 } },
    { id: 'nat_solis', nation: 'solis', title: '日不落', desc: '将月净收入提升到 175 金币。', reward: '+1,080 金币、+10 威望', icon: '◉', goal: { type: 'income', n: 160 }, rewardObj: { gold: 1080, prestige: 10 } },
    { id: 'nat_kaldor', nation: 'kaldor', title: '珊瑚航线', desc: '在三个贸易节点拥有至少 20% 的份额。', reward: '+1,440 金币、商人名额 +1', icon: '⚓', goal: { type: 'trade', n: 3, share: 0.20 }, rewardObj: { gold: 1440, merchant: 1 } },
    { id: 'nat_myrra', nation: 'myrra', title: '赤陶商会', desc: '在三个贸易节点拥有至少 20% 的份额。', reward: '+1,440 金币、商人名额 +1', icon: '⚖', goal: { type: 'trade', n: 3, share: 0.20 }, rewardObj: { gold: 1440, merchant: 1 } },
    { id: 'nat_ephira', nation: 'ephira', title: '紫藤圣座', desc: '让圣光教在至少 125 个省份成为主流信仰。', reward: '+960 金币、+15 威望', icon: '✝', goal: { type: 'religion', n: 160 }, rewardObj: { gold: 960, prestige: 15 } },
    { id: 'nat_varkhan', nation: 'varkhan', title: '金帐西征', desc: '将瓦尔汗的疆域扩张到 225 个省份。', reward: '+1,080 金币、+15 威望', icon: '♞', goal: { type: 'prov', n: 240 }, rewardObj: { gold: 1080, prestige: 15 } },
    { id: 'nat_kharzun', nation: 'kharzun', title: '荒原共主', desc: '将哈祖恩的疆域扩张到 235 个省份。', reward: '+900 金币、+9,000 人力', icon: '▲', goal: { type: 'prov', n: 125 }, rewardObj: { gold: 900, manpower: 9000 } },
    { id: 'nat_sarepta', nation: 'sarepta', title: '南海香料', desc: '在三个贸易节点拥有至少 20% 的份额。', reward: '+1,440 金币、商人名额 +1', icon: '❖', goal: { type: 'trade', n: 3, share: 0.20 }, rewardObj: { gold: 1440, merchant: 1 } }
  ];

  const TUTORIAL = [
    { id: 'select', title: '检视领地', desc: '点击地图上的首都省份，查看它的发展、宗教与贸易品。' },
    { id: 'recruit', title: '征募军队', desc: '在省份面板中征募 1 团步兵。' },
    { id: 'build', title: '建设国家', desc: '在省份中建造 1 座建筑，或投资 1 次发展。' },
    { id: 'diplomacy', title: '走出宫廷', desc: '在外交页改善与一个国家的关系。' },
    { id: 'claim', title: '制造宣称', desc: '在敌国省份上制造一个宣称，为战争寻找理由。' },
    { id: 'war', title: '王冠的锋芒', desc: '向一个接壤国家宣战。' },
    { id: 'siege', title: '围城', desc: '占领一个敌国省份。' },
    { id: 'peace', title: '缔结和约', desc: '通过和谈结束一场战争。' }
  ];

  const RULER_NAMES = {
    ald: ['康拉德', '弗里德里希', '奥托', '海因里希', '路德维希', '腓特烈', '威廉', '阿尔布雷希特'],
    vas: ['比约恩', '哈拉尔', '西格德', '斯诺里', '埃里克', '奥拉夫', '克努特', '英瓦尔'],
    mar: ['洛伦佐', '马可', '安德烈亚', '尼科洛', '弗朗切斯科', '维托里奥', '卢卡', '巴尔托洛'],
    zah: ['哈桑', '瓦利德', '拉希德', '萨利姆', '塔里克', '贾法尔', '卡西姆', '优素福'],
    kor: ['伊戈尔', '德米特里', '弗拉基米尔', '鲍里斯', '米哈伊尔', '雅罗斯拉夫', '斯维亚托', '安德烈'],
    lum: ['卢西恩', '奥古斯丁', '瓦莱里乌斯', '塞维鲁', '提图斯', '费利克斯', '科尔武斯', '普里穆斯'],
    tar: ['罗德里戈', '迭戈', '阿隆索', '费尔南多', '哈维尔', '桑乔', '佩德罗', '努尼奥'],
    hig: ['阿尔布雷希特', '格哈德', '鲁道夫', '马蒂亚斯', '塞巴斯蒂安', '乌尔里希', '卡斯帕', '延斯'],
    vel: ['奥拉夫', '马格努斯', '斯文', '哈康', '西格蒙德', '托基尔', '尼尔斯', '英瓦尔'],
    drak: ['戈特弗里德', '海因里希', '埃克哈特', '瓦尔泽', '迪特里希', '阿尔诺', '胡贝特', '洛塔尔'],
    sah: ['法里斯', '穆萨', '阿米尔', '纳迪尔', '萨迪', '哈米德', '伊萨', '优素福'],
    holy: ['贝内迪克特', '格里高利', '西尔维斯特', '乌尔班', '克莱门特', '英诺森', '庇护', '利奥'],
    kaz: ['巴赫拉姆', '库尔班', '铁木尔', '也速该', '赛义德', '博尔术', '鄂尔浑', '图鲁斯'],
    thal: ['澜汐女王', '潮宁王', '海昭', '听潮', '望溟', '潮桓', '澜安', '汐宁'],
    mist: ['雾樵', '灯隐', '礁明', '寒屿', '雾衡', '青岬', '北灯', '海迟']
  };

  /* ============================================================
     V18：百国时代 —— 十二文化圈各添八国，大陆政权由二十四增至一百二十
     ============================================================ */
  const V18_IDEA_POOLS = {
    feudal: [
      { name: '王道法统', desc: '王冠的血脉与法统被诸侯共同承认。', mods: { legitimacy: 0.12 } },
      { name: '封臣骑士', desc: '受封骑士带着扈从与战马应召而来。', mods: { cavPower: 0.12 } },
      { name: '城堡体系', desc: '石堡与箭塔让每一寸边境都难以轻取。', mods: { fortDef: 0.12 } },
      { name: '庄园经济', desc: '领主庄园与村社共同供养着王国。', mods: { production: 0.08 } },
      { name: '征召传统', desc: '自由民在号角响起时拿起长矛。', mods: { manpower: 0.10 } },
      { name: '联姻外交', desc: '婚约与教亲让邻邦更难撕破脸。', mods: { ae: -0.10 } },
      { name: '地方贵族', desc: '让贵族分享治理之权，乡村更加安宁。', mods: { unrest: -0.05 } },
      { name: '采邑税制', desc: '封地继承税与市场税充实了王库。', mods: { tax: 0.06 } }
    ],
    merchant: [
      { name: '商会自治', desc: '商会执掌码头、关税与城防。', mods: { trade: 0.14 } },
      { name: '银行信用', desc: '汇票与存款让借款利息更低。', mods: { interest: -0.18 } },
      { name: '雇佣兵合同', desc: '金币可以在战时买到最专业的刀剑。', mods: { armyCost: -0.08, discipline: 0.03 } },
      { name: '港口网络', desc: '仓库、船坞与灯塔带来滚滚财源。', mods: { production: 0.08, trade: 0.06 } },
      { name: '市议会', desc: '市民代表在议事厅中维持着秩序。', mods: { tax: 0.06, unrest: -0.05 } },
      { name: '航海学院', desc: '海图、星盘与算术被列入学徒课程。', mods: { techCost: -0.06 } },
      { name: '商品集散', desc: '南来北往的货物在此换手。', mods: { trade: 0.08 } },
      { name: '城防金库', desc: '公共金库专款修筑城墙与粮仓。', mods: { buildCost: -0.08 } },
      { name: '商船护航', desc: '武装商船为船队护航，也震慑海上的私掠者。', mods: { navyPower: 0.12, navyCost: -0.06, trade: 0.04 } },
      { name: '造船工坊', desc: '海岸的船坞昼夜不停，龙骨与船帆堆满码头。', mods: { navyCost: -0.12, production: 0.05 } },
      { name: '海图测绘', desc: '新的海图让舰队在雾中也不会迷航。', mods: { navyPower: 0.10, techCost: -0.04 } }
    ],
    theocracy: [
      { name: '国教法统', desc: '教冠与王冠合一，信徒视其统治为天意。', mods: { legitimacy: 0.12, tolerance: 1 } },
      { name: '什一税', desc: '教区向每一户人家征收收成的十分之一。', mods: { tax: 0.08 } },
      { name: '修道院网络', desc: '修士照料孤寡、赈济饥荒，安抚乡野。', mods: { unrest: -0.06 } },
      { name: '圣典教育', desc: '抄经院与神学院保存着古老的学问。', mods: { techCost: -0.08 } },
      { name: '朝圣之路', desc: '朝圣者带来香火钱与远方的消息。', mods: { prestige: 0.4, trade: 0.05 } },
      { name: '宗教裁判', desc: '异端裁判所让国教更加纯粹。', mods: { missionary: 0.25, religiousUnity: 4 } },
      { name: '教产联合', desc: '修道院的田庄与工坊得到妥善经营。', mods: { production: 0.06 } },
      { name: '神权外交', desc: '各国主教愿为教廷的使者说几句好话。', mods: { ae: -0.12 } }
    ],
    tribal: [
      { name: '部落会盟', desc: '每年春天的会盟决定战争与和平。', mods: { manpower: 0.12, legitimacy: 0.06 } },
      { name: '猎手传统', desc: '山林与荒原上的猎手是最好的斥候。', mods: { roughTerrain: 0.12 } },
      { name: '战鼓征召', desc: '战鼓一响，各氏族的战士便聚拢而来。', mods: { discipline: 0.03, armyCost: -0.06 } },
      { name: '掠夺经济', desc: '战利品与贡赋是部落收入的另一来源。', mods: { armyCost: -0.08 } },
      { name: '萨满信仰', desc: '萨满沟通祖灵，也调解部众间的纠纷。', mods: { tolerance: 1, religiousUnity: 3 } },
      { name: '草原骑手', desc: '从马背上射出的箭比任何城墙都更远。', mods: { cavPower: 0.14 } },
      { name: '荒原韧性', desc: '严寒、沼泽与长途行军都磨不垮他们。', mods: { attrition: -0.14 } },
      { name: '共主权威', desc: '推举出的共主在战时拥有至高的号令。', mods: { prestige: 0.35, unrest: -0.04 } }
    ],
    autocracy: [
      { name: '君主专制', desc: '君主的意志越过贵族，直达每一座村庄。', mods: { discipline: 0.05, manpower: 0.06 } },
      { name: '中央衙门', desc: '书记官与税吏把地方财赋登记成册。', mods: { tax: 0.08, corruption: 0.04 } },
      { name: '边境军屯', desc: '屯垦的士兵平时种地，战时守边。', mods: { manpower: 0.10, attrition: -0.08 } },
      { name: '铁腕秩序', desc: '鞭笞与绞架让道路上不再有盗匪。', mods: { unrest: -0.06 } },
      { name: '轻骑兵团', desc: '边境的骑兵来去如风，令敌人疲于奔命。', mods: { cavPower: 0.12 } },
      { name: '国家工坊', desc: '工坊按宫廷订单生产军械与织物。', mods: { production: 0.07, buildCost: -0.06 } },
      { name: '帝国法统', desc: '古老的皇冠让统治者自视为正统继承者。', mods: { legitimacy: 0.10, prestige: 0.3 } },
      { name: '征兵制', desc: '每若干户出一名壮丁，军费因此大减。', mods: { armyCost: -0.06, manpower: 0.06 } }
    ]
  };

  // 每个文化圈八个国家：简称 / 首都 / 王朝名 / 政体名 / 政府类型 / 国家理念（其一）
  const V18_CULTURE_DEFS = {
    ald: {
      zone: [0.46, 0.44, 0.30, 0.28], culture: 'ald', group: 'west', religion: 'light',
      flavor: '坐落于中央平原的沃野与林缘之间，骑士、教士与市民在这里共同决定着王冠的重量。',
      special: { name: '旧帝国遗脉', desc: '古老的帝国道路与法统仍在这片土地上回响。', mods: { legitimacy: 0.08, tax: 0.04 } },
      states: [
        ['brenheim', '布伦海姆', '布伦渡', '冯·布伦家族', '公国', 'feudal', 'feudal'],
        ['essengard', '埃森加德', '铁泉城', '冯·埃森家族', '伯爵领', 'feudal', 'feudal'],
        ['rotenburg', '罗滕堡', '红堡', '罗滕家族', '王国', 'feudal', 'theocracy'],
        ['westfalen', '韦斯特法伦', '白鹿城', '冯·韦斯特家族', '选侯国', 'feudal', 'merchant'],
        ['rheinstein', '莱茵施泰因', '金穗城', '莱茵商会', '自由市', 'merchant', 'merchant'],
        ['hohenlohe', '霍恩洛厄', '石桥镇', '霍恩修会', '骑士团领', 'feudal', 'theocracy'],
        ['altmark', '阿尔特马克', '鹰旗城', '冯·阿尔特家族', '边区', 'feudal', 'feudal'],
        ['swabia', '施瓦本', '双塔城', '施瓦本家族', '大公国', 'feudal', 'autocracy']
      ]
    },
    vas: {
      zone: [0.33, 0.18, 0.28, 0.18], culture: 'vas', group: 'north', religion: 'oldgods',
      flavor: '峡湾、浮冰与松林环抱着这片刻着长船图腾的海岸，自由民在部族大会上决定谁配得上佩剑。',
      special: { name: '长船遗产', desc: '沿海市镇与远方商路仍有旧日的联系。', mods: { trade: 0.08, attrition: -0.08 } },
      states: [
        ['hafdan', '哈夫丹', '鲸骨港', '哈夫丹家族', '伯爵领', 'feudal', 'feudal'],
        ['skane', '斯凯恩', '雪松堡', '斯凯恩家族', '公国', 'feudal', 'feudal'],
        ['jotaland', '约特兰', '矛脊城', '约特兰家族', '王国', 'feudal', 'feudal'],
        ['nordanvik', '诺尔丹维克', '霜狼寨', '霜狼氏族', '部落盟', 'feudal', 'tribal'],
        ['ismark', '伊斯马克', '白帆港', '伊斯马克家族', '边区', 'feudal', 'merchant'],
        ['sogn', '索格恩', '鹿角湾', '索格恩家族', '伯爵领', 'feudal', 'feudal'],
        ['finmark', '芬马克', '深水堡', '芬马克家族', '大公国', 'feudal', 'feudal'],
        ['helgoland', '赫尔戈兰', '风暴岬', '赫尔戈兰家族', '自由港', 'feudal', 'merchant']
      ]
    },
    mar: {
      zone: [0.20, 0.50, 0.18, 0.24], culture: 'mar', group: 'west', religion: 'light',
      flavor: '海风带着盐与香料的气味穿过拱廊，船主、银行家与行会师傅在码头的钟声里清点今日的账目。',
      special: { name: '十二行会', desc: '行会共同执政，账本从不说谎。', mods: { trade: 0.12 } },
      states: [
        ['piacenza', '皮亚琴察', '金帆城', '金帆商会', '共和国', 'merchant', 'merchant'],
        ['amalfi', '阿马尔菲', '盐仓港', '盐仓议会', '商业同盟', 'merchant', 'merchant'],
        ['genova', '热那亚', '石桥港', '石桥商会', '共和国', 'merchant', 'merchant'],
        ['pisa', '比萨', '灯火城', '灯火行会', '自由港', 'merchant', 'merchant'],
        ['siena', '锡耶纳', '银币湾', '银币议会', '城邦', 'merchant', 'merchant'],
        ['luca', '卢卡', '红帆港', '红帆商会', '商业同盟', 'merchant', 'merchant'],
        ['ravenna', '拉文纳', '双桅城', '双桅议会', '共和国', 'merchant', 'merchant'],
        ['ancona', '安科纳', '潮汐港', '潮汐商会', '自由港', 'merchant', 'merchant']
      ]
    },
    zah: {
      zone: [0.58, 0.80, 0.24, 0.20], culture: 'zah', group: 'south', religion: 'newmoon',
      flavor: '沙海、绿洲与驼铃构成了它的全部疆界，商队带来香料与金币，也带来对北方水草的渴望。',
      special: { name: '绿洲商队', desc: '驼铃连接着绿洲与远方的市场。', mods: { trade: 0.12, attrition: -0.10 } },
      states: [
        ['azhar', '阿兹哈尔', '棕榈城', '阿兹哈尔王朝', '埃米尔国', 'feudal', 'feudal'],
        ['karaman', '卡拉曼', '沙漏城', '卡拉曼王朝', '苏丹国', 'feudal', 'feudal'],
        ['najd', '纳季德', '星泉城', '纳季德家族', '酋长国', 'feudal', 'tribal'],
        ['hail', '哈伊勒', '金椰城', '哈伊勒王朝', '埃米尔国', 'feudal', 'feudal'],
        ['tabuk', '塔布克', '驼铃镇', '塔布克家族', '绿洲领', 'feudal', 'merchant'],
        ['jazira', '杰济拉', '绿洲城', '杰济拉部', '部落盟', 'feudal', 'tribal'],
        ['tarut', '塔鲁特', '明月城', '塔鲁特王朝', '埃米尔国', 'feudal', 'feudal'],
        ['suhar', '苏哈尔', '沙蔷薇城', '苏哈尔家族', '苏丹国', 'feudal', 'merchant']
      ]
    },
    kor: {
      zone: [0.80, 0.44, 0.20, 0.26], culture: 'kor', group: 'east', religion: 'oldgods',
      flavor: '辽阔的草原与黑土森林之间，沙皇的诏令、贵族会议与哥萨克的长矛彼此角力。',
      special: { name: '第三罗马', desc: '新的信仰中心在东方的穹顶下升起。', mods: { legitimacy: 0.08, prestige: 0.35 } },
      states: [
        ['ryazan', '梁赞', '白桦城', '梁赞大公家族', '大公国', 'autocracy', 'autocracy'],
        ['tver', '特维尔', '黑河堡', '特维尔家族', '公国', 'autocracy', 'feudal'],
        ['yaroslavl', '雅罗斯拉夫尔', '铁砧城', '雅罗斯拉夫家族', '沙皇属国', 'autocracy', 'feudal'],
        ['smolensk', '斯摩棱斯克', '蜜酒城', '斯摩棱斯克家族', '督军国', 'autocracy', 'autocracy'],
        ['novgorod', '诺夫哥罗德', '白墙城', '白墙议事会', '自由城', 'autocracy', 'merchant'],
        ['chernigov', '切尔尼戈夫', '狼牙堡', '切尔尼戈夫家族', '公国', 'autocracy', 'feudal'],
        ['pereyaslav', '佩列亚斯拉夫', '石帐城', '佩列亚斯拉夫家族', '边区', 'autocracy', 'feudal'],
        ['polotsk', '波洛茨克', '风雪城', '波洛茨克家族', '亲王国', 'autocracy', 'feudal']
      ]
    },
    lum: {
      zone: [0.60, 0.36, 0.18, 0.22], culture: 'lum', group: 'west', religion: 'light',
      flavor: '白塔、钟楼与修道院的尖顶刺破晨雾，抄经院的灯火下，学者与主教们讨论着信仰与权谋。',
      special: { name: '白塔学者', desc: '学者与工匠受到宫廷的庇护。', mods: { techCost: -0.10 } },
      states: [
        ['stauban', '圣奥班', '白鸽城', '圣奥班家族', '公国', 'feudal', 'feudal'],
        ['montfort', '蒙福尔', '金书城', '蒙福尔家族', '伯国', 'feudal', 'feudal'],
        ['villeroy', '维勒鲁瓦', '烛台城', '烛台修会', '修道院领', 'feudal', 'theocracy'],
        ['beauvais', '博韦', '紫杉堡', '博韦家族', '选帝侯国', 'feudal', 'feudal'],
        ['chartres', '沙特尔', '钟楼镇', '沙特尔家族', '亲王国', 'feudal', 'feudal'],
        ['tournai', '图尔内', '圣杯城', '圣杯教区', '主教国', 'feudal', 'theocracy'],
        ['crani', '克拉尼', '抄经院', '抄经骑士团', '骑士团领', 'feudal', 'theocracy'],
        ['avignon', '阿维尼翁', '黎明城', '黎明教廷', '侯国', 'feudal', 'feudal']
      ]
    },
    tar: {
      zone: [0.23, 0.72, 0.20, 0.20], culture: 'tar', group: 'west', religion: 'light',
      flavor: '金黄的麦田、葡萄园梯田与山谷石堡相间，骑士的荣誉与农户的税粮一同支撑起这片土地。',
      special: { name: '骑士荣誉', desc: '荣誉、誓言与冲锋是贵族的必修课。', mods: { cavPower: 0.10, discipline: 0.03 } },
      states: [
        ['alcala', '阿尔卡拉', '橙花城', '阿尔卡拉家族', '王国', 'feudal', 'feudal'],
        ['toledo', '托莱多', '麦浪城', '托莱多家族', '公国', 'feudal', 'feudal'],
        ['sevilla', '塞维利亚', '银月港', '银月商会', '自由市', 'feudal', 'merchant'],
        ['cordoba', '科尔多瓦', '石渠城', '科尔多瓦家族', '侯国', 'feudal', 'feudal'],
        ['valencia', '瓦伦西亚', '葡萄堡', '瓦伦西亚家族', '伯国', 'feudal', 'feudal'],
        ['salamanca', '萨拉曼卡', '日晷城', '萨拉曼卡家族', '总督区', 'feudal', 'feudal'],
        ['navarra', '纳瓦拉', '红土城', '纳瓦拉家族', '王国', 'feudal', 'feudal'],
        ['granada', '格拉纳达', '海风城', '格拉纳达家族', '边区', 'feudal', 'feudal']
      ]
    },
    hig: {
      zone: [0.84, 0.25, 0.16, 0.20], culture: 'hig', group: 'north', religion: 'oldgods',
      flavor: '群山的阴影下，石堡与山寨扼守着每一条山口；严寒与狼群让这里的人更相信手中的斧与誓言。',
      special: { name: '高山要塞', desc: '石堡与箭塔让每一处山口都难以轻取。', mods: { fortDef: 0.14 } },
      states: [
        ['anvil', '铁砧山', '铁砧堡', '铁砧家族', '侯国', 'feudal', 'feudal'],
        ['snowline', '雪线', '雪线城', '雪线家族', '山地伯国', 'feudal', 'feudal'],
        ['eaglepass', '鹰愁涧', '鹰愁堡', '鹰愁家族', '要塞领', 'feudal', 'feudal'],
        ['ibex', '岩羊岭', '岩羊关', '岩羊氏族', '部落盟', 'feudal', 'tribal'],
        ['blackpine', '黑松岭', '黑松寨', '黑松家族', '守备领', 'feudal', 'feudal'],
        ['cliff', '断崖', '断崖城', '断崖家族', '公国', 'feudal', 'feudal'],
        ['mistpeak', '雾峰', '雾峰堡', '雾峰家族', '亲王国', 'feudal', 'feudal'],
        ['stonecrown', '石冠', '石冠城', '石冠家族', '大公国', 'feudal', 'feudal']
      ]
    },
    vel: {
      zone: [0.55, 0.18, 0.22, 0.14], culture: 'vel', group: 'west', religion: 'light',
      flavor: '北海的潮汐拍打着石砌码头，议会、行会与永不停歇的船坞是这座城市真正的王冠。',
      special: { name: '七行会议', desc: '七行会各推代表，共议港口与战和。', mods: { trade: 0.10, buildCost: -0.05 } },
      states: [
        ['sound', '松德', '松德港', '松德行会', '自由市', 'merchant', 'merchant'],
        ['holm', '霍尔姆', '白帆城', '白帆商会', '商港', 'merchant', 'merchant'],
        ['bergen', '卑尔根', '鱼市港', '鱼市行会', '共和国', 'merchant', 'merchant'],
        ['trond', '特隆', '峡湾镇', '峡湾议会', '伯国', 'merchant', 'merchant'],
        ['stavang', '斯塔万', '钟塔港', '钟塔商会', '海上同盟', 'merchant', 'merchant'],
        ['ore', '厄勒', '盐风城', '盐风行会', '渔港领', 'merchant', 'feudal'],
        ['goth', '哥特', '商约港', '商约议会', '联邦', 'merchant', 'merchant'],
        ['lubeck', '吕贝克', '灯塔港', '灯塔商会', '自治港', 'merchant', 'merchant']
      ]
    },
    drak: {
      zone: [0.70, 0.28, 0.15, 0.16], culture: 'drak', group: 'north', religion: 'oldgods',
      flavor: '黑森林的边缘遮天蔽日，猎户、伐木人与氏族战士世代与野兽和来自草原的骑手周旋。',
      special: { name: '黑森林猎手', desc: '林中猎手是最好的斥候与弓手。', mods: { roughTerrain: 0.12, attrition: -0.06 } },
      states: [
        ['wolfswood', '狼林', '狼嚎堡', '狼林氏族', '部落盟', 'tribal', 'tribal'],
        ['blackoak', '黑橡', '黑橡城', '黑橡氏族', '林间侯国', 'tribal', 'feudal'],
        ['boarwood', '野猪林', '野猪林寨', '野猪林氏族', '猎户领', 'tribal', 'tribal'],
        ['greyowl', '灰枭', '灰枭堡', '灰枭家族', '边区', 'tribal', 'feudal'],
        ['antler', '鹿角', '鹿角城', '鹿角氏族', '大公国', 'tribal', 'tribal'],
        ['nightshade', '毒藤', '毒藤寨', '毒藤氏族', '氏族领', 'tribal', 'tribal'],
        ['tundra', '苔原', '苔原城', '苔原氏族', '守林国', 'tribal', 'tribal'],
        ['elderwood', '古树', '古树堡', '古树家族', '蛮王领', 'tribal', 'feudal']
      ]
    },
    sah: {
      zone: [0.78, 0.72, 0.18, 0.18], culture: 'sah', group: 'south', religion: 'newmoon',
      flavor: '东南海岸的季风带来商船与朝圣者，香料、椰枣与珍珠让沙丘间的城邦保持着体面与富庶。',
      special: { name: '季风船队', desc: '季风带来商船，也带来财富。', mods: { trade: 0.12, production: 0.05 } },
      states: [
        ['azman', '阿兹曼', '乳香城', '阿兹曼王朝', '埃米尔国', 'feudal', 'feudal'],
        ['hadra', '哈德拉', '海枣港', '哈德拉家族', '苏丹国', 'feudal', 'feudal'],
        ['mahra', '迈赫拉', '沙丘城', '迈赫拉部', '部落盟', 'feudal', 'tribal'],
        ['dufar', '杜法尔', '白塔绿洲', '杜法尔家族', '酋长国', 'feudal', 'feudal'],
        ['zofar', '佐法尔', '珊瑚城', '佐法尔商会', '商邦', 'feudal', 'merchant'],
        ['bahra', '巴哈拉', '驼峰镇', '巴哈拉部', '绿洲领', 'feudal', 'tribal'],
        ['qatar', '卡塔尔', '星月港', '星月教团', '教长国', 'feudal', 'theocracy'],
        ['sharjah', '沙尔迦', '琥珀城', '沙尔迦家族', '公国', 'feudal', 'feudal']
      ]
    },
    kaz: {
      zone: [0.83, 0.55, 0.17, 0.18], culture: 'kaz', group: 'east', religion: 'oldgods',
      flavor: '东部草原与荒原之间，金帐随水草迁徙，各氏族在春会上推举共主，商议牧场与劫掠的方向。',
      special: { name: '金帐铁骑', desc: '从马背上射出的箭比任何城墙都更远。', mods: { cavPower: 0.14 } },
      states: [
        ['kerait', '克烈', '白帐城', '克烈部', '汗国', 'tribal', 'tribal'],
        ['naiman', '乃蛮', '黑马城', '乃蛮部', '部落盟', 'tribal', 'tribal'],
        ['merkit', '蔑儿乞', '金弓营', '蔑儿乞部', '部盟', 'tribal', 'tribal'],
        ['tartar', '塔塔儿', '苍狼城', '塔塔儿部', '帐汗国', 'tribal', 'tribal'],
        ['ongirat', '弘吉剌', '天鹅营', '弘吉剌部', '可汗属部', 'tribal', 'tribal'],
        ['ongut', '汪古', '金鹰城', '汪古部', '游牧盟', 'tribal', 'tribal'],
        ['jalair', '札剌亦儿', '铁蹄城', '札剌亦儿部', '部', 'tribal', 'tribal'],
        ['oirat', '斡亦剌', '赤岩营', '斡亦剌部', '营地', 'tribal', 'tribal']
      ]
    }
  };

  function v18Hsl(h, s, l) {
    s /= 100; l /= 100;
    const k = n => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    const t = x => Math.round(255 * x).toString(16).padStart(2, '0');
    return '#' + t(f(0)) + t(f(8)) + t(f(4));
  }

  function buildV18Nations() {
    const nations = [], extras = {}, ideas = {}, missions = [];
    const weights = [0.64, 0.42, 0.54, 0.38, 0.72, 0.48, 0.60, 0.44];
    // V20：四十四国时代 —— 十二文化圈精选 17 个大陆邦国（5 个极小城邦 + 12 个正常国家）
    const V20_V18 = {
      ald: [0], vas: [0, 5], mar: [0, 5], zah: [0, 3], kor: [0], lum: [0, 3],
      tar: [0], hig: [0], vel: [0], drak: [0], sah: [0, 3], kaz: [0]
    };
    const V19_ALLOWED = cid => V20_V18[cid] || [];
    const aggrBase = { feudal: 0.46, merchant: 0.25, theocracy: 0.22, tribal: 0.62, autocracy: 0.68 };
    const diploBase = { feudal: 0.56, merchant: 0.86, theocracy: 0.80, tribal: 0.42, autocracy: 0.36 };
    const missionTypes = ['prov', 'dev', 'income', 'trade', 'prov', 'religion', 'income', 'dev'];
    const missionIcons = { prov: '♛', dev: '⚒', income: '◈', trade: '⚖', religion: '✝' };
    const missionVerbs = { prov: '开疆拓土', dev: '百业兴旺', income: '府库充盈', trade: '商路通达', religion: '信仰一统' };
    let colorIdx = 0;
    const usedEmblems = new Set(NATIONS.map(n => n.emblem));
    const ALPH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (const cid in V18_CULTURE_DEFS) {
      const cd = V18_CULTURE_DEFS[cid];
      const allowedIdx = V19_ALLOWED(cid);
      const govPool = {
        feudal: V18_IDEA_POOLS.feudal, merchant: V18_IDEA_POOLS.merchant, theocracy: V18_IDEA_POOLS.theocracy,
        tribal: V18_IDEA_POOLS.tribal, autocracy: V18_IDEA_POOLS.autocracy
      };
      cd.states.forEach((row, i) => {
        if (!allowedIdx.includes(i)) return;
        const [id, short, capital, dynasty, polity, gov, _ignored] = row;
        const w = weights[i];
        const hue = (colorIdx * 137.508 + 23) % 360;
        colorIdx++;
        const color = v18Hsl(hue, 50 + (i % 3) * 5, 47 + (i % 2) * 4);
        const dark = v18Hsl(hue, 46, 27 + (i % 2) * 3);
        const aggr = Math.round((aggrBase[gov] + ((i % 3) - 1) * 0.06) * 100) / 100;
        const diplo = Math.round((diploBase[gov] + ((i % 2) ? 0.05 : -0.04)) * 100) / 100;
        const pool = govPool[gov];
        const ideaList = [
          { ...cd.special },
          { ...pool[(i * 2) % pool.length] },
          { ...pool[(i * 3 + 2) % pool.length] },
          { ...pool[(i * 5 + 4) % pool.length] }
        ];
        // 避免同一国家理念重复
        for (let k = 1; k < ideaList.length; k++) {
          let guard = 0;
          while (ideaList.slice(0, k).some(x => x.name === ideaList[k].name) && guard++ < 10) {
            const alt = pool[(i * 5 + 4 + k + guard) % pool.length];
            ideaList[k] = { ...alt };
          }
        }
        let emblem = id.slice(0, 2).toUpperCase();
        if (usedEmblems.has(emblem)) {
          outer: for (let ai = 0; ai < 26; ai++) for (let bi = 0; bi < 26; bi++) {
            const code = ALPH[ai] + ALPH[bi];
            if (!usedEmblems.has(code)) { emblem = code; break outer; }
          }
        }
        usedEmblems.add(emblem);
        const def = {
          id, name: short + polity, short, adj: short, color, dark,
          emblem, culture: cd.culture, capital, dynasty,
          seed: null, zone: cd.zone, weight: w,
          difficulty: w >= 0.6 ? 2 : 3, military: gov === 'tribal' || gov === 'autocracy' ? 5 : (gov === 'merchant' ? 3 : 4),
          desc: `${cd.flavor}作为${polity}，${short}在诸强夹缝中自称一方正统，它的宫廷正等待一位能改写命运的君主。`,
          persona: { aggr, diplo },
          bonus: `开局理念「${ideaList[0].name}」：${ideaList[0].desc}`,
          government: gov, religion: cd.religion, group: cd.group,
          prestige: 8 + (i % 4) * 2, legitimacy: 68 + (i % 5) * 3,
          corruption: 4 + (i % 3), inflation: (i % 3 === 0 ? 1 : 0),
          laws: gov === 'merchant' ? { central: 'local', army: 'standing', faith: 'tolerant' } :
            gov === 'theocracy' ? { central: 'crown', army: 'levy', faith: 'zeal' } :
            gov === 'tribal' ? { central: 'local', army: 'levy', faith: 'zeal' } :
            gov === 'autocracy' ? { central: 'crown', army: 'standing', faith: 'zeal' } :
            { central: aggr > 0.5 ? 'crown' : 'local', army: aggr > 0.55 ? 'standing' : 'levy', faith: diplo > 0.6 ? 'tolerant' : 'zeal' }
        };
        nations.push(def);
        extras[id] = { government: gov, religion: cd.religion, group: cd.group, prestige: def.prestige, legitimacy: def.legitimacy,
          corruption: def.corruption, inflation: def.inflation, laws: def.laws };
        ideas[id] = ideaList;
        // 国家使命：以开局体量为基准的成长目标，保证不会开局即完成
        const mtype = missionTypes[i];
        let goal, dtext, rewardObj;
        if (mtype === 'prov') {
          const add = Math.max(135, Math.round(w * 300 / 5) * 5);
          goal = { type: 'prov', n: add, rel: true }; dtext = `在现有疆域上再扩张 ${add} 个省份。`;
          rewardObj = i % 2 ? { gold: Math.round(w * 1800 / 10) * 10, manpower: Math.round(w * 16000 / 100) * 100 } : { gold: Math.round(w * 1800 / 10) * 10, prestige: 15 };
        } else if (mtype === 'dev') {
          const add = Math.max(540, Math.round(w * 1350 / 10) * 10);
          goal = { type: 'dev', n: add, rel: true }; dtext = `在开局发展度基础上再提升 ${add} 点发展度。`;
          rewardObj = { gold: Math.round(w * 1800 / 10) * 10, points: 200 };
        } else if (mtype === 'income') {
          const add = Math.max(90, Math.round(w * 210));
          goal = { type: 'income', n: add, rel: true }; dtext = `在开局月净收入基础上再提高 ${add} 金币。`;
          rewardObj = { gold: Math.round(w * 1800 / 10) * 10, prestige: 10 };
        } else if (mtype === 'religion') {
          const add = Math.max(120, Math.round(w * 300 / 5) * 5);
          goal = { type: 'religion', n: add, rel: true }; dtext = `在开局基础上再让 ${add} 个省份皈依国教。`;
          rewardObj = { gold: Math.round(w * 1600 / 10) * 10, prestige: 15 };
        } else {
          const nodes = 2;
          goal = { type: 'trade', n: nodes, share: 0.25 }; dtext = `在${nodes}个贸易节点拥有至少 25% 的份额。`;
          rewardObj = { gold: Math.round(w * 2400 / 10) * 10, merchant: 1 };
        }
        const rewardText = rewardObj.gold ? `+${rewardObj.gold.toLocaleString('en-US')} 金币` : '';
        const rewardExtra = rewardObj.manpower ? `、+${rewardObj.manpower.toLocaleString('en-US')} 人力` : rewardObj.prestige ? `、+${rewardObj.prestige} 威望` : rewardObj.points ? `、+${rewardObj.points} 科技点` : rewardObj.merchant ? '、商人名额 +1' : '';
        missions.push({ id: 'nat_' + id, nation: id, title: `${short}的${missionVerbs[mtype]}`, desc: dtext,
          reward: rewardText + rewardExtra, icon: missionIcons[mtype], goal, rewardObj });
      });
      // 文化圈内的初始同盟：每圈三组
      const pairIdx = [[0, 3], [1, 5], [4, 6]];
      for (const [a, b] of pairIdx) {
        const na = cd.states[a], nb = cd.states[b];
        const da = nations.find(n => n.id === na[0]);
        if (da) da.ally = nb[0];
      }
    }
    return { nations, extras, ideas, missions };
  }

  const V18 = buildV18Nations();
  NATIONS.push(...V18.nations);
  Object.assign(NATION_EXTRAS, V18.extras);
  Object.assign(NATIONAL_IDEAS, V18.ideas);
  MISSIONS.push(...V18.missions);

  /* ============================================================
     V19：六十七国与大洋时代 —— 旧国使命相对化 + 两座纯岛国
     ============================================================ */
  // 陆地翻倍、国家减半后，旧 24 国的绝对阈值会开局即完成：统一改写为以开局为基准的相对成长
  const V19_OLD_GROWTH = {
    aldoria: ['prov', 210], vastermark: ['prov', 140], zahrim: ['prov', 175], korvath: ['prov', 190],
    lumen: ['prov', 140], highreach: ['prov', 90], drakenwald: ['prov', 125], sahim: ['prov', 110],
    norvald: ['prov', 95], caldwyn: ['prov', 110], ostmark: ['prov', 85], varkhan: ['prov', 115], kharzun: ['prov', 75],
    tarsis: ['dev', 580], veronne: ['dev', 330], vela: ['income', 200], solis: ['income', 120],
    holysee: ['religion', 85], ephira: ['religion', 75]
  };
  for (const m of MISSIONS) {
    const g = V19_OLD_GROWTH[m.nation];
    if (!g) continue;
    m.goal = { type: g[0], n: g[1], rel: true };
    if (g[0] === 'prov') m.desc = `在现有疆域上再扩张 ${g[1]} 个省份。`;
    else if (g[0] === 'dev') m.desc = `在开局发展度基础上再提升 ${g[1]} 点发展度。`;
    else if (g[0] === 'income') m.desc = `在开局月净收入基础上再提高 ${g[1]} 金币。`;
    else if (g[0] === 'religion') m.desc = `在开局基础上再让 ${g[1]} 个省份皈依国教。`;
  }

  const V19_ISLAND_NATIONS = [
    {
      id: 'thalassia', name: '塔拉西亚海权国', short: '塔拉西亚', adj: '塔拉西亚',
      color: '#1aa0b2', dark: '#0a4a55', emblem: 'TL', culture: 'thal', capital: '潮汐王城',
      dynasty: '潮冠王朝', island: { cx: 0.075, cy: 0.11, rx: 0.052, ry: 0.062 },
      weight: 0.56, difficulty: 2, military: 5,
      desc: '西北大洋孤岛上的海权王国。塔拉人世代以潮汐与星图为历，潮冠王朝的桨帆船队护卫着群岛间的每一条航道，也向大陆诸国征收通行税。',
      persona: { aggr: 0.55, diplo: 0.62 },
      bonus: '海军战力与舰船上限大幅提升；岛屿四周皆海，必须掌握制海权。',
      government: 'maritime', religion: 'oldgods', group: 'isles',
      prestige: 16, legitimacy: 82, corruption: 3, inflation: 1,
      laws: { central: 'crown', army: 'standing', faith: 'tolerant' },
      ideas: [
        { name: '海权王冠', desc: '潮冠既统群岛，也统海洋。', mods: { navyPower: 0.25, navyCost: -0.10, trade: 0.06 } },
        { name: '群岛船坞', desc: '每座礁湾都是一座永不熄火的船坞。', mods: { navyCost: -0.12, production: 0.06 } },
        { name: '潮汐海图', desc: '塔拉领航员的海图让舰队在暗礁间也行动自如。', mods: { navyPower: 0.12, techCost: -0.05 } },
        { name: '海民征召', desc: '每名塔拉青年先学会划桨，再学会握矛。', mods: { manpower: 0.10, discipline: 0.03 } }
      ],
      mission: { title: '潮汐舰队', desc: '建造并保有 20 艘舰船。', goal: { type: 'navy', n: 20 }, rewardObj: { gold: 1200, prestige: 20 }, icon: '⚓' },
      estates: {
        nobles: { loyalty: 55, influence: 42 }, clergy: { loyalty: 50, influence: 30 },
        burghers: { loyalty: 58, influence: 48 }, commons: { loyalty: 52, influence: 24 }
      }
    },
    {
      id: 'mistryn', name: '雾礁群岛同盟', short: '雾礁', adj: '雾礁',
      color: '#6375d6', dark: '#2a3276', emblem: 'MS', culture: 'mist', capital: '雾灯港',
      dynasty: '礁石议会', island: { cx: 0.925, cy: 0.135, rx: 0.052, ry: 0.062 },
      weight: 0.50, difficulty: 3, military: 4,
      desc: '东北冷海中的雾礁群岛。没有国王，只有各岛礁长在雾灯下举行的礁石议会；同盟的商船与战舰一同出航，在雾中守护航线，也在雾中伏击来敌。',
      persona: { aggr: 0.32, diplo: 0.82 },
      bonus: '海军维护费低廉、贸易与海军战力兼具；孤悬海外，必须善用舰队与外交。',
      government: 'merchant', religion: 'light', group: 'isles',
      prestige: 12, legitimacy: 76, corruption: 5, inflation: 2,
      laws: { central: 'local', army: 'standing', faith: 'tolerant' },
      ideas: [
        { name: '雾灯船坞', desc: '雾中的灯塔同时是船坞、粮仓与瞭望塔。', mods: { navyPower: 0.22, navyCost: -0.14, trade: 0.05 } },
        { name: '礁石议会', desc: '各岛礁长按古老的潮汐历议事，争吵却从不失序。', mods: { trade: 0.12, unrest: -0.05, prestige: 0.2 } },
        { name: '商船护航', desc: '雾礁的武装商船能自保，也能成群围猎。', mods: { navyPower: 0.10, trade: 0.06 } },
        { name: '自由锚地', desc: '所有船只在雾灯港都能补给，也能找到买主。', mods: { navyCost: -0.10, tolerance: 1, trade: 0.05 } }
      ],
      mission: { title: '雾灯航道', desc: '建造并保有 14 艘舰船。', goal: { type: 'navy', n: 14 }, rewardObj: { gold: 1000, prestige: 15 }, icon: '⚓' },
      estates: {
        nobles: { loyalty: 46, influence: 26 }, clergy: { loyalty: 52, influence: 24 },
        burghers: { loyalty: 62, influence: 56 }, commons: { loyalty: 54, influence: 26 }
      }
    }
  ];
  for (const def of V19_ISLAND_NATIONS) {
    const n = { ...def };
    NATIONS.push(n);
    NATION_EXTRAS[n.id] = {
      government: n.government, religion: n.religion, group: n.group, prestige: n.prestige,
      legitimacy: n.legitimacy, corruption: n.corruption, inflation: n.inflation, laws: n.laws,
      estates: n.estates
    };
    NATIONAL_IDEAS[n.id] = n.ideas;
    MISSIONS.push({
      id: 'nat_' + n.id, nation: n.id, title: n.mission.title, desc: n.mission.desc,
      reward: `+${n.mission.rewardObj.gold.toLocaleString('en-US')} 金币、+${n.mission.rewardObj.prestige} 威望`,
      icon: n.mission.icon, goal: n.mission.goal, rewardObj: n.mission.rewardObj
    });
    delete n.ideas; delete n.mission; delete n.estates; delete n.laws; delete n.group;
    const ex = NATION_EXTRAS[n.id];
    n.ideas = NATIONAL_IDEAS[n.id]; n.laws = ex.laws; n.group = ex.group; n.estates = ex.estates;
  }

  /* ============================================================
     V20：四十四国 · 四大超级大国 / 六稍大 / 七极小 / 二十七正常
     陆上单省城邦：圣座（圣泉城）与银桥自由市（银桥城）
     ============================================================ */
  const V20_PLAN = {
    super: ['aldoria', 'vastermark', 'zahrim', 'korvath'],
    large: ['marenza', 'tarsis', 'highreach', 'drakenwald', 'sahim', 'varkhan'],
    tiny: ['sogn', 'luca', 'hail', 'beauvais', 'dufar', 'holysee', 'silverbridge'],
    normal: [
      'lumen', 'vela', 'norvald', 'caldwyn', 'thalen', 'veronne', 'ostmark', 'solis', 'kaldor', 'myrra', 'ephira', 'kharzun', 'sarepta',
      'brenheim', 'hafdan', 'piacenza', 'azhar', 'ryazan', 'stauban', 'alcala', 'anvil', 'sound', 'wolfswood', 'azman', 'kerait',
      'thalassia', 'mistryn'
    ]
  };
  if (V20_PLAN.super.length !== 4 || V20_PLAN.large.length !== 6 || V20_PLAN.tiny.length !== 7 || V20_PLAN.normal.length !== 27) {
    throw new Error('V20 国家分级数量配置错误');
  }
  const V20_TIER_WEIGHT = { super: 3.2, large: 1.8, normal: 1.0, tiny: 0.04 };

  // 新国家：大陆腹地的单省商业城邦 —— 银桥自由市
  const V20_NEW_NATIONS = [
    {
      id: 'silverbridge', name: '银桥自由市', short: '银桥', adj: '银桥',
      color: '#d8b45c', dark: '#6b5320', emblem: 'SB', culture: 'mar', capital: '银桥城',
      dynasty: '银桥议事会', weight: 0.04, difficulty: 5, military: 3,
      desc: '银桥横跨两道盐河，桥上收税、桥下通商。自由市没有领主，只有议事会与雇佣的守城军；各国使节在桥头酒馆里交换密约，而这座城只认一个理：银货两讫。',
      persona: { aggr: 0.16, diplo: 0.92 },
      bonus: '单省商业城邦：城防与财力远超体量，一城失守则万事皆休。',
      government: 'merchant', religion: 'light', group: 'west',
      prestige: 18, legitimacy: 78, corruption: 4, inflation: 1,
      laws: { central: 'local', army: 'standing', faith: 'tolerant' },
      ideas: [
        { name: '自由市宪章', desc: '一纸宪章让银桥不必向任何领主跪拜。', mods: { trade: 0.14, tax: 0.06 } },
        { name: '银桥钱庄', desc: '汇票在桥头柜台上转手三次，利息便已结清。', mods: { interest: -0.20, production: 0.08 } },
        { name: '百工行会', desc: '造桥、铸钟、修甲，城里的手艺人不比任何宫廷匠人差。', mods: { buildCost: -0.12, production: 0.06 } },
        { name: '银桥城墙', desc: '两道盐河与三道石墙，让来犯者必须先付一笔过桥费。', mods: { fortDef: 0.22, discipline: 0.03 } }
      ],
      estates: {
        nobles: { loyalty: 40, influence: 20 }, clergy: { loyalty: 50, influence: 22 },
        burghers: { loyalty: 68, influence: 62 }, commons: { loyalty: 56, influence: 28 }
      }
    }
  ];

  // 每个国家的独立列传（与前 23 个旧国一道，44 段描述各不相同）
  const V20_DESC = {
    brenheim: '布伦渡口的石桥是中央平原的咽喉。冯·布伦家族世代守着桥税与渡船，既不轻易向王座低头，也不让任何一支大军白过自己的河。',
    hafdan: '哈夫丹的厅堂用鲸骨搭梁，渔民与海商在冬季风暴里练出一支悍勇的近海民兵。伯爵的精明不在征服，而在让每一艘过路长船都留下买路钱。',
    sogn: '夹在两道峡湾之间的索格恩只守着一小片松林与渔场。鹿角湾的伯爵靠给过往船队引水为生，冬季封港时，便带着山民去向邻邦讨要过冬的粮盐。',
    piacenza: '金帆城的码头从不熄灯。皮亚琴察的商船垄断了西海岸的丝绸与明矾生意，执政官们用汇率、婚约和几张收购契约，就能让邻国的骑士团为 banquet 发愁。',
    luca: '卢卡只有几座矾矿与一片红帆渔港，却把这两样东西卖出了黄金的价钱。同盟的账房先生比士兵多，城墙不高，但每一份赊账单都连着远方某位大商人的良心。',
    azhar: '棕榈城的泉水在沙海里养活了一片绿洲。阿兹哈尔的埃米尔世代向过境驼队收税，也把最精锐的骑兵藏在枣椰林后，等那些以为沙漠没有主人的旅人放松警惕。',
    hail: '哈伊勒的疆界不过是几口深井和一圈金色沙丘。埃米尔把金椰城修得像一座商队驿站，向每个口渴的旅人出售清水、枣酒与恰到好处的沉默。',
    ryazan: '白桦城坐落在黑土与河流交界处，梁赞大公既向沙皇称臣，又悄悄收留那些不愿纳税的哥萨克。他的宫廷里，旧神神像与草原骨铃摆在同一张案上。',
    stauban: '圣奥班的白鸽城曾是一所修道院学校，如今城墙里一半是学者，一半是逃税的手艺人。公爵靠抄本、钟表和给邻邦王子当启蒙教师维持体面，也靠这些关系换来战场外的消息。',
    beauvais: '紫杉堡的选帝侯只辖几座山丘和一座古老教堂，却握着废立式皇位的一票。每逢帝位空缺，各国使节的马车便把这条泥泞小路轧出深深的辙印。',
    alcala: '橙花城开在两条商道的交叉口，阿尔卡拉的国王靠橄榄油与骑士比武维系人望。他的宫廷规矩多得像葡萄藤，但每个骑士都清楚，宣誓效忠时手按的那把剑是真正开过刃的。',
    anvil: '铁砧堡的钟声来自山腹里的锻炉，而不是教堂。侯国世代为四方诸侯打造刀剑与锁子甲，也顺手把最锋利的那些留给自家山口。',
    sound: '松德港的船坞比教堂更早听见晨钟。七行会在这里轮流执政，把每一场市集都变成对邻国税率的情报搜集会；他们的舰队护着商船，也顺手给海盗指路。',
    wolfswood: '狼嚎堡的号角由整段云杉木挖成，声音可穿过三片林海。狼林的猎手在树皮上记录战功，盟约只维持到下一次春猎，谁带回最多的狼皮，谁就配坐首领的石椅。',
    azman: '乳香城的港口终年飘着白色烟气。阿兹曼的埃米尔控制着山地乳香林与季风航道，把香料卖给北方贵族，也把他们的金子换成沙漠里最耐渴的骏马。',
    dufar: '白塔绿洲只有一口甜水井和一座被晒得发白的塔。杜法尔的酋长在白塔上轮流点灯，向过路商队报平安，也向沙匪报信——两份收入，他都收。',
    kerait: '白帐城随水草迁徙，有时在河边，有时在盐碱地边缘。克烈的可汗把马群视作会走的国库，商队交出一匹绢或一袋盐，就能换来穿越整片草原的旗号。',
    holysee: '圣泉城只有一省之地，却是整个大陆加冕与绝罚的源头。教廷的卫士守着三重圣墙，诸王的主教在这里论辩，而圣座只要轻轻合上一卷羊皮纸，就能让邻国的婚约与王冠一起失效。',
    silverbridge: '银桥横跨两道盐河，桥上收税、桥下通商。自由市没有领主，只有议事会与雇佣的守城军；各国使节在桥头酒馆里交换密约，而这座城只认一个理：银货两讫。'
  };
  V20_DESC.piacenza = V20_DESC.piacenza.replace('为 banquet 发愁', '为一顿晚宴发愁');

  // 圣座改制为大陆腹地的单省神权城邦
  {
    const h = NATIONS.find(n => n.id === 'holysee');
    if (h) {
      delete h.seed;
      h.enclave = { nx: 0.485, ny: 0.60 };
      h.bonus = '单省神权城邦：外交声誉极高、圣城城防坚固，但一城失守便万事皆休。';
      h.difficulty = 5;
      h.desc = V20_DESC.holysee;
    }
  }
  // 登记银桥自由市
  for (const def of V20_NEW_NATIONS) {
    def.tier = 'tiny'; def.enclave = { nx: 0.615, ny: 0.455 };
    NATIONS.push(def);
    NATION_EXTRAS[def.id] = {
      government: def.government, religion: def.religion, group: def.group, prestige: def.prestige,
      legitimacy: def.legitimacy, corruption: def.corruption, inflation: def.inflation, laws: def.laws,
      estates: def.estates
    };
    NATIONAL_IDEAS[def.id] = def.ideas;
    MISSIONS.push({ id: 'nat_' + def.id, nation: def.id, title: '银桥通衢', desc: '在开局发展度之上，让银桥自由市再提升 40 点发展度。',
      reward: '+900 金币、+15 威望、商人名额 +1', icon: '⚖', goal: { type: 'dev', n: 40, rel: true }, rewardObj: { gold: 900, prestige: 15, merchant: 1 } });
  }

  // 分级、体量与列传写入
  const V20_TIER = {};
  for (const tier of ['super', 'large', 'tiny', 'normal']) {
    for (const id of V20_PLAN[tier]) {
      V20_TIER[id] = tier;
      const n = NATIONS.find(x => x.id === id);
      if (!n) throw new Error('V20 名册包含未知国家：' + id);
      n.tier = tier;
      if (!n.enclave) n.weight = V20_TIER_WEIGHT[tier];
      else n.weight = 0.005;
      if (V20_DESC[id]) n.desc = V20_DESC[id];
    }
  }
  if (NATIONS.length !== 44) throw new Error('V20 国家总数应为 44，实际 ' + NATIONS.length);
  if (new Set(NATIONS.map(n => n.desc)).size !== 44) throw new Error('V20 存在重复的国家描述');

  // 初始同盟：仅保留名册内有效组合，并给两座单省城邦安排保护者
  for (const n of NATIONS) delete n.ally;
  for (const [a, b] of [['hafdan', 'sogn'], ['piacenza', 'luca'], ['azhar', 'hail'], ['stauban', 'beauvais'], ['azman', 'dufar'], ['alcala', 'anvil']]) {
    const na = NATIONS.find(n => n.id === a); if (na) na.ally = b;
  }

  // V20 国家使命：按体量分级配置可选成的成长目标，描述均带国名以免雷同
  const V20_MISSION_PLAN = {
    aldoria: ['prov', 300], vastermark: ['prov', 260], zahrim: ['prov', 280], korvath: ['prov', 300],
    marenza: ['trade', 3, 0.22], tarsis: ['dev', 800], highreach: ['prov', 160], drakenwald: ['prov', 165], sahim: ['prov', 170], varkhan: ['prov', 175],
    lumen: ['prov', 85], vela: ['income', 110], norvald: ['prov', 80], caldwyn: ['prov', 90], thalen: ['trade', 2, 0.18], veronne: ['dev', 450],
    ostmark: ['prov', 75], solis: ['income', 100], kaldor: ['trade', 2, 0.15], myrra: ['trade', 2, 0.15], ephira: ['religion', 55], kharzun: ['prov', 70], sarepta: ['trade', 2, 0.18],
    brenheim: ['prov', 80, null, '布伦渡的旗帜'], hafdan: ['income', 95, null, '鲸骨港的秋季账'], piacenza: ['trade', 2, 0.20, '金帆商约'],
    azhar: ['dev', 480, null, '棕榈城的百工'], ryazan: ['prov', 90, null, '白桦旗下的哥萨克'], stauban: ['dev', 450, null, '白鸽城的抄本'],
    alcala: ['prov', 85, null, '橙花骑士的誓言'], anvil: ['prov', 80, null, '铁砧山口'], sound: ['income', 100, null, '松德七行会的账簿'],
    wolfswood: ['prov', 70, null, '狼嚎堡的春猎'], azman: ['trade', 2, 0.18, '乳香航路'], kerait: ['prov', 85, null, '白帐的蹄印'],
    sogn: ['prov', 6, null, '鹿角湾的冬粮'], luca: ['income', 28, null, '红帆港的赊账'], hail: ['dev', 90, null, '金椰城的井水'],
    beauvais: ['prov', 5, null, '紫杉堡的选票'], dufar: ['dev', 80, null, '白塔绿洲的灯'],
    holysee: ['dev', 45, null, '圣城的光辉'], silverbridge: ['dev', 40, null, '银桥通衢']
  };
  const V20_MVERB = { prov: '开疆拓土', dev: '百业兴旺', income: '府库充盈', trade: '商路通达', religion: '信仰一统', navy: '潮汐舰队' };
  const V20_MICON = { prov: '♛', dev: '⚒', income: '◈', trade: '⚖', religion: '✝', navy: '⚓' };
  function v20RewardText(rw) {
    const parts = [`+${(rw.gold || 0).toLocaleString('en-US')} 金币`];
    if (rw.manpower) parts.push(`+${rw.manpower.toLocaleString('en-US')} 人力`);
    if (rw.prestige) parts.push(`+${rw.prestige} 威望`);
    if (rw.points) parts.push(`+${rw.points} 科技点`);
    if (rw.merchant) parts.push('商人名额 +1');
    return parts.join('、');
  }
  for (const m of MISSIONS) {
    if (!m.nation) continue;
    if (m.nation === 'thalassia' || m.nation === 'mistryn') continue;
    const plan = V20_MISSION_PLAN[m.nation];
    const n = NATIONS.find(x => x.id === m.nation);
    if (!plan || !n) throw new Error('V20 使命配置缺失：' + m.nation);
    const [type, nval, share, customTitle] = plan;
    const short = n.short;
    m.goal = type === 'trade' ? { type: 'trade', n: nval, share } : { type, n: nval, rel: true };
    if (type === 'prov') m.desc = `在开局疆域之上，让${short}再增添 ${nval} 个省份。`;
    else if (type === 'dev') m.desc = `在开局发展度之上，让${short}再提升 ${nval} 点发展度。`;
    else if (type === 'income') m.desc = `在开局月净收入之上，让${short}再添 ${nval} 金币。`;
    else if (type === 'religion') m.desc = `让${short}的国教在开局基础上再赢得 ${nval} 个省份的皈依。`;
    else if (type === 'trade') m.desc = `让${short}的商旗在 ${nval} 个贸易节点握有至少 ${Math.round(share * 100)}% 的份额。`;
    if (customTitle) m.title = customTitle;
    else if (!['aldoria','vastermark','marenza','zahrim','korvath','lumen','tarsis','highreach','vela','drakenwald','sahim','holysee','norvald','caldwyn','thalen','veronne','ostmark','solis','kaldor','myrra','ephira','varkhan','kharzun','sarepta'].includes(m.nation)) {
      m.title = `${short}的${V20_MVERB[type]}`;
    }
    if (!m.icon) m.icon = V20_MICON[type];
    m.rewardObj = m.rewardObj || { gold: 900, prestige: 15 };
    m.reward = v20RewardText(m.rewardObj);
  }
  {
    const natMs = MISSIONS.filter(m => m.nation);
    if (new Set(natMs.map(m => m.desc)).size !== natMs.length) throw new Error('V20 存在重复的国家使命描述');
    if (new Set(natMs.map(m => m.title)).size !== natMs.length) throw new Error('V20 存在重复的国家使命标题');
    if (natMs.length !== 44) throw new Error('V20 国家使命数应为 44，实际 ' + natMs.length);
  }

  // V22：多格省份改革后每国省份数约为原来的 1/14，省份/宗教类使命同步按比例缩放，描述数字保持一致
  for (const m of MISSIONS) {
    if (!m.goal || !m.goal.rel || (m.goal.type !== 'prov' && m.goal.type !== 'religion')) continue;
    const scaled = Math.max(1, Math.round(m.goal.n / 14));
    if (scaled !== m.goal.n) {
      m.goal.n = scaled;
      m.desc = m.desc.replace(/\d+(?=\s*个省份)/, scaled);
    }
  }

  // 给国家补上 V2 字段
  for (const n of NATIONS) {
    const ex = NATION_EXTRAS[n.id] || {};
    Object.assign(n, ex);
    n.ideas = NATIONAL_IDEAS[n.id] || [];
    n.estates = {
      nobles: { loyalty: 52 + (n.id === 'korvath' ? -8 : 0), influence: 44 },
      clergy: { loyalty: 55, influence: 34 },
      burghers: { loyalty: 50, influence: n.government === 'merchant' ? 52 : 28 },
      commons: { loyalty: 48, influence: 22 }
    };
    if (ex.estates) n.estates = JSON.parse(JSON.stringify(ex.estates));
    n.claims = [];
    n.marriages = [];
    n.loans = [];
    n.missionDone = {};
    n.tutorial = { step: 0, done: {}, active: true };
  }

  const EXTRA_EVENTS = [
    { id: 'estate_dispute', title: '三级会议争执', icon: '⚖', when: 'always', weight: 7,
      text: '贵族要求更多封地，商人要求更低关税，教会要求恢复旧日特权。王座必须做出选择。',
      options: [
        { label: '各退一步', hint: '-60 金币，全阶层忠诚 +8', effects: { gold: -60, loyaltyAll: 8 } },
        { label: '压制贵族', hint: '贵族忠诚 -12，平民忠诚 +8', effects: { loyaltyNobles: -12, loyaltyCommons: 8 } }
      ] },
    { id: 'heir_born', title: '王储诞生', icon: '👶', when: 'always', weight: 6,
      text: '王后诞下一名健康的继承人。钟声响彻都城，贵族们开始计算这个婴儿的未来。',
      options: [
        { label: '举行庆典', hint: '-50 金币，合法性 +8', effects: { gold: -50, legitimacy: 8 } },
        { label: '低调处理', hint: '合法性 +3', effects: { legitimacy: 3 } }
      ] },
    { id: 'corruption_scandal', title: '税吏丑闻', icon: '🗝', when: 'always', weight: 6,
      text: '一名王室税吏被查出侵吞税款。账本上的数字对不上，而他的靠山在宫廷里。',
      options: [
        { label: '公开审判', hint: '-40 金币，腐败 -8，威望 +5', effects: { gold: -40, corruption: -8, prestige: 5 } },
        { label: '秘密处理', hint: '腐败 +5，金币 +60', effects: { corruption: 5, gold: 60 } }
      ] },
    { id: 'merchant_loan', title: '银行家的提议', icon: '💰', when: 'peace', weight: 6,
      text: '商会愿意提供一笔低息贷款，条件是王室今后在关税上听取他们的意见。',
      options: [
        { label: '接受贷款', hint: '+300 金币，通胀 +2', effects: { gold: 300, inflation: 2 } },
        { label: '拒绝', hint: '商人忠诚 -5', effects: { loyaltyBurghers: -5 } }
      ] },
    { id: 'peasant_unrest', title: '乡村的怒火', icon: '🔥', when: 'always', weight: 7,
      text: '税负与歉收让村庄濒临爆发。地方官请求减税，而国库同样空虚。',
      options: [
        { label: '减免赋税', hint: '-80 金币，平民忠诚 +10', effects: { gold: -80, loyaltyCommons: 10 } },
        { label: '派兵弹压', hint: '稳定度 -1，平民忠诚 -8', effects: { stability: -1, loyaltyCommons: -8 } }
      ] },
    { id: 'trade_boom', title: '商路繁荣', icon: '📈', when: 'peace', weight: 5,
      text: '新的商路让集市挤满了外地商人。税吏笑得合不拢嘴，地方贵族却在抱怨外来者。',
      options: [
        { label: '扩建集市', hint: '-60 金币，商人忠诚 +10', effects: { gold: -60, loyaltyBurghers: 10 } },
        { label: '加征商税', hint: '+120 金币，商人忠诚 -8', effects: { gold: 120, loyaltyBurghers: -8 } }
      ] },
    { id: 'army_mutiny', title: '军营哗变', icon: '⚔', when: 'war', weight: 5,
      text: '欠饷的士兵在营地中喧哗，军官们要求王室立即给出答复。',
      options: [
        { label: '补发军饷', hint: '-70 金币，全军士气 +10', effects: { gold: -70, morale: 10 } },
        { label: '严惩首恶', hint: '-1,000 人力，稳定度 -1', effects: { manpower: -1000, stability: -1 } }
      ] },
    { id: 'religious_revival', title: '信仰复兴', icon: '✝', when: 'peace', weight: 5,
      text: '一位巡回布道者在乡间掀起信仰热潮。教堂重新挤满人，异端也开始被指认。',
      options: [
        { label: '支持布道', hint: '威望 +8，宗教统一 +5', effects: { prestige: 8, religiousUnity: 5 } },
        { label: '保持克制', hint: '稳定度 +1', effects: { stability: 1 } }
      ] }
  ];
  EVENTS.push(...EXTRA_EVENTS);

  /* ============================================================
     V25：44 国国策树模板（按文化圈分 8 套词库；节点名一律含 {N}=国名，保证每国国策各不相同）
     占位符：{N} 国名简称 / {C} 首都名 / {R} 君主名
     ============================================================ */
  const FOCUS_PACKS = {
    feudal: {
      label: '封建王国', trait: '采邑、骑士与教会传统', cultures: ['ald', 'lum', 'tar', 'hig'],
      branches: {
        gov: ['{N}王廷整饬', '{N}采邑清册', '{N}王领法典', '{N}三级议会', '{N}王权至尊'],
        econ: ['{N}市集特许', '{N}行会宪章', '{N}王家工坊', '{N}驿道商网', '{N}王国富庶'],
        mil: ['{N}骑士团扩编', '{N}边堡修缮', '{N}常备军改革', '{N}军械总署', '{N}铁壁军团'],
        dip: ['{N}联姻使团', '{N}宫廷学院', '{N}密约之网', '{N}纵横使节', '{N}霸主盟约'],
        navy: ['{N}沿海瞭望哨', '{N}王家船坞', '{N}私掠特许状', '{N}风帆战法', '{N}大洋舰队'],
        faith: ['{N}教区修缮', '{N}修道院学校', '{N}正典编修', '{N}学府网络', '{N}信仰灯塔']
      },
      cap: { hegemon: '{N}铁冠霸业', golden: '{N}黄金盛世' }
    },
    norse: {
      label: '北境峡湾', trait: '长船、血盟与吟游传统', cultures: ['vas'],
      branches: {
        gov: ['{N}酋长议事会', '{N}血盟誓约', '{N}峡湾法庭', '{N}族长大会', '{N}北海王权'],
        econ: ['{N}渔猎集市', '{N}琥珀商路', '{N}造船工坊', '{N}远航贸易', '{N}峡湾富庶'],
        mil: ['{N}长船征召令', '{N}狂战士团', '{N}盾墙军制', '{N}渡鸦斥候', '{N}渡鸦军团'],
        dip: ['{N}吟游使团', '{N}峡湾联姻', '{N}北境同盟', '{N}海上盟誓', '{N}冰海霸权'],
        navy: ['{N}长船船坞', '{N}维京船队', '{N}海狼战法', '{N}龙首旗舰', '{N}北海无敌舰队'],
        faith: ['{N}古神祭坛', '{N}符文石刻', '{N}吟游史诗', '{N}祭司议会', '{N}英灵圣殿']
      },
      cap: { hegemon: '{N}狼旗霸业', golden: '{N}诸神眷顾' }
    },
    merchant: {
      label: '航海商邦', trait: '商会、契约与航海学院', cultures: ['mar', 'vel'],
      branches: {
        gov: ['{N}商会宪章', '{N}十二行会', '{N}港务公署', '{N}金库审计', '{N}执政团席位'],
        econ: ['{N}复式账簿', '{N}航运保险', '{N}钱庄票据', '{N}欧亚商栈', '{N}商业帝国'],
        mil: ['{N}城防民兵', '{N}雇佣兵契约', '{N}弩炮工坊', '{N}海防炮台', '{N}铁血卫队'],
        dip: ['{N}商路条约', '{N}使节常驻', '{N}货币同盟', '{N}海上公约', '{N}商盟盟主'],
        navy: ['{N}商船护航队', '{N}桨帆船坞', '{N}私掠船团', '{N}风帆战法', '{N}黄金舰队'],
        faith: ['{N}市民学堂', '{N}印刷工坊', '{N}文法学校', '{N}航海学院', '{N}智慧之城']
      },
      cap: { hegemon: '{N}海上霸权', golden: '{N}黄金时代' }
    },
    desert: {
      label: '沙海诸邦', trait: '绿洲、驼队与香料贸易', cultures: ['zah', 'sah'],
      branches: {
        gov: ['{N}绿洲税制', '{N}部族会盟', '{N}椰枣法典', '{N}沙里亚法庭', '{N}苏丹加冕'],
        econ: ['{N}泉井修缮', '{N}驼队商栈', '{N}香料拍卖', '{N}绿洲集市', '{N}沙海富庶'],
        mil: ['{N}骆驼骑兵', '{N}沙海哨所', '{N}弯刀军团', '{N}沙漠斥候', '{N}圣战旗队'],
        dip: ['{N}商队公约', '{N}香料使团', '{N}绿洲联盟', '{N}沙漠盟约', '{N}沙海霸权'],
        navy: ['{N}红海瞭望塔', '{N}乳香船队', '{N}季风船坞', '{N}三角帆战法', '{N}香料舰队'],
        faith: ['{N}清真寺修缮', '{N}经学院讲席', '{N}天文学馆', '{N}学者议会', '{N}智慧宫']
      },
      cap: { hegemon: '{N}绿洲霸主', golden: '{N}香料盛世' }
    },
    steppe: {
      label: '草原汗国', trait: '游骑、千户与草原商道', cultures: ['kor', 'kaz'],
      branches: {
        gov: ['{N}可汗大帐', '{N}千户编民', '{N}草原律令', '{N}忽里勒台', '{N}万帐共主'],
        econ: ['{N}草场牧群', '{N}互市关市', '{N}皮货商道', '{N}草原驿站', '{N}草原富庶'],
        mil: ['{N}游骑征召', '{N}弓骑操典', '{N}轻骑突阵', '{N}怯薛亲军', '{N}铁骑洪流'],
        dip: ['{N}草原会盟', '{N}和亲使团', '{N}商道互市', '{N}部族盟约', '{N}草原霸权'],
        navy: ['{N}河川哨船', '{N}内河船队', '{N}渡口船坞', '{N}水战操典', '{N}内海舰队'],
        faith: ['{N}萨满祭仪', '{N}长生天祷文', '{N}英雄史诗', '{N}星象历法', '{N}圣山圣地']
      },
      cap: { hegemon: '{N}苍狼霸业', golden: '{N}草原盛世' }
    },
    tribal: {
      label: '林间部盟', trait: '图腾、猎团与云杉密林', cultures: ['drak'],
      branches: {
        gov: ['{N}林地图腾', '{N}猎团议事', '{N}狼嚎法庭', '{N}部盟大会', '{N}大酋长冠'],
        econ: ['{N}毛皮集市', '{N}伐木营地', '{N}林间药圃', '{N}林缘商栈', '{N}林海富庶'],
        mil: ['{N}猎人征召', '{N}林间伏兵', '{N}云杉战团', '{N}战吼先锋', '{N}狼骑兵'],
        dip: ['{N}林缘商约', '{N}图腾使者', '{N}部盟血誓', '{N}林间会盟', '{N}森林盟主'],
        navy: ['{N}溪流哨站', '{N}木筏船队', '{N}林海船坞', '{N}雾航战法', '{N}雾港舰队'],
        faith: ['{N}图腾雕刻', '{N}林间巫医', '{N}祖灵传说', '{N}德鲁伊议会', '{N}世界之树']
      },
      cap: { hegemon: '{N}狼首霸业', golden: '{N}密林丰年' }
    },
    holy: {
      label: '圣座与教国', trait: '教廷、圣泉与朝圣之路', cultures: ['holy'],
      branches: {
        gov: ['{N}教廷牧养', '{N}十税清查', '{N}正典会议', '{N}枢机团', '{N}圣泉复兴'],
        econ: ['{N}修道院田产', '{N}朝圣客栈', '{N}圣物工坊', '{N}什一金库', '{N}圣城富庶'],
        mil: ['{N}护教僧团', '{N}圣骑修道团', '{N}要塞教区', '{N}圣殿骑士', '{N}十字军团'],
        dip: ['{N}布道使团', '{N}主教会议', '{N}调解仲裁', '{N}教廷使节', '{N}信仰纽带'],
        navy: ['{N}圣港瞭望', '{N}朝圣船队', '{N}圣泉船坞', '{N}圣帆战法', '{N}护教舰队'],
        faith: ['{N}圣泉福音', '{N}经院哲学', '{N}抄本工坊', '{N}大公会议', '{N}圣光普照']
      },
      cap: { hegemon: '{N}圣火霸业', golden: '{N}千年圣世' }
    },
    sea: {
      label: '大洋海权', trait: '灯塔、深水港与远洋舰队', cultures: ['thal', 'mist'],
      branches: {
        gov: ['{N}海政院', '{N}潮汐法典', '{N}船长议会', '{N}海图院', '{N}海权王冠'],
        econ: ['{N}渔港集市', '{N}造船工坊', '{N}远洋商栈', '{N}海图贸易', '{N}群岛富庶'],
        mil: ['{N}滩头守备队', '{N}海防炮台', '{N}登陆战团', '{N}海军陆战队', '{N}潮汐卫队'],
        dip: ['{N}海图盟约', '{N}航海学院', '{N}群岛联盟', '{N}大洋盟誓', '{N}大洋盟主'],
        navy: ['{N}灯塔航路', '{N}深水船坞', '{N}风帆战法', '{N}旗舰船政', '{N}不落舰队'],
        faith: ['{N}海神祭典', '{N}航海传说', '{N}星图学院', '{N}潮汐学者', '{N}知识灯塔']
      },
      cap: { hegemon: '{N}大洋霸权', golden: '{N}航海盛世' }
    }
  };

  const DATA = { TERRAIN, NATIONS, NAME_POOLS, GENERAL_NAMES, GENERAL_TRAITS, NAVAL_TRAITS, TECH_MAX, TECH_TRACKS, IDEA_GROUPS, IDEA_COSTS, IDEA_REQ, RULER_TRAITS, ADVISOR_ROLES, ADVISOR_NAMES, ADVISOR_TRAITS, GREAT_WORKS, TRADE_NODES, INSTITUTIONS, EVENTS,
    RELIGIONS, CULTURES, GOVERNMENTS, TRADE_GOODS, LAWS, ESTATES, NATIONAL_IDEAS, MISSIONS, TUTORIAL, RULER_NAMES, FOCUS_PACKS,
    MONTHS: ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'],
    START_YEAR: 1444, END_YEAR: 1600
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = DATA;
  else root.DATA = DATA;
})(typeof window !== 'undefined' ? window : globalThis);