window.JDZ = window.JDZ || {};

(function (JDZ) {
    function pad(n) { return n < 10 ? '0' + n : String(n); }
    function formatDate(date) {
        const d = date instanceof Date ? date : new Date(date);
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }
    function formatMonth(date) {
        const d = date instanceof Date ? date : new Date(date);
        return d.getFullYear() + '-' + pad(d.getMonth() + 1);
    }
    function shiftDate(days) {
        const d = new Date();
        d.setDate(d.getDate() + days);
        return formatDate(d);
    }
    function weekdayLabel(dateStr) {
        const parts = String(dateStr).split('-');
        if (parts.length !== 3) return '';
        const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
    }
    function friendlyDate(dateStr) {
        const today = formatDate(new Date());
        if (dateStr === today) return '今天';
        if (dateStr === shiftDate(-1)) return '昨天';
        const parts = String(dateStr).split('-');
        if (parts.length !== 3) return dateStr;
        return Number(parts[1]) + '月' + Number(parts[2]) + '日 ' + weekdayLabel(dateStr);
    }
    function monthLabel(monthStr) {
        const parts = String(monthStr).split('-');
        return parts.length === 2 ? parts[0] + '年' + Number(parts[1]) + '月' : monthStr;
    }
    function shiftMonth(monthStr, offset) {
        const parts = String(monthStr).split('-');
        return formatMonth(new Date(Number(parts[0]), Number(parts[1]) - 1 + offset, 1));
    }
    function recentMonths(count) {
        const result = [];
        const now = new Date();
        for (let i = count - 1; i >= 0; i--) {
            result.push(formatMonth(new Date(now.getFullYear(), now.getMonth() - i, 1)));
        }
        return result;
    }
    function formatMoney(cent) {
        const value = (Number(cent) || 0) / 100;
        return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0$/, '');
    }
    JDZ.date = {
        pad, formatDate, formatMonth, shiftDate, weekdayLabel,
        friendlyDate, monthLabel, shiftMonth, recentMonths, formatMoney
    };
})(window.JDZ);
