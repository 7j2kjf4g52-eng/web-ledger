window.JDZ = window.JDZ || {};

(function (JDZ) {
    const categories = JDZ.categories;
    const dateUtil = JDZ.date;

    const DATE_RE = /(大前天|前天|昨天|昨儿|今天|今日|(\d{4})[-/](\d{1,2})[-/](\d{1,2})|(\d{1,2})月(\d{1,2})[日号]?)/g;
    const AMOUNT_WITH_UNIT_RE = /(?:[¥￥]\s*)?(\d+(?:\.\d{1,2})?)\s*(?:块钱|元|块|¥|￥|rmb|RMB)/g;
    const PLAIN_NUMBER_RE = /\d+(?:\.\d{1,2})?/g;

    function parseDateFragment(text) {
        const result = { date: dateUtil.formatDate(new Date()), replaced: text };
        const match = DATE_RE.exec(text);
        if (!match) return result;
        let date = '';
        if (match[1] === '今天' || match[1] === '今日') date = dateUtil.shiftDate(0);
        else if (match[1] === '昨天' || match[1] === '昨儿') date = dateUtil.shiftDate(-1);
        else if (match[1] === '前天') date = dateUtil.shiftDate(-2);
        else if (match[1] === '大前天') date = dateUtil.shiftDate(-3);
        else if (match[2]) date = match[2] + '-' + dateUtil.pad(Number(match[3])) + '-' + dateUtil.pad(Number(match[4]));
        else if (match[5]) {
            let year = new Date().getFullYear();
            const candidate = year + '-' + dateUtil.pad(Number(match[5])) + '-' + dateUtil.pad(Number(match[6]));
            if (candidate > dateUtil.formatDate(new Date())) year -= 1;
            date = year + '-' + dateUtil.pad(Number(match[5])) + '-' + dateUtil.pad(Number(match[6]));
        }
        if (date) {
            result.date = date;
            result.replaced = text.replace(match[0], ' ');
        }
        DATE_RE.lastIndex = 0;
        return result;
    }

    function extractAmount(text) {
        const matches = [];
        let m;
        AMOUNT_WITH_UNIT_RE.lastIndex = 0;
        while ((m = AMOUNT_WITH_UNIT_RE.exec(text)) !== null) {
            matches.push({ value: Number(m[1]), fragment: m[0], start: m.index });
        }
        if (matches.length > 0) {
            const picked = matches[matches.length - 1];
            return {
                yuan: picked.value,
                replaced: text.slice(0, picked.start) + ' ' + text.slice(picked.start + picked.fragment.length),
                found: true
            };
        }
        PLAIN_NUMBER_RE.lastIndex = 0;
        while ((m = PLAIN_NUMBER_RE.exec(text)) !== null) {
            matches.push({ value: Number(m[0]), fragment: m[0], start: m.index });
        }
        if (matches.length > 0) {
            const picked = matches[matches.length - 1];
            return {
                yuan: picked.value,
                replaced: text.slice(0, picked.start) + ' ' + text.slice(picked.start + picked.fragment.length),
                found: true
            };
        }
        return { yuan: 0, replaced: text, found: false };
    }

    function parse(rawText) {
        const raw = String(rawText || '').trim();
        if (!raw) return null;
        const dateInfo = parseDateFragment(raw);
        const amountInfo = extractAmount(dateInfo.replaced);
        const content = amountInfo.replaced.replace(/[¥￥]/g, ' ').replace(/[，,。！!；;：:\s]+/g, ' ').trim();
        const type = categories.isIncomeText(content) ? 'income' : 'expense';
        const matched = categories.matchCategory(type, content);
        const category = matched ? matched.name : (type === 'income' ? '其他收入' : '其他');
        return {
            raw, type,
            amountCent: Math.round(amountInfo.yuan * 100),
            amountYuan: amountInfo.yuan,
            category,
            icon: categories.getCategory(type, category).icon,
            note: (content || raw).slice(0, 100),
            occurredAt: dateInfo.date,
            amountFound: amountInfo.found,
            categoryMatched: Boolean(matched)
        };
    }

    JDZ.parser = { parse, extractAmount, parseDateFragment };
})(window.JDZ);
