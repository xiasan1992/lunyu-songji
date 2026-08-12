// ========== 论语诵记同步服务端 v1.0.0 ==========
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3002;
const JWT_SECRET = 'lunyu-memorize-sync-secret-v1.0.0';
const DB_FILE = path.join(__dirname, 'database.json');

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// ========== JSON 文件数据库 ==========
function loadDB() {
    try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
    catch { return { users: {}, syncData: {} }; }
}
function saveDB(db) {
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
}

// 初始化数据库文件
if (!fs.existsSync(DB_FILE)) {
    saveDB({ users: {}, syncData: {} });
    console.log('数据库已初始化: database.json');
}

// ========== JWT 认证中间件 ==========
function authMiddleware(req, res, next) {
    const token = req.headers.authorization && req.headers.authorization.replace('Bearer ', '');
    if (!token) return res.status(401).json({ error: '未登录' });
    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.username = decoded.username;
        const db = loadDB();
        if (!db.users[req.username]) {
            return res.status(404).json({ error: '用户不存在，请重新注册或登录' });
        }
        next();
    } catch {
        res.status(401).json({ error: '登录已过期，请重新登录' });
    }
}

// ========== 注册 ==========
app.post('/api/register', (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: '用户名和密码不能为空' });
    if (username.length < 2 || username.length > 20) return res.status(400).json({ error: '用户名长度需 2-20 字符' });
    if (password.length < 6) return res.status(400).json({ error: '密码至少 6 位' });
    const db = loadDB();
    if (db.users[username]) return res.status(409).json({ error: '该用户名已被注册' });
    const hashed = bcrypt.hashSync(password, 10);
    db.users[username] = { password: hashed, createdAt: Date.now() };
    db.syncData[username] = { passageStats: {}, customSegments: {}, annotations: {}, customBooks: [], customChapters: {}, customPassages: {}, syncedAt: 0 };
    saveDB(db);
    const token = jwt.sign({ username }, JWT_SECRET, { expiresIn: '30d' });
    res.json({ token, username, message: '注册成功' });
});

// ========== 登录 ==========
app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: '用户名和密码不能为空' });
    const db = loadDB();
    const user = db.users[username];
    if (!user) return res.status(404).json({ error: '用户不存在' });
    if (!bcrypt.compareSync(password, user.password)) return res.status(401).json({ error: '密码错误' });
    const token = jwt.sign({ username }, JWT_SECRET, { expiresIn: '30d' });
    res.json({ token, username, message: '登录成功' });
});

// ========== 数据合并核心逻辑 ==========
// 合并段落统计：取打开次数更多、最近打开更新的记录
function mergePassageStats(local, remote) {
    const merged = {};
    const all = new Set([].concat(Object.keys(local || {}), Object.keys(remote || {})));
    all.forEach(id => {
        const l = local[id], r = remote[id];
        if (l && r) {
            merged[id] = {
                count: Math.max(l.count || 0, r.count || 0),
                lastOpen: Math.max(l.lastOpen || 0, r.lastOpen || 0),
                history: (l.history || []).concat(r.history || []).sort((a, b) => a - b).slice(-50)
            };
        } else {
            merged[id] = l || r;
        }
    });
    return merged;
}

// 合并批注：取更新时间最新的
function mergeAnnotations(local, remote) {
    const merged = {};
    const all = new Set([].concat(Object.keys(local || {}), Object.keys(remote || {})));
    all.forEach(id => {
        const l = local[id], r = remote[id];
        // Normalize to arrays (migrate old single-object format)
        const lArr = Array.isArray(l) ? l : (l && l.text ? [{id: 'm_'+id, selectedText:'', note:l.text, createdAt:l.updatedAt||0, updatedAt:l.updatedAt||0}] : []);
        const rArr = Array.isArray(r) ? r : (r && r.text ? [{id: 'm_'+id, selectedText:'', note:r.text, createdAt:r.updatedAt||0, updatedAt:r.updatedAt||0}] : []);
        // Merge by annotation id, take latest updatedAt
        const byId = {};
        lArr.forEach(a => { byId[a.id] = a; });
        rArr.forEach(a => {
            const ex = byId[a.id];
            if (!ex || (a.updatedAt || 0) >= (ex.updatedAt || 0)) {
                byId[a.id] = a;
            }
        });
        const mergedArr = Object.values(byId);
        if (mergedArr.length > 0) merged[id] = mergedArr;
    });
    return merged;
}

// 合并自定义分段：取最新的版本
function mergeCustomSegments(local, remote) {
    const merged = {};
    const all = new Set([].concat(Object.keys(local || {}), Object.keys(remote || {})));
    all.forEach(key => {
        const l = local[key], r = remote[key];
        if (l && r) {
            // 自定义分段是数组，取元素更多的（更细的分段）
            merged[key] = (l.length >= r.length) ? l : r;
        } else {
            merged[key] = l || r;
        }
    });
    return merged;
}

// Merge custom books: union by book id, merge chapters
function mergeCustomBooks(local, remote) {
    const lArr = Array.isArray(local) ? local : [];
    const rArr = Array.isArray(remote) ? remote : [];
    const byId = {};
    lArr.forEach(b => { byId[b.id] = b; });
    rArr.forEach(b => {
        const ex = byId[b.id];
        if (!ex) { byId[b.id] = b; }
        else {
            const chById = {};
            (ex.chapters || []).forEach(c => { chById[c.num] = c; });
            (b.chapters || []).forEach(c => { chById[c.num] = c; });
            byId[b.id] = Object.assign({}, b, { chapters: Object.values(chById) });
        }
    });
    return Object.values(byId);
}

// Merge custom chapters: union by key, then by chapter num
function mergeCustomChapters(local, remote) {
    const merged = {};
    const allKeys = new Set([].concat(Object.keys(local || {}), Object.keys(remote || {})));
    allKeys.forEach(key => {
        const lArr = Array.isArray((local||{})[key]) ? local[key] : [];
        const rArr = Array.isArray((remote||{})[key]) ? remote[key] : [];
        const byNum = {};
        lArr.forEach(c => { byNum[c.num] = c; });
        rArr.forEach(c => { byNum[c.num] = c; });
        const arr = Object.values(byNum);
        if (arr.length > 0) merged[key] = arr;
    });
    return merged;
}

// Merge custom passages: union by key, then by passage id
function mergeCustomPassages(local, remote) {
    const merged = {};
    const allKeys = new Set([].concat(Object.keys(local || {}), Object.keys(remote || {})));
    allKeys.forEach(key => {
        const lArr = Array.isArray((local||{})[key]) ? local[key] : [];
        const rArr = Array.isArray((remote||{})[key]) ? remote[key] : [];
        const byId = {};
        lArr.forEach(p => { byId[p.id] = p; });
        rArr.forEach(p => { byId[p.id] = p; });
        const arr = Object.values(byId);
        if (arr.length > 0) merged[key] = arr;
    });
    return merged;
}

// ========== 上传同步（服务端合并）==========
app.post('/api/sync', authMiddleware, (req, res) => {
    const { passageStats, customSegments, annotations, customBooks, customChapters, customPassages } = req.body;
    const db = loadDB();
    const remote = db.syncData[req.username] || { passageStats: {}, customSegments: {}, annotations: [], customBooks: [], customChapters: {}, customPassages: {}, syncedAt: 0 };
    const merged = {
        passageStats: mergePassageStats(passageStats, remote.passageStats),
        customSegments: mergeCustomSegments(customSegments, remote.customSegments),
        annotations: mergeAnnotations(annotations, remote.annotations),
        customBooks: mergeCustomBooks(customBooks, remote.customBooks),
        customChapters: mergeCustomChapters(customChapters, remote.customChapters),
        customPassages: mergeCustomPassages(customPassages, remote.customPassages),
        syncedAt: Date.now()
    };
    db.syncData[req.username] = merged;
    saveDB(db);
    res.json({ ok: true, syncedAt: merged.syncedAt, data: merged });
});

// ========== 下载同步数据 ==========
app.get('/api/sync', authMiddleware, (req, res) => {
    const db = loadDB();
    const data = db.syncData[req.username];
    if (!data) return res.json({ passageStats: {}, customSegments: {}, annotations: {}, customBooks: [], customChapters: {}, customPassages: {}, syncedAt: 0 });
    res.json(data);
});

// ========== 托管前端静态文件 ==========
const FRONTEND_DIR = path.join(__dirname, '..');
app.use(express.static(FRONTEND_DIR, {
    etag: true,
    lastModified: true,
    setHeaders: function(res) {
        res.setHeader('Cache-Control', 'no-cache');
    }
}));
app.get('/', (req, res) => {
    res.sendFile(path.join(FRONTEND_DIR, 'index.html'));
});

// ========== 版本检查 ==========
const VERSION_FILE = path.join(__dirname, '..', 'version.json');
function getAppVersion() {
    try {
        const v = JSON.parse(fs.readFileSync(VERSION_FILE, 'utf8'));
        return v.version || '0.0.0';
    } catch {
        return '0.0.0';
    }
}

app.get('/api/version', (req, res) => {
    let updatedAt = 0;
    try { updatedAt = fs.statSync(VERSION_FILE).mtimeMs; } catch {}
    res.json({ version: getAppVersion(), updatedAt: updatedAt });
});

// ========== 健康检查 ==========
app.get('/api/health', (req, res) => res.json({ ok: true, service: 'lunyu-memorize', version: getAppVersion() }));

app.listen(PORT, () => {
    console.log('论语诵记同步服务已启动: http://localhost:' + PORT);
    console.log('API: register / login / sync(POST) / sync(GET) / health');
    console.log('前端页面: http://localhost:' + PORT);
});