window.JDZ = window.JDZ || {};

(function (JDZ) {
    const DB_NAME = 'jidezhu_ledger_db';
    const DB_VERSION = 2;
    const DEFAULT_SETTINGS = {
        budgetCent: 0,
        remindEnabled: false,
        remindTime: '21:00',
        lastNotifiedDate: ''
    };
    let dbPromise = null;
    const SNAPSHOT_KEY = 'jidezhu_snapshot_v1';

    function openDB() {
        if (dbPromise) return dbPromise;
        dbPromise = new Promise(function (resolve, reject) {
            if (!window.indexedDB) {
                reject(new Error('当前浏览器不支持本地数据库'));
                return;
            }
            const request = indexedDB.open(DB_NAME, DB_VERSION);
            request.onupgradeneeded = function () {
                const db = request.result;
                if (!db.objectStoreNames.contains('records')) {
                    const store = db.createObjectStore('records', { keyPath: 'id' });
                    store.createIndex('occurredAt', 'occurredAt', { unique: false });
                    store.createIndex('createdAt', 'createdAt', { unique: false });
                }
                if (!db.objectStoreNames.contains('settings')) {
                    db.createObjectStore('settings', { keyPath: 'key' });
                }
                if (!db.objectStoreNames.contains('recurring')) {
                    const store = db.createObjectStore('recurring', { keyPath: 'id' });
                    store.createIndex('dayOfMonth', 'dayOfMonth', { unique: false });
                }
            };
            request.onsuccess = function () { resolve(request.result); };
            request.onerror = function () { reject(request.error || new Error('打开本地账本失败')); };
            request.onblocked = function () {
                reject(new Error('账本升级被其他打开的页面占用，请关闭所有记账本页面后重试'));
            };
        });
        return dbPromise;
    }

    function run(storeName, mode, action) {
        return openDB().then(function (db) {
            return new Promise(function (resolve, reject) {
                const tx = db.transaction(storeName, mode);
                const store = tx.objectStore(storeName);
                let result;
                try {
                    result = action(store);
                } catch (err) {
                    reject(err);
                    return;
                }
                tx.oncomplete = function () {
                    if (mode === 'readwrite') saveSnapshot();
                    resolve(result && result.result !== undefined ? result.result : result);
                };
                tx.onerror = function () { reject(tx.error || new Error('本地账本操作失败')); };
                tx.onabort = function () { reject(tx.error || new Error('本地账本操作被中断')); };
            });
        });
    }

    function sortRecords(list) {
        return (list || []).sort(function (a, b) {
            if (a.occurredAt !== b.occurredAt) return String(b.occurredAt).localeCompare(String(a.occurredAt));
            return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
        });
    }

    function makeId() {
        return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    }

    function readSnapshot() {
        try {
            const raw = window.localStorage && window.localStorage.getItem(SNAPSHOT_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch (e) { return null; }
    }

    function saveSnapshot() {
        if (!window.localStorage) return Promise.resolve();
        return Promise.all([
            run('records', 'readonly', function (s) { return s.getAll(); }),
            run('settings', 'readonly', function (s) { return s.get('profile'); }),
            run('recurring', 'readonly', function (s) { return s.getAll(); })
        ]).then(function (res) {
            try {
                window.localStorage.setItem(SNAPSHOT_KEY, JSON.stringify({
                    savedAt: new Date().toISOString(),
                    records: res[0] || [],
                    settings: (res[1] && res[1].value) || {},
                    recurring: res[2] || []
                }));
            } catch (e) {}
        }).catch(function () {});
    }

    function restoreSnapshot(snap) {
        if (!snap || !Array.isArray(snap.records)) return Promise.resolve(0);
        return openDB().then(function (db) {
            return new Promise(function (resolve, reject) {
                const tx = db.transaction(['records', 'settings', 'recurring'], 'readwrite');
                const records = tx.objectStore('records');
                const settings = tx.objectStore('settings');
                const recurring = tx.objectStore('recurring');
                snap.records.forEach(function (r) { if (r && r.id) records.put(r); });
                if (snap.settings) settings.put({ key: 'profile', value: Object.assign({}, DEFAULT_SETTINGS, snap.settings) });
                if (Array.isArray(snap.recurring)) snap.recurring.forEach(function (i) { if (i && i.id) recurring.put(i); });
                tx.oncomplete = function () { resolve(snap.records.length); };
                tx.onerror = function () { reject(tx.error || new Error('恢复失败')); };
            });
        });
    }

    function init() {
        return openDB().then(function () {
            return getAllRecords().then(function (records) {
                const snap = readSnapshot();
                if (!records.length && snap && snap.records && snap.records.length) {
                    return restoreSnapshot(snap).then(function (count) { return { restored: count }; });
                }
                return saveSnapshot().then(function () { return { restored: 0 }; });
            });
        }).catch(function (err) {
            const snap = readSnapshot();
            if (snap && snap.records && snap.records.length) return { restored: 0, fallback: true };
            throw err;
        });
    }

    function getAllRecords() {
        return run('records', 'readonly', function (store) { return store.getAll(); })
            .then(sortRecords)
            .catch(function (err) {
                const snap = readSnapshot();
                if (snap && Array.isArray(snap.records)) return sortRecords(snap.records);
                throw err;
            });
    }

    function addRecord(payload) {
        const now = new Date().toISOString();
        const doc = {
            id: makeId(),
            type: payload.type === 'income' ? 'income' : 'expense',
            amountCent: Math.round(Number(payload.amountCent)),
            category: String(payload.category || '其他').slice(0, 20),
            note: String(payload.note || '').slice(0, 100),
            necessary: payload.necessary === true,
            occurredAt: String(payload.occurredAt || ''),
            createdAt: now,
            updatedAt: now
        };
        if (payload.recurringId) doc.recurringId = String(payload.recurringId);
        if (!doc.occurredAt || !doc.amountCent || doc.amountCent <= 0) {
            return Promise.reject(new Error('金额或日期不合法'));
        }
        return run('records', 'readwrite', function (store) { return store.put(doc); }).then(function () { return doc; });
    }

    function updateRecord(id, patch) {
        return run('records', 'readwrite', function (store) {
            return new Promise(function (resolve, reject) {
                const get = store.get(id);
                get.onsuccess = function () {
                    const doc = get.result;
                    if (!doc) { reject(new Error('这条账目已不存在')); return; }
                    Object.keys(patch).forEach(function (key) {
                        if (key !== 'id' && key !== 'createdAt') doc[key] = patch[key];
                    });
                    doc.updatedAt = new Date().toISOString();
                    const put = store.put(doc);
                    put.onsuccess = function () { resolve(doc); };
                };
                get.onerror = function () { reject(get.error); };
            });
        });
    }

    function removeRecord(id) {
        return run('records', 'readwrite', function (store) { return store.delete(id); }).then(function () { return true; });
    }

    function getAllRecurring() {
        return run('recurring', 'readonly', function (store) { return store.getAll(); }).then(function (list) {
            return (list || []).sort(function (a, b) {
                return Number(a.dayOfMonth) - Number(b.dayOfMonth) || String(a.createdAt).localeCompare(String(b.createdAt));
            });
        }).catch(function (err) {
            const snap = readSnapshot();
            if (snap && Array.isArray(snap.recurring)) return snap.recurring;
            throw err;
        });
    }

    function addRecurring(payload) {
        const now = new Date().toISOString();
        const frequency = payload.frequency === 'weekly' ? 'weekly' : 'monthly';
        const day = Math.min(31, Math.max(1, Math.round(Number(payload.dayOfMonth))));
        const weekday = Math.min(7, Math.max(1, Math.round(Number(payload.dayOfWeek))));
        const amountCent = Math.round(Number(payload.amountCent));
        const note = String(payload.note || '').trim().slice(0, 100);
        if (!note || !amountCent || amountCent <= 0) {
            return Promise.reject(new Error('请填写固定支出名称和金额'));
        }
        const doc = {
            id: makeId(),
            note: note,
            amountCent: amountCent,
            category: String(payload.category || '其他').slice(0, 20),
            frequency: frequency,
            dayOfMonth: day,
            dayOfWeek: weekday,
            necessary: payload.necessary === true,
            createdAt: now,
            lastGeneratedKey: '',
            lastGeneratedMonth: ''
        };
        return run('recurring', 'readwrite', function (store) { return store.put(doc); }).then(function () { return doc; });
    }

    function updateRecurring(id, patch) {
        return run('recurring', 'readwrite', function (store) {
            return new Promise(function (resolve, reject) {
                const get = store.get(id);
                get.onsuccess = function () {
                    const doc = get.result;
                    if (!doc) { reject(new Error('这条固定支出已不存在')); return; }
                    Object.keys(patch).forEach(function (key) {
                        if (key !== 'id' && key !== 'createdAt') doc[key] = patch[key];
                    });
                    store.put(doc);
                    resolve(doc);
                };
                get.onerror = function () { reject(get.error); };
            });
        });
    }

    function removeRecurring(id) {
        return run('recurring', 'readwrite', function (store) { return store.delete(id); }).then(function () { return true; });
    }

    function generateDueRecurring(todayStr) {
        const today = todayStr || JDZ.date.formatDate(new Date());
        const month = String(today).slice(0, 7);
        const year = Number(month.slice(0, 4));
        const mon = Number(month.slice(5, 7));
        const dayToday = Number(String(today).slice(8, 10));
        const lastDay = new Date(year, mon, 0).getDate();
        const base = new Date(year, mon - 1, dayToday);
        const monday = new Date(year, mon - 1, dayToday - ((base.getDay() + 6) % 7));
        return Promise.all([getAllRecurring(), getAllRecords()]).then(function (results) {
            const items = results[0];
            const existing = results[1];
            const created = [];
            const updates = [];
            items.forEach(function (item) {
                let dueDate, key;
                if (item.frequency === 'weekly') {
                    const wd = Math.min(7, Math.max(1, Number(item.dayOfWeek) || 1));
                    dueDate = JDZ.date.formatDate(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + wd - 1));
                    key = dueDate;
                } else {
                    const dueDay = Math.min(Number(item.dayOfMonth) || 1, lastDay);
                    dueDate = month + '-' + JDZ.date.pad(dueDay);
                    key = month;
                }
                const lastKey = item.lastGeneratedKey || item.lastGeneratedMonth || '';
                if (lastKey === key) return;
                if (today < dueDate) return;
                const dup = existing.some(function (r) { return r.recurringId === item.id && r.occurredAt === dueDate; })
                    || created.some(function (r) { return r.recurringId === item.id && r.occurredAt === dueDate; });
                if (!dup) {
                    created.push({
                        type: 'expense',
                        amountCent: item.amountCent,
                        category: item.category,
                        note: item.note,
                        occurredAt: dueDate,
                        necessary: Boolean(item.necessary),
                        recurringId: item.id
                    });
                }
                updates.push({ id: item.id, key: key });
            });
            let chain = Promise.resolve();
            created.forEach(function (payload) {
                chain = chain.then(function () { return addRecord(payload); });
            });
            return chain.then(function () {
                let chain2 = Promise.resolve();
                updates.forEach(function (u) {
                    chain2 = chain2.then(function () {
                        return updateRecurring(u.id, { lastGeneratedKey: u.key, lastGeneratedMonth: u.key });
                    });
                });
                return chain2.then(function () { return created.length; });
            });
        });
    }

    function getSettings() {
        return run('settings', 'readonly', function (store) { return store.get('profile'); }).then(function (row) {
            return Object.assign({}, DEFAULT_SETTINGS, (row && row.value) || {});
        }).catch(function (err) {
            const snap = readSnapshot();
            if (snap && snap.settings) return Object.assign({}, DEFAULT_SETTINGS, snap.settings);
            throw err;
        });
    }

    function saveSettings(patch) {
        return getSettings().then(function (current) {
            const next = Object.assign({}, current, patch || {});
            return run('settings', 'readwrite', function (store) {
                return store.put({ key: 'profile', value: next });
            }).then(function () { return next; });
        });
    }

    function exportBackup() {
        return Promise.all([getAllRecords(), getSettings(), getAllRecurring()]).then(function (result) {
            return {
                app: '记得住',
                version: 2,
                exportedAt: new Date().toISOString(),
                settings: result[1],
                recurring: result[2],
                records: result[0]
            };
        });
    }

    function importBackup(data) {
        if (!data || !Array.isArray(data.records)) {
            return Promise.reject(new Error('备份文件格式不对'));
        }
        const incoming = data.records.filter(function (r) {
            return r && r.id && r.occurredAt && Number(r.amountCent) > 0;
        });
        if (incoming.length === 0) {
            return Promise.reject(new Error('备份文件里没有有效账目'));
        }
        return openDB().then(function (db) {
            return new Promise(function (resolve, reject) {
                const tx = db.transaction(['records', 'settings', 'recurring'], 'readwrite');
                const records = tx.objectStore('records');
                const settings = tx.objectStore('settings');
                incoming.forEach(function (r) {
                    const doc = {
                        id: String(r.id),
                        type: r.type === 'income' ? 'income' : 'expense',
                        amountCent: Math.round(Number(r.amountCent)),
                        category: String(r.category || '其他'),
                        note: String(r.note || ''),
                        occurredAt: String(r.occurredAt),
                        createdAt: String(r.createdAt || new Date().toISOString()),
                        updatedAt: String(r.updatedAt || new Date().toISOString())
                    };
                    if (typeof r.necessary === 'boolean') doc.necessary = r.necessary;
                    if (r.recurringId) doc.recurringId = String(r.recurringId);
                    records.put(doc);
                });
                if (Array.isArray(data.recurring)) {
                    const recurring = tx.objectStore('recurring');
                    data.recurring.forEach(function (item) {
                        if (!item || !item.id || !Number(item.amountCent)) return;
                        recurring.put({
                            id: String(item.id),
                            note: String(item.note || ''),
                            amountCent: Math.round(Number(item.amountCent)),
                            category: String(item.category || '其他'),
                            frequency: item.frequency === 'weekly' ? 'weekly' : 'monthly',
                            dayOfMonth: Math.min(31, Math.max(1, Math.round(Number(item.dayOfMonth) || 1))),
                            dayOfWeek: Math.min(7, Math.max(1, Math.round(Number(item.dayOfWeek) || 1))),
                            necessary: item.necessary === true,
                            createdAt: String(item.createdAt || new Date().toISOString()),
                            lastGeneratedKey: String(item.lastGeneratedKey || item.lastGeneratedMonth || ''),
                            lastGeneratedMonth: String(item.lastGeneratedMonth || '')
                        });
                    });
                }
                if (data.settings && typeof data.settings === 'object') {
                    settings.put({ key: 'profile', value: Object.assign({}, DEFAULT_SETTINGS, data.settings) });
                }
                tx.oncomplete = function () { resolve(incoming.length); };
                tx.onerror = function () { reject(tx.error || new Error('导入失败')); };
            });
        });
    }

    function escapeCell(value) {
        return '"' + String(value === undefined || value === null ? '' : value).replace(/"/g, '""') + '"';
    }

    function buildCsv(records) {
        const lines = ['日期,收支,分类,金额(元),备注,必要支出'];
        sortRecords(records).reverse().forEach(function (r) {
            lines.push([
                escapeCell(r.occurredAt),
                escapeCell(r.type === 'income' ? '收入' : '支出'),
                escapeCell(r.category),
                escapeCell((Number(r.amountCent) / 100).toFixed(2)),
                escapeCell(r.note || ''),
                escapeCell(r.necessary ? '是' : '否')
            ].join(','));
        });
        return '\uFEFF' + lines.join('\r\n');
    }

    function downloadText(content, filename, mime) {
        const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }, 1000);
    }

    JDZ.store = {
        DEFAULT_SETTINGS, init, getAllRecords, addRecord, updateRecord, removeRecord,
        getAllRecurring, addRecurring, updateRecurring, removeRecurring, generateDueRecurring,
        getSettings, saveSettings, exportBackup, importBackup, buildCsv, downloadText,
        restoreFromSnapshot: function () {
            const snap = readSnapshot();
            if (!snap || !Array.isArray(snap.records) || !snap.records.length) {
                return Promise.reject(new Error('本机自动备份里没有账目'));
            }
            return restoreSnapshot(snap);
        }
    };
})(window.JDZ);
