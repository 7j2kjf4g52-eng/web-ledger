window.JDZ = window.JDZ || {};

(function (JDZ) {
    const EXPENSE_CATEGORIES = [
        {
            name: '餐饮', icon: '🍚', color: '#E07A3F',
            keywords: ['早饭', '早餐', '午饭', '午餐', '晚饭', '晚餐', '中饭', '夜宵', '宵夜', '外卖', '奶茶', '咖啡', '拿铁', '买菜', '水果', '零食', '火锅', '烧烤', '食堂', '面包', '蛋糕', '甜品', '饮料', '吃饭', '聚餐', '请客', '日料', '快餐', '麻辣烫', '螺蛳粉', '包子', '米饭', '面条', '面馆', '茶']
        },
        {
            name: '交通', icon: '🚕', color: '#3B82F6',
            keywords: ['打车', '滴滴', '出租', '地铁', '公交', '高铁', '火车', '机票', '飞机', '加油', '油费', '汽油', '柴油', '车保险', '车险', '交强险', '商业险', '保险', '保费', '停车', '过路费', '高速', '共享单车', '单车', '电车', '车票', '船票']
        },
        {
            name: '购物', icon: '🛍️', color: '#A855F7',
            keywords: ['衣服', '鞋子', '裤子', '外套', '买衣服', '购物', '淘宝', '京东', '拼多多', '商场', '超市', '数码', '手机', '耳机', '电脑', '化妆品', '护肤', '首饰', '包包', '家居', '日用', '纸巾', '洗漱', '理发', '剪头发']
        },
        {
            name: '居住', icon: '🏠', color: '#0EA5E9',
            keywords: ['房租', '租金', '水电', '电费', '水费', '燃气', '煤气', '物业', '宽带', '暖气', '房贷', '住房', '公寓', '保洁', '家政']
        },
        {
            name: '娱乐', icon: '🎮', color: '#EC4899',
            keywords: ['电影', '观影', '游戏', '会员', '充值', 'KTV', '唱歌', '演唱会', '演出', '旅游', '门票', '景点', '酒店', '住宿', '民宿', '健身', '运动', '按摩', '足浴', '桌游', '剧本杀', '视频会员', '订阅']
        },
        {
            name: '医疗', icon: '💊', color: '#EF4444',
            keywords: ['医院', '挂号', '看病', '药', '买药', '体检', '牙科', '洗牙', '眼镜', '配镜', '疫苗', '门诊', '理疗', '医疗']
        },
        {
            name: '学习', icon: '📚', color: '#6366F1',
            keywords: ['书', '买书', '图书', '课程', '培训', '网课', '学费', '考试', '报名费', '资料', '文具', '笔', '打印', '复印']
        },
        {
            name: '人情', icon: '🎁', color: '#F59E0B',
            keywords: ['红包', '份子钱', '随礼', '礼金', '送礼', '礼物', '孝敬', '转账给', '给妈妈', '给爸爸', '给家人', '随份子', '慰问']
        },
        {
            name: '通讯', icon: '📱', color: '#14B8A6',
            keywords: ['话费', '流量', '手机费', '联通', '移动', '电信', '电话费']
        },
        {
            name: '宠物', icon: '🐾', color: '#F97316',
            keywords: ['猫粮', '狗粮', '宠物', '铲屎', '猫砂', '驱虫', '宠物医院']
        },
        { name: '其他', icon: '📝', color: '#94A3B8', keywords: [] }
    ];

    const INCOME_CATEGORIES = [
        { name: '工资', icon: '💰', color: '#10B981', keywords: ['工资', '薪资', '薪水', '发薪', '月薪', '底薪', '绩效'] },
        { name: '奖金', icon: '🧧', color: '#F59E0B', keywords: ['奖金', '年终奖', '提成', '加班费', '补贴', '津贴'] },
        { name: '报销', icon: '🧾', color: '#3B82F6', keywords: ['报销', '差旅报销', '费用报销'] },
        { name: '理财', icon: '📈', color: '#8B5CF6', keywords: ['理财', '收益', '利息', '分红', '基金', '股票', '股息'] },
        { name: '兼职', icon: '💼', color: '#0EA5E9', keywords: ['兼职', '外快', '副业', '接单', '稿费', '劳务'] },
        { name: '红包', icon: '🎉', color: '#EF4444', keywords: ['收红包', '收到红包', '抢红包', '压岁钱', '礼金收入'] },
        { name: '退款', icon: '↩️', color: '#14B8A6', keywords: ['退款', '退货', '返现', '退回', '退款到账'] },
        { name: '其他收入', icon: '✨', color: '#94A3B8', keywords: [] }
    ];

    const INCOME_HINTS = [
        '工资', '薪资', '薪水', '发薪', '月薪', '底薪', '绩效', '奖金', '年终奖', '提成', '加班费', '补贴', '津贴',
        '报销', '退款', '退货', '返现', '退回', '收红包', '收到红包', '抢红包', '压岁钱', '理财', '收益', '利息',
        '分红', '基金', '股息', '兼职', '外快', '副业', '接单', '稿费', '劳务', '收到', '收款', '入账', '进账', '收入'
    ];

    function getCategories(type) {
        return type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    }

    function getCategory(type, name) {
        const list = getCategories(type);
        for (let i = 0; i < list.length; i++) {
            if (list[i].name === name) return list[i];
        }
        return list[list.length - 1];
    }

    function matchCategory(type, text) {
        const list = getCategories(type);
        const lower = String(text || '').toLowerCase();
        let best = null;
        let bestLen = 0;
        for (let i = 0; i < list.length; i++) {
            const keywords = list[i].keywords || [];
            for (let j = 0; j < keywords.length; j++) {
                const kw = keywords[j].toLowerCase().trim();
                if (kw.length > bestLen && lower.indexOf(kw) >= 0) {
                    best = list[i];
                    bestLen = kw.length;
                }
            }
        }
        return best;
    }

    function isIncomeText(text) {
        const lower = String(text || '').toLowerCase();
        for (let i = 0; i < INCOME_HINTS.length; i++) {
            if (lower.indexOf(INCOME_HINTS[i].toLowerCase()) >= 0) return true;
        }
        return false;
    }

    // 命中这些关键词的支出视为「必要支出」，默认不计入月度预算
    const NECESSARY_KEYWORDS = [
        '学费', '托育', '保育', '辅导班', '补习班', '择校',
        '保险', '车险', '车保险', '交强险', '商业险', '保费',
        '油费', '加油', '汽油', '柴油',
        '房贷', '房租', '租金', '物业费', '水电', '电费', '水费', '燃气', '医保'
    ];

    function isNecessaryText(text) {
        const lower = String(text || '').toLowerCase();
        for (let i = 0; i < NECESSARY_KEYWORDS.length; i++) {
            if (lower.indexOf(NECESSARY_KEYWORDS[i].toLowerCase()) >= 0) return true;
        }
        return false;
    }

    JDZ.categories = {
        EXPENSE_CATEGORIES, INCOME_CATEGORIES, INCOME_HINTS, NECESSARY_KEYWORDS,
        getCategories, getCategory, matchCategory, isIncomeText, isNecessaryText
    };
})(window.JDZ);
