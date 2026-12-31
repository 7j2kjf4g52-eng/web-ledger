(function () {
    const JDZ = window.JDZ;
    const categories = JDZ.categories;
    const dateUtil = JDZ.date;
    const parser = JDZ.parser;
    const store = JDZ.store;
    const EMPTY_EL = {
        textContent: '', innerHTML: '', value: '', checked: false, style: {},
        classList: { add: function () {}, remove: function () {}, toggle: function () {}, contains: function () { return false; } },
        addEventListener: function () {}, focus: function () {}, querySelectorAll: function () { return []; },
        dataset: {}
    };
    const $ = function (id) { return document.getElementById(id) || EMPTY_EL; };

    const state = {
        view: 'quick',
        records: [],
        settings: Object.assign({}, store.DEFAULT_SETTINGS),
        draft: emptyDraft(),
        showEditor: false,
        sheetId: null,
        sheetDraft: emptyDraft(),
        recordsMonth: dateUtil.formatMonth(new Date()),
        statsMonth: dateUtil.formatMonth(new Date()),
        keyword: '',
        typeFilter: 'all',
        visibleCount: 40,
        toastTimer: null
    };

    function emptyDraft() {
        return { type: 'expense', amountText: '', category: '餐饮', note: '', occurredAt: dateUtil.formatDate(new Date()), necessary: false };
    }

    function escapeHtml(value) {
        return String(value === undefined || value === null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function shortDate(dateStr) {
        const parts = String(dateStr || '').split('-');
        if (parts.length !== 3) return String(dateStr || '');
        const year = Number(parts[0]);
        const currentYear = new Date().getFullYear();
        return (year !== currentYear ? year + '年' : '') + Number(parts[1]) + '月' + Number(parts[2]) + '日';
    }

    function showToast(message) {
        const el = $('toast');
        el.textContent = message;
        el.classList.remove('hidden');
        clearTimeout(state.toastTimer);
        state.toastTimer = setTimeout(function () { el.classList.add('hidden'); }, 2400);
    }

    function decorate(record) {
        const cat = categories.getCategory(record.type, record.category);
        const necessary = record.type === 'expense' && (
            record.necessary === true || (record.necessary !== false && categories.isNecessaryText(record.note))
        );
        return Object.assign({}, record, {
            icon: cat.icon,
            color: cat.color,
            sign: record.type === 'income' ? '+' : '-',
            amountText: dateUtil.formatMoney(record.amountCent),
            necessary: Boolean(necessary)
        });
    }

    function calcStreak(records) {
        const days = {};
        records.forEach(function (r) { days[r.occurredAt] = true; });
        const today = dateUtil.formatDate(new Date());
        let cursor = days[today] ? today : dateUtil.shiftDate(-1);
        let count = 0;
        for (let i = 0; i < 400; i++) {
            if (!days[cursor]) break;
            count++;
            const d = new Date(cursor + 'T00:00:00');
            d.setDate(d.getDate() - 1);
            cursor = dateUtil.formatDate(d);
        }
        return count;
    }

    function switchView(name) {
        state.view = name;
        ['quick', 'records', 'stats', 'settings'].forEach(function (key) {
            $('view-' + key).classList.toggle('hidden', key !== name);
        });
        $('hero').classList.toggle('hidden', name !== 'quick');
        document.querySelectorAll('#tabbar .tab').forEach(function (tab) {
            tab.classList.toggle('active', tab.dataset.go === name);
        });
        if (name === 'quick') renderQuick();
        if (name === 'records') renderRecords();
        if (name === 'stats') renderStats();
        if (name === 'settings') renderSettings();
        window.scrollTo(0, 0);
    }

    function refreshAll() {
        return Promise.all([store.getAllRecords(), store.getSettings()]).then(function (results) {
            state.records = results[0].map(decorate);
            state.settings = results[1];
            renderQuick();
            renderRecords();
            renderStats();
            renderSettings();
            checkReminder();
        }).catch(function (err) {
            showToast(err.message || '读取账本失败');
        });
    }

    function monthBudgetInfo(month) {
        const monthRecords = state.records.filter(function (r) {
            return String(r.occurredAt).indexOf(month) === 0;
        });
        let expenseCent = 0, incomeCent = 0, necessaryCent = 0;
        monthRecords.forEach(function (r) {
            if (r.type === 'income') incomeCent += r.amountCent;
            else {
                expenseCent += r.amountCent;
                if (r.necessary) necessaryCent += r.amountCent;
            }
        });
        const byCategory = {};
        monthRecords.forEach(function (r) {
            if (r.type !== 'expense') return;
            const name = r.category || '其他';
            byCategory[name] = (byCategory[name] || 0) + r.amountCent;
        });
        return {
            monthRecords: monthRecords,
            expenseCent: expenseCent,
            incomeCent: incomeCent,
            necessaryCent: necessaryCent,
            budgetExpenseCent: Math.max(0, expenseCent - necessaryCent),
            byCategory: byCategory
        };
    }

    function renderHero() {
        const today = dateUtil.formatDate(new Date());
        const todayList = state.records.filter(function (r) { return r.occurredAt === today; });
        const expense = todayList.reduce(function (sum, r) {
            return r.type === 'expense' ? sum + r.amountCent : sum;
        }, 0);
        $('heroAmount').textContent = dateUtil.formatMoney(expense);
        $('heroSub').textContent = '今日 ' + todayList.length + ' 笔';
        $('heroStreak').textContent = String(calcStreak(state.records));

        const budgetCent = Number(state.settings.budgetCent) || 0;
        const box = $('heroBudget');
        if (budgetCent > 0) {
            const info = monthBudgetInfo(dateUtil.formatMonth(new Date()));
            const over = info.budgetExpenseCent > budgetCent;
            box.classList.remove('hidden');
            $('heroBudgetLabel').textContent = over ? '本月预算已超' : '本月预算还剩';
            $('heroBudgetRemain').textContent = '¥' + dateUtil.formatMoney(Math.abs(budgetCent - info.budgetExpenseCent));
            $('heroBudgetRemain').className = 'hero-budget-remain' + (over ? ' over' : '');
            $('heroBudgetFill').style.width = Math.min(100, Math.round(info.budgetExpenseCent / budgetCent * 100)) + '%';
            $('heroBudgetFill').className = 'hero-budget-fill' + (over ? ' over' : '');
            $('heroBudgetSub').textContent = '预算 ¥' + dateUtil.formatMoney(budgetCent);
        } else {
            box.classList.add('hidden');
        }
    }

    function renderRemind() {
        const bar = $('remindBar');
        if (!state.settings.remindEnabled) {
            bar.classList.add('hidden');
            return;
        }
        const today = dateUtil.formatDate(new Date());
        const hasRecord = state.records.some(function (r) { return r.occurredAt === today; });
        if (hasRecord) {
            bar.classList.add('hidden');
            return;
        }
        const now = new Date();
        const current = now.getHours() * 60 + now.getMinutes();
        const parts = String(state.settings.remindTime || '21:00').split(':');
        const target = Number(parts[0]) * 60 + Number(parts[1] || 0);
        if (current < target) {
            bar.classList.add('hidden');
            return;
        }
        $('remindText').textContent = '今天还没记账，花 3 秒记一笔吧';
        bar.classList.remove('hidden');
    }

    function checkReminder() {
        renderRemind();
        if (!state.settings.remindEnabled) return;
        const today = dateUtil.formatDate(new Date());
        const hasRecord = state.records.some(function (r) { return r.occurredAt === today; });
        if (hasRecord) return;
        const now = new Date();
        const current = now.getHours() * 60 + now.getMinutes();
        const parts = String(state.settings.remindTime || '21:00').split(':');
        const target = Number(parts[0]) * 60 + Number(parts[1] || 0);
        if (current < target) return;
        if (state.settings.lastNotifiedDate === today) return;
        if ('Notification' in window && Notification.permission === 'granted') {
            try {
                new Notification('记得住 · 今日还没记账', {
                    body: '花 3 秒记一笔，别断了连续记账',
                    icon: './assets/icon-192.png'
                });
            } catch (e) {}
            store.saveSettings({ lastNotifiedDate: today }).then(function (next) {
                state.settings = next;
            });
        }
    }

    function renderQuick() {
        renderHero();
        renderRemind();
        const today = dateUtil.formatDate(new Date());
        const todayList = state.records.filter(function (r) { return r.occurredAt === today; });
        const card = $('todayCard');
        if (todayList.length === 0) {
            card.classList.add('hidden');
        } else {
            card.classList.remove('hidden');
            $('todayList').innerHTML = todayList.slice(0, 3).map(function (r) {
                return '<div class="today-item" data-id="' + escapeHtml(r.id) + '">' +
                    '<span class="item-icon">' + escapeHtml(r.icon) + '</span>' +
                    '<div class="item-mid"><span class="item-note">' + escapeHtml(r.note || r.category) +
                    (r.necessary ? '<span class="necessary-badge">必要</span>' : '') + '</span>' +
                    '<span class="item-cat">' + escapeHtml(r.category) + ' · ' + escapeHtml(shortDate(r.occurredAt)) + '</span></div>' +
                    '<span class="item-amount ' + (r.type === 'income' ? 'amount-income' : 'amount-expense') + '">' +
                    escapeHtml(r.sign) + '¥' + escapeHtml(r.amountText) + '</span>' +
                    '<button type="button" class="today-del" data-del-id="' + escapeHtml(r.id) + '" aria-label="删除这笔" title="删除这笔">删除</button></div>';
            }).join('');
        }
    }

    function renderPreview() {
        const parsed = parser.parse($('quickInput').value);
        const hasAmount = parsed && parsed.amountFound && parsed.amountCent > 0;
        $('clearInput').classList.toggle('hidden', !$('quickInput').value);
        if (!hasAmount) {
            $('previewBox').classList.add('hidden');
            $('previewActions').classList.add('hidden');
            $('previewNecessary').classList.add('hidden');
            if (!state.showEditor) $('editorBox').classList.add('hidden');
            return;
        }
        const cat = categories.getCategory(parsed.type, parsed.category);
        const necessary = parsed.type === 'expense' && categories.isNecessaryText(parsed.note);
        state.draft = {
            type: parsed.type,
            amountText: dateUtil.formatMoney(parsed.amountCent),
            category: parsed.category,
            note: parsed.note,
            occurredAt: parsed.occurredAt,
            necessary: necessary
        };
        $('previewNecessary').classList.toggle('hidden', !necessary);
        if (state.showEditor) {
            syncEditorFromDraft();
            return;
        }
        $('previewIcon').textContent = cat.icon;
        $('previewType').textContent = parsed.type === 'income' ? '收入' : '支出';
        $('previewType').classList.toggle('income', parsed.type === 'income');
        $('previewCat').textContent = parsed.category;
        $('previewDate').textContent = dateUtil.friendlyDate(parsed.occurredAt);
        $('previewAmount').textContent = (parsed.type === 'income' ? '+' : '-') + '¥' + dateUtil.formatMoney(parsed.amountCent);
        $('previewAmount').className = 'preview-amount ' + (parsed.type === 'income' ? 'amount-income' : 'amount-expense');
        $('previewBox').classList.remove('hidden');
        $('previewActions').classList.remove('hidden');
        $('editorBox').classList.add('hidden');
    }

    function renderCategoryChips(container, type, selected, onSelect) {
        const list = categories.getCategories(type);
        container.innerHTML = list.map(function (c) {
            return '<span class="cat-chip ' + (c.name === selected ? 'active' : '') + '" data-name="' + escapeHtml(c.name) + '">' +
                escapeHtml(c.icon) + ' ' + escapeHtml(c.name) + '</span>';
        }).join('');
        container.onclick = function (event) {
            const chip = event.target.closest('.cat-chip');
            if (chip) onSelect(chip.dataset.name);
        };
    }

    function syncEditorFromDraft() {
        const d = state.draft;
        $('segExpense').classList.toggle('active', d.type === 'expense');
        $('segIncome').classList.toggle('active', d.type === 'income');
        $('editAmount').value = d.amountText;
        $('editDate').value = d.occurredAt || dateUtil.formatDate(new Date());
        $('editNote').value = d.note;
        $('editNecessary').checked = Boolean(d.necessary);
        renderCategoryChips($('editCategories'), d.type, d.category, function (name) {
            state.draft.category = name;
            syncEditorFromDraft();
        });
    }

    function openQuickEditor() {
        if ($('previewBox').classList.contains('hidden')) return;
        state.showEditor = true;
        $('editorBox').classList.remove('hidden');
        $('previewBox').classList.add('hidden');
        $('previewActions').classList.add('hidden');
        syncEditorFromDraft();
    }

    function closeQuickEditor() {
        state.showEditor = false;
        $('editorBox').classList.add('hidden');
        renderPreview();
    }

    function submitQuick() {
        const d = state.draft;
        const yuan = Number(String(d.amountText || '').replace(/[^\d.]/g, ''));
        if (!yuan || yuan <= 0) {
            showToast('先写个金额吧，如：午饭 28');
            $('quickInput').focus();
            return;
        }
        const amountCent = Math.round(yuan * 100);
        if (amountCent > 100000000) {
            showToast('单笔金额太大了');
            return;
        }
        store.addRecord({
            type: d.type,
            amountCent: amountCent,
            category: d.category,
            note: String(d.note || '').trim() || d.category,
            occurredAt: d.occurredAt || dateUtil.formatDate(new Date()),
            necessary: Boolean(d.necessary)
        }).then(function () {
            $('quickInput').value = '';
            state.draft = emptyDraft();
            state.showEditor = false;
            $('editorBox').classList.add('hidden');
            renderPreview();
            showToast('已记下');
            return refreshAll();
        }).catch(function (err) {
            showToast(err.message || '保存失败');
        });
    }

    function groupRecords(list) {
        const groups = [];
        let current = null;
        list.forEach(function (r) {
            if (!current || current.date !== r.occurredAt) {
                current = {
                    date: r.occurredAt,
                    dateLabel: shortDate(r.occurredAt),
                    expenseCent: 0, incomeCent: 0, items: []
                };
                groups.push(current);
            }
            current.items.push(r);
            if (r.type === 'income') current.incomeCent += r.amountCent;
            else current.expenseCent += r.amountCent;
        });
        groups.forEach(function (g) {
            g.expenseText = dateUtil.formatMoney(g.expenseCent);
            g.incomeText = dateUtil.formatMoney(g.incomeCent);
        });
        return groups;
    }

    function renderRecords() {
        const keyword = state.keyword.trim().toLowerCase();
        $('recordsMonthLabel').textContent = keyword ? '搜索结果' : dateUtil.monthLabel(state.recordsMonth);
        $('recordsSummary').classList.toggle('hidden', Boolean(keyword));
        const monthRecords = state.records.filter(function (r) {
            return String(r.occurredAt).indexOf(state.recordsMonth) === 0;
        });
        let expenseCent = 0, incomeCent = 0;
        monthRecords.forEach(function (r) {
            if (r.type === 'income') incomeCent += r.amountCent;
            else expenseCent += r.amountCent;
        });
        $('sumExpense').textContent = '¥' + dateUtil.formatMoney(expenseCent);
        $('sumIncome').textContent = '¥' + dateUtil.formatMoney(incomeCent);
        $('sumBalance').textContent = '¥' + dateUtil.formatMoney(incomeCent - expenseCent);

        let filtered = keyword
            ? state.records.filter(function (r) { return (r.note + ' ' + r.category).toLowerCase().indexOf(keyword) >= 0; })
            : monthRecords;
        if (state.typeFilter !== 'all') {
            filtered = filtered.filter(function (r) { return r.type === state.typeFilter; });
        }
        const visible = filtered.slice(0, state.visibleCount);
        $('loadMoreWrap').classList.toggle('hidden', filtered.length <= state.visibleCount);

        if (visible.length === 0) {
            $('recordsGroups').innerHTML = '<div class="empty-box"><span class="empty-icon">📒</span>' +
                '<span>' + (keyword ? '没找到相关账目' : '这个月还没有账目') + '</span>' +
                '<span class="empty-hint">' + (keyword ? '换个关键词试试' : '回「记一笔」花 3 秒记第一笔吧') + '</span></div>';
            return;
        }
        $('recordsGroups').innerHTML = groupRecords(visible).map(function (g) {
            const body = g.items.map(function (r) {
                return '<div class="record-row" data-id="' + escapeHtml(r.id) + '">' +
                    '<span class="row-icon">' + escapeHtml(r.icon) + '</span>' +
                    '<div class="row-mid"><span class="row-note">' + escapeHtml(r.note || r.category) +
                    (r.necessary ? '<span class="necessary-badge">必要</span>' : '') + '</span>' +
                    '<span class="row-cat">' + escapeHtml(r.category) + ' · ' + escapeHtml(shortDate(r.occurredAt)) + '</span></div>' +
                    '<span class="row-amount ' + (r.type === 'income' ? 'income-text' : 'expense-text') + '">' +
                    escapeHtml(r.sign) + '¥' + escapeHtml(r.amountText) + '</span></div>';
            }).join('');
            return '<div class="group"><div class="group-head"><span class="group-date">' + escapeHtml(g.dateLabel) + '</span>' +
                '<span class="group-sub">支出 ¥' + escapeHtml(g.expenseText) +
                (g.incomeCent > 0 ? ' · 收入 ¥' + escapeHtml(g.incomeText) : '') + '</span></div>' +
                '<div class="group-body">' + body + '</div></div>';
        }).join('');
    }

    function renderStats() {
        const month = state.statsMonth;
        $('statsMonthLabel').textContent = dateUtil.monthLabel(month);
        const monthRecords = state.records.filter(function (r) {
            return String(r.occurredAt).indexOf(month) === 0;
        });
        let expenseCent = 0, incomeCent = 0, necessaryCent = 0, necessaryCount = 0;
        const byCategory = {};
        monthRecords.forEach(function (r) {
            if (r.type === 'income') incomeCent += r.amountCent;
            else {
                expenseCent += r.amountCent;
                if (r.necessary) { necessaryCent += r.amountCent; necessaryCount++; }
                const name = r.category || '其他';
                byCategory[name] = (byCategory[name] || 0) + r.amountCent;
            }
        });
        const budgetExpenseCent = Math.max(0, expenseCent - necessaryCent);
        $('statsExpense').textContent = '¥' + dateUtil.formatMoney(expenseCent);
        $('statsIncome').textContent = '¥' + dateUtil.formatMoney(incomeCent);
        $('statsBalance').textContent = '¥' + dateUtil.formatMoney(incomeCent - expenseCent);

        const budgetCent = Number(state.settings.budgetCent) || 0;
        const budgetBox = $('budgetBox');
        if (budgetCent > 0) {
            budgetBox.classList.remove('hidden');
            const over = budgetExpenseCent > budgetCent;
            $('budgetTitle').textContent = '本月预算 ¥' + dateUtil.formatMoney(budgetCent) +
                ' · 计入 ¥' + dateUtil.formatMoney(budgetExpenseCent);
            $('budgetTip').textContent = over
                ? '已超出 ¥' + dateUtil.formatMoney(budgetExpenseCent - budgetCent)
                : '还剩 ¥' + dateUtil.formatMoney(budgetCent - budgetExpenseCent);
            $('budgetTip').className = over ? 'over-text' : '';
            $('budgetFill').style.width = Math.min(100, Math.round(budgetExpenseCent / budgetCent * 100)) + '%';
            $('budgetFill').className = 'budget-fill' + (over ? ' over' : '');
            const sub = $('budgetNecessaryTip');
            if (necessaryCent > 0) {
                sub.textContent = '已剔除必要支出 ¥' + dateUtil.formatMoney(necessaryCent) + '（' + necessaryCount + ' 笔）';
                sub.classList.remove('hidden');
            } else {
                sub.classList.add('hidden');
            }
        } else {
            budgetBox.classList.add('hidden');
        }

        const list = Object.keys(byCategory).map(function (name) {
            const cat = categories.getCategory('expense', name);
            return {
                name: name, icon: cat.icon, color: cat.color, cent: byCategory[name],
                amountText: dateUtil.formatMoney(byCategory[name]),
                percent: expenseCent > 0 ? Math.round(byCategory[name] / expenseCent * 100) : 0
            };
        }).sort(function (a, b) { return b.cent - a.cent; });
        $('categoryCount').textContent = list.length ? '共 ' + list.length + ' 类' : '';
        $('categoryRank').innerHTML = list.length ? list.map(function (c) {
            return '<div class="rank-item"><div class="rank-top">' +
                '<span class="rank-icon">' + escapeHtml(c.icon) + '</span>' +
                '<span class="rank-name">' + escapeHtml(c.name) + '</span>' +
                '<span class="rank-pct">' + c.percent + '%</span>' +
                '<span class="rank-amount">¥' + escapeHtml(c.amountText) + '</span></div>' +
                '<div class="rank-track"><div class="rank-fill" style="width:' + c.percent + '%;background:' + escapeHtml(c.color) + '"></div></div></div>';
        }).join('') : '<div class="empty-box" style="margin:0"><span class="empty-icon">📊</span><span>这个月还没有支出</span></div>';

        const months = dateUtil.recentMonths(6);
        const expenseByMonth = {};
        state.records.forEach(function (r) {
            if (r.type !== 'expense') return;
            const m = String(r.occurredAt).slice(0, 7);
            expenseByMonth[m] = (expenseByMonth[m] || 0) + r.amountCent;
        });
        const cents = months.map(function (m) { return expenseByMonth[m] || 0; });
        const max = Math.max.apply(null, cents.concat([1]));
        $('trendChart').innerHTML = months.map(function (m, i) {
            const h = Math.max(4, Math.round(cents[i] / max * 100));
            return '<div class="trend-col"><span class="trend-val">' + dateUtil.formatMoney(cents[i]) + '</span>' +
                '<div class="trend-track"><div class="trend-bar" style="height:' + h + '%"></div></div>' +
                '<span class="trend-label">' + Number(m.slice(5, 7)) + '月</span></div>';
        }).join('');
    }

    function renderSettings() {
        const s = state.settings;
        $('remindEnabled').checked = Boolean(s.remindEnabled);
        $('remindTime').value = s.remindTime || '21:00';
        $('budgetInput').value = s.budgetCent ? dateUtil.formatMoney(s.budgetCent) : '';
        renderRecurringList();
    }

    function renderRecurringList() {
        const select = $('recurringCategory');
        if (!select.options.length) {
            select.innerHTML = categories.getCategories('expense').map(function (c) {
                return '<option value="' + escapeHtml(c.name) + '">' + escapeHtml(c.icon + ' ' + c.name) + '</option>';
            }).join('');
        }
        return store.getAllRecurring().then(function (list) {
            const container = $('recurringList');
            if (!list.length) {
                container.innerHTML = '<div class="setting-sub">还没有固定支出，可在下方添加</div>';
                return;
            }
            container.innerHTML = list.map(function (item) {
                const cat = categories.getCategory('expense', item.category);
                const freqText = item.frequency === 'weekly'
                    ? '每周' + ['', '一', '二', '三', '四', '五', '六', '日'][Number(item.dayOfWeek) || 1]
                    : '每月 ' + escapeHtml(item.dayOfMonth) + ' 号';
                return '<div class="recurring-item" data-id="' + escapeHtml(item.id) + '">' +
                    '<span class="item-icon">' + escapeHtml(cat.icon) + '</span>' +
                    '<div class="recurring-main"><span class="recurring-name">' + escapeHtml(item.note) +
                    (item.necessary ? '<span class="necessary-badge">必要</span>' : '') + '</span>' +
                    '<span class="recurring-sub">' + freqText + ' · ' + escapeHtml(item.category) + '</span></div>' +
                    '<span class="recurring-amount expense-text">-¥' + escapeHtml(dateUtil.formatMoney(item.amountCent)) + '</span>' +
                    '<button type="button" class="recurring-del" data-del-id="' + escapeHtml(item.id) + '">删除</button></div>';
            }).join('');
        }).catch(function (err) { showToast(err.message || '读取固定支出失败'); });
    }

    function addRecurring() {
        const note = String($('recurringNote').value || '').trim();
        const yuan = Number($('recurringAmount').value);
        const frequency = $('recurringFrequency').value === 'weekly' ? 'weekly' : 'monthly';
        const day = Number($('recurringDay').value);
        const weekday = Number($('recurringWeekday').value);
        if (!note) { showToast('请填写固定支出名称'); $('recurringNote').focus(); return; }
        if (!yuan || yuan <= 0) { showToast('请填写大于 0 的金额'); $('recurringAmount').focus(); return; }
        if (frequency === 'monthly' && (!day || day < 1 || day > 31)) {
            showToast('日期请填 1～31 号'); $('recurringDay').focus(); return;
        }
        store.addRecurring({
            note: note,
            amountCent: Math.round(yuan * 100),
            frequency: frequency,
            dayOfMonth: day,
            dayOfWeek: weekday,
            category: $('recurringCategory').value || '其他',
            necessary: $('recurringNecessary').checked
        }).then(function () {
            $('recurringNote').value = '';
            $('recurringAmount').value = '';
            $('recurringDay').value = '';
            $('recurringNecessary').checked = false;
            showToast('已添加，到日期会自动记账');
            return renderRecurringList();
        }).then(function () {
            return store.generateDueRecurring();
        }).then(function (count) {
            if (count > 0) {
                showToast('已自动补记 ' + count + ' 笔固定支出');
                return refreshAll();
            }
        }).catch(function (err) { showToast(err.message || '添加失败'); });
    }

    function syncSheetFromDraft() {
        const d = state.sheetDraft;
        $('sheetExpense').classList.toggle('active', d.type === 'expense');
        $('sheetIncome').classList.toggle('active', d.type === 'income');
        $('sheetAmount').value = d.amountText;
        $('sheetDate').value = d.occurredAt;
        $('sheetNote').value = d.note;
        $('sheetNecessary').checked = Boolean(d.necessary);
        renderCategoryChips($('sheetCategories'), d.type, d.category, function (name) {
            state.sheetDraft.category = name;
            syncSheetFromDraft();
        });
    }

    function openSheet(id) {
        const record = state.records.find(function (r) { return r.id === id; });
        if (!record) return;
        state.sheetId = id;
        state.sheetDraft = {
            type: record.type,
            amountText: dateUtil.formatMoney(record.amountCent),
            category: record.category,
            note: record.note,
            occurredAt: record.occurredAt,
            necessary: Boolean(record.necessary)
        };
        syncSheetFromDraft();
        $('editModalMask').classList.remove('hidden');
        $('editSheet').classList.remove('hidden');
    }

    function closeSheet() {
        $('editModalMask').classList.add('hidden');
        $('editSheet').classList.add('hidden');
        state.sheetId = null;
    }

    function saveSheet() {
        if (!state.sheetId) return;
        const d = state.sheetDraft;
        const yuan = Number(String(d.amountText || '').replace(/[^\d.]/g, ''));
        if (!yuan || yuan <= 0) { showToast('金额要大于 0'); return; }
        store.updateRecord(state.sheetId, {
            type: d.type,
            amountCent: Math.round(yuan * 100),
            category: d.category,
            note: String(d.note || '').trim() || d.category,
            occurredAt: d.occurredAt,
            necessary: Boolean(d.necessary)
        }).then(function () {
            closeSheet();
            showToast('已保存');
            return refreshAll();
        }).catch(function (err) { showToast(err.message || '保存失败'); });
    }

    function deleteRecordById(id) {
        if (!id) return;
        if (!window.confirm('删除这笔账？删除后无法恢复。')) return;
        store.removeRecord(id).then(function () {
            if (state.sheetId === id) closeSheet();
            showToast('已删除');
            return refreshAll();
        }).catch(function (err) { showToast(err.message || '删除失败'); });
    }

    function deleteSheet() {
        if (!state.sheetId) return;
        deleteRecordById(state.sheetId);
    }

    function bindEvents() {
        document.querySelectorAll('[data-go]').forEach(function (el) {
            el.addEventListener('click', function () { switchView(el.dataset.go); });
        });

        $('quickInput').addEventListener('input', renderPreview);
        $('quickInput').addEventListener('keydown', function (e) {
            if (e.key === 'Enter') submitQuick();
        });
        $('clearInput').addEventListener('click', function () {
            $('quickInput').value = '';
            state.showEditor = false;
            $('editorBox').classList.add('hidden');
            renderPreview();
            $('quickInput').focus();
        });
        $('submitBtn').addEventListener('click', submitQuick);
        $('openEditor').addEventListener('click', openQuickEditor);
        $('closeEditor').addEventListener('click', closeQuickEditor);
        $('todayList').addEventListener('click', function (e) {
            const delBtn = e.target.closest('.today-del');
            if (delBtn) { deleteRecordById(delBtn.dataset.delId); return; }
            const row = e.target.closest('.today-item');
            if (row) openSheet(row.dataset.id);
        });

        $('segExpense').addEventListener('click', function () {
            state.draft.type = 'expense';
            const list = categories.getCategories('expense');
            if (list.map(function (c) { return c.name; }).indexOf(state.draft.category) < 0) state.draft.category = list[0].name;
            syncEditorFromDraft();
        });
        $('segIncome').addEventListener('click', function () {
            state.draft.type = 'income';
            const list = categories.getCategories('income');
            if (list.map(function (c) { return c.name; }).indexOf(state.draft.category) < 0) state.draft.category = list[0].name;
            syncEditorFromDraft();
        });
        $('editAmount').addEventListener('input', function (e) { state.draft.amountText = e.target.value; });
        $('editDate').addEventListener('change', function (e) { state.draft.occurredAt = e.target.value; });
        $('editNote').addEventListener('input', function (e) { state.draft.note = e.target.value; });
        $('editNecessary').addEventListener('change', function (e) { state.draft.necessary = e.target.checked; });

        $('quickTags').innerHTML = ['早饭', '午饭', '外卖', '打车', '买菜', '咖啡', '房租', '工资']
            .map(function (t) { return '<span class="tag" data-tag="' + t + '">' + t + '</span>'; }).join('');
        $('quickTags').addEventListener('click', function (e) {
            const tag = e.target.closest('.tag');
            if (!tag) return;
            $('quickInput').value = tag.dataset.tag + ' ';
            state.showEditor = false;
            state.draft = emptyDraft();
            renderPreview();
            $('quickInput').focus();
        });
        $('remindBar').addEventListener('click', function () {
            switchView('quick');
            $('quickInput').focus();
        });

        $('prevMonth').addEventListener('click', function () {
            state.recordsMonth = dateUtil.shiftMonth(state.recordsMonth, -1);
            state.keyword = '';
            $('searchInput').value = '';
            $('clearSearch').classList.add('hidden');
            state.visibleCount = 40;
            renderRecords();
        });
        $('nextMonth').addEventListener('click', function () {
            state.recordsMonth = dateUtil.shiftMonth(state.recordsMonth, 1);
            state.keyword = '';
            $('searchInput').value = '';
            $('clearSearch').classList.add('hidden');
            state.visibleCount = 40;
            renderRecords();
        });
        $('searchInput').addEventListener('input', function (e) {
            state.keyword = e.target.value;
            $('clearSearch').classList.toggle('hidden', !state.keyword);
            state.visibleCount = 40;
            renderRecords();
        });
        $('clearSearch').addEventListener('click', function () {
            state.keyword = '';
            $('searchInput').value = '';
            $('clearSearch').classList.add('hidden');
            renderRecords();
        });
        $('typeTabs').addEventListener('click', function (e) {
            const tab = e.target.closest('.type-tab');
            if (!tab) return;
            state.typeFilter = tab.dataset.type;
            $('typeTabs').querySelectorAll('.type-tab').forEach(function (t) {
                t.classList.toggle('active', t === tab);
            });
            renderRecords();
        });
        $('recordsGroups').addEventListener('click', function (e) {
            const row = e.target.closest('.record-row');
            if (row) openSheet(row.dataset.id);
        });
        $('loadMoreBtn').addEventListener('click', function () {
            state.visibleCount += 40;
            renderRecords();
        });

        $('statsPrevMonth').addEventListener('click', function () {
            state.statsMonth = dateUtil.shiftMonth(state.statsMonth, -1);
            renderStats();
        });
        $('statsNextMonth').addEventListener('click', function () {
            state.statsMonth = dateUtil.shiftMonth(state.statsMonth, 1);
            renderStats();
        });

        $('remindEnabled').addEventListener('change', function (e) {
            store.saveSettings({ remindEnabled: e.target.checked }).then(function (next) {
                state.settings = next;
                checkReminder();
                showToast(e.target.checked ? '已开启未记账提醒' : '已关闭提醒');
            });
        });
        $('remindTime').addEventListener('change', function (e) {
            store.saveSettings({ remindTime: e.target.value }).then(function (next) {
                state.settings = next;
                checkReminder();
            });
        });
        $('saveSettingsBtn').addEventListener('click', function () {
            const yuan = Number($('budgetInput').value) || 0;
            store.saveSettings({
                budgetCent: Math.round(yuan * 100),
                remindEnabled: $('remindEnabled').checked,
                remindTime: $('remindTime').value || '21:00'
            }).then(function (next) {
                state.settings = next;
                renderHero();
                renderStats();
                checkReminder();
                showToast('设置已保存');
            });
        });
        $('addRecurringBtn').addEventListener('click', addRecurring);
        $('recurringFrequency').addEventListener('change', function (e) {
            const weekly = e.target.value === 'weekly';
            $('recurringDay').classList.toggle('hidden', weekly);
            $('recurringWeekday').classList.toggle('hidden', !weekly);
        });
        $('recurringList').addEventListener('click', function (e) {
            const btn = e.target.closest('.recurring-del');
            if (!btn) return;
            if (!window.confirm('删除这条固定支出设置？已生成的账目会保留。')) return;
            store.removeRecurring(btn.dataset.delId).then(function () {
                showToast('已删除固定支出');
                return renderRecurringList();
            }).catch(function (err) { showToast(err.message || '删除失败'); });
        });
        $('enableNotifyBtn').addEventListener('click', function () {
            if (!('Notification' in window)) { showToast('当前浏览器不支持桌面通知'); return; }
            Notification.requestPermission().then(function (perm) {
                if (perm === 'granted') {
                    store.saveSettings({ remindEnabled: true }).then(function (next) {
                        state.settings = next;
                        renderSettings();
                        showToast('通知已开启，到点会提醒你');
                    });
                    try { new Notification('记得住 · 提醒已开启', { body: '到点没记账时我会提醒你', icon: './assets/icon-192.png' }); } catch (e) {}
                } else {
                    showToast('未授权通知，仍会显示页面内提醒');
                }
            });
        });

        $('exportJsonBtn').addEventListener('click', function () {
            store.exportBackup().then(function (data) {
                const name = '记得住备份_' + dateUtil.formatDate(new Date()) + '.json';
                store.downloadText(JSON.stringify(data, null, 2), name, 'application/json;charset=utf-8');
                showToast('备份已下载，请妥善保存');
            }).catch(function (err) { showToast(err.message || '导出失败'); });
        });
        $('importJsonBtn').addEventListener('click', function () { $('importFile').click(); });
        $('importFile').addEventListener('change', function (e) {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = function () {
                try {
                    const data = JSON.parse(String(reader.result));
                    store.importBackup(data).then(function (count) {
                        showToast('已恢复 ' + count + ' 笔账目');
                        return refreshAll();
                    }).catch(function (err) { showToast(err.message || '导入失败'); });
                } catch (err) {
                    showToast('文件不是有效的备份');
                }
            };
            reader.readAsText(file, 'utf-8');
            e.target.value = '';
        });
        $('exportCsvBtn').addEventListener('click', function () {
            store.getAllRecords().then(function (records) {
                if (!records.length) { showToast('还没有账目可以导出'); return; }
                const name = '记得住账本_' + dateUtil.formatDate(new Date()) + '.csv';
                store.downloadText(store.buildCsv(records), name, 'text/csv;charset=utf-8');
                showToast('表格已下载');
            });
        });
        $('restoreSnapshotBtn').addEventListener('click', function () {
            if (!window.confirm('用本机自动备份覆盖当前账目？建议先导出一份备份。')) return;
            store.restoreFromSnapshot().then(function (count) {
                showToast('已恢复 ' + count + ' 笔账目');
                return refreshAll();
            }).catch(function (err) { showToast(err.message || '恢复失败'); });
        });

        $('closeSheet').addEventListener('click', closeSheet);
        $('editModalMask').addEventListener('click', closeSheet);
        $('saveRecordBtn').addEventListener('click', saveSheet);
        $('deleteRecordBtn').addEventListener('click', deleteSheet);
        $('sheetExpense').addEventListener('click', function () {
            state.sheetDraft.type = 'expense';
            const list = categories.getCategories('expense');
            if (list.map(function (c) { return c.name; }).indexOf(state.sheetDraft.category) < 0) state.sheetDraft.category = list[0].name;
            syncSheetFromDraft();
        });
        $('sheetIncome').addEventListener('click', function () {
            state.sheetDraft.type = 'income';
            const list = categories.getCategories('income');
            if (list.map(function (c) { return c.name; }).indexOf(state.sheetDraft.category) < 0) state.sheetDraft.category = list[0].name;
            syncSheetFromDraft();
        });
        $('sheetAmount').addEventListener('input', function (e) { state.sheetDraft.amountText = e.target.value; });
        $('sheetDate').addEventListener('change', function (e) { state.sheetDraft.occurredAt = e.target.value; });
        $('sheetNote').addEventListener('input', function (e) { state.sheetDraft.note = e.target.value; });
        $('sheetNecessary').addEventListener('change', function (e) { state.sheetDraft.necessary = e.target.checked; });
    }

    function start() {
        // 禁止双指缩放页面（配合 viewport 固定缩放）
        document.addEventListener('gesturestart', function (e) { e.preventDefault(); }, { passive: false });
        bindEvents();
        store.init().then(function (result) {
            if (result && result.restored) showToast('已从本机自动备份恢复 ' + result.restored + ' 笔账目');
            else if (result && result.fallback) showToast('账本暂不可用，正使用本机备份显示');
            return refreshAll();
        }).then(function () {
            return store.generateDueRecurring();
        }).then(function (count) {
            if (count > 0) {
                showToast('已自动记下 ' + count + ' 笔固定支出');
                return refreshAll();
            }
        }).then(function () {
            setInterval(checkReminder, 60000);
            if ('serviceWorker' in navigator && location.protocol !== 'file:') {
                navigator.serviceWorker.register('./sw.js?v=7').catch(function () {});
            }
        }).catch(function (err) {
            showToast(err.message || '初始化失败');
        });
    }

    start();
})();
