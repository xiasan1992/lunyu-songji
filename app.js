﻿(function() {
    "use strict";

    var BUILTIN_DATA = typeof LUNYU_DATA !== "undefined" ? LUNYU_DATA : [];
    var STORAGE_KEY = "lunyu-memorize-stats";
    var MAX_HISTORY = 20;
    var CUSTOM_BOOKS_KEY = "lunyu-custom-books";
    var CUSTOM_CHAPTERS_KEY = "lunyu-custom-chapters";
    var CUSTOM_PASSAGES_KEY = "lunyu-custom-passages";

    var currentPage = "bookshelf";
    var currentBookId = "lunyu";
    var currentChapterNum = null;
    var searchQuery = "";
    var expandedId = null;
    var fullscreenId = null;
    var fontMode = localStorage.getItem("lunyu-font-mode") || "simplified";
    var zoomLevel = 1.0;
    var lastRecordedId = null;
    var lastRecordedTime = 0;
    var stats = {};
    var customSegments = {};
    var annotations = {};
    var customBooks = [];
    var customChapters = {};
    var customPassages = {};
    var editMode = false;
    var splitPassageId = null;
    var CUSTOM_SEG_KEY = "lunyu-custom-segments";

    /* ===== 书籍数据管理 ===== */
    function loadCustomBooks() {
        try { customBooks = JSON.parse(localStorage.getItem(CUSTOM_BOOKS_KEY) || "[]"); }
        catch(e) { customBooks = []; }
        try { customChapters = JSON.parse(localStorage.getItem(CUSTOM_CHAPTERS_KEY) || "{}"); }
        catch(e) { customChapters = {}; }
        try { customPassages = JSON.parse(localStorage.getItem(CUSTOM_PASSAGES_KEY) || "{}"); }
        catch(e) { customPassages = {}; }
    }
    function saveCustomBooks() {
        try {
            localStorage.setItem(CUSTOM_BOOKS_KEY, JSON.stringify(customBooks));
            localStorage.setItem(CUSTOM_CHAPTERS_KEY, JSON.stringify(customChapters));
            localStorage.setItem(CUSTOM_PASSAGES_KEY, JSON.stringify(customPassages));
        } catch(e) {}
    }
    function getAllBooks() {
        var books = [{ id: "lunyu", name: "论语", icon: "📜", builtIn: true }];
        for (var i = 0; i < customBooks.length; i++) {
            books.push(customBooks[i]);
        }
        return books;
    }
    function getBook(bookId) {
        if (bookId === "lunyu") return { id: "lunyu", name: "论语", icon: "📜", builtIn: true };
        for (var i = 0; i < customBooks.length; i++) {
            if (customBooks[i].id === bookId) return customBooks[i];
        }
        return null;
    }
    function getBookChapters(bookId) {
        if (bookId === "lunyu") {
            var result = BUILTIN_DATA.slice();
            var extra = customChapters["lunyu"] || [];
            for (var i = 0; i < extra.length; i++) result.push(extra[i]);
            return result;
        }
        var book = getBook(bookId);
        return book ? (book.chapters || []) : [];
    }
    function genId() {
        return Date.now().toString(36) + Math.random().toString(36).substr(2, 6);
    }
    function addCustomBook(name, icon) {
        var book = {
            id: "b_" + genId(),
            name: name,
            icon: icon || "📖",
            builtIn: false,
            chapters: []
        };
        customBooks.push(book);
        saveCustomBooks();
        return book;
    }
    function deleteCustomBook(bookId) {
        customBooks = customBooks.filter(function(b) { return b.id !== bookId; });
        delete customChapters[bookId];
        delete customPassages[bookId];
        saveCustomBooks();
    }
    function addCustomChapter(bookId, name) {
        var chapters = getBookChapters(bookId);
        var maxNum = 0;
        for (var i = 0; i < chapters.length; i++) {
            if (chapters[i].num > maxNum) maxNum = chapters[i].num;
        }
        var newCh = { num: maxNum + 1, name: name, title: name, passages: [] };
        if (bookId === "lunyu") {
            if (!customChapters["lunyu"]) customChapters["lunyu"] = [];
            customChapters["lunyu"].push(newCh);
        } else {
            var book = getBook(bookId);
            if (book) {
                if (!book.chapters) book.chapters = [];
                book.chapters.push(newCh);
            }
        }
        saveCustomBooks();
        return newCh;
    }
    function deleteCustomChapter(bookId, num) {
        if (bookId === "lunyu") {
            customChapters["lunyu"] = (customChapters["lunyu"] || []).filter(function(c) { return c.num !== num; });
        } else {
            var book = getBook(bookId);
            if (book && book.chapters) {
                book.chapters = book.chapters.filter(function(c) { return c.num !== num; });
            }
        }
        saveCustomBooks();
    }
    function addCustomPassage(bookId, chapterNum, text) {
        var passages = getPassages(bookId, chapterNum);
        var maxIdx = 0;
        for (var i = 0; i < passages.length; i++) {
            if (passages[i].idx > maxIdx) maxIdx = passages[i].idx;
        }
        var prefix = bookId === "lunyu" ? "" : (bookId + "_");
        var newPassage = {
            id: prefix + chapterNum + "-c" + (maxIdx + 1),
            idx: maxIdx + 1,
            text: text
        };
        var key = bookId + "_" + chapterNum;
        if (!customPassages[key]) customPassages[key] = [];
        customPassages[key].push(newPassage);
        saveCustomBooks();
        return newPassage;
    }
    function deleteCustomPassage(bookId, chapterNum, passageId) {
        var key = bookId + "_" + chapterNum;
        if (customPassages[key]) {
            customPassages[key] = customPassages[key].filter(function(p) { return p.id !== passageId; });
            if (customPassages[key].length === 0) delete customPassages[key];
            saveCustomBooks();
        }
    }

    function $(id) { return document.getElementById(id); }

    /* ===== 统计数据管理 ===== */
    function loadStats() {
        try { stats = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); }
        catch(e) { stats = {}; }
    }
    function saveStats() {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(stats)); }
        catch(e) {}
    }
    function recordOpen(id) {
        var now = Date.now();
        if (lastRecordedId === id && (now - lastRecordedTime) < 3000) return;
        lastRecordedId = id;
        lastRecordedTime = now;
        if (!stats[id]) stats[id] = { count: 0, lastOpen: 0, history: [] };
        stats[id].count++;
        stats[id].lastOpen = now;
        stats[id].history.push(now);
        if (stats[id].history.length > MAX_HISTORY)
            stats[id].history = stats[id].history.slice(-MAX_HISTORY);
        saveStats();
    }
    function resetStats() { stats = {}; saveStats(); }
    function loadCustomSegments() {
        try { customSegments = JSON.parse(localStorage.getItem(CUSTOM_SEG_KEY) || "{}"); }
        catch(e) { customSegments = {}; }
    }
    function saveCustomSegments() {
        try { localStorage.setItem(CUSTOM_SEG_KEY, JSON.stringify(customSegments)); }
        catch(e) {}
    }
    function getPassages(bookId, num) {
        var ch = getChapter(bookId, num);
        if (!ch) return [];
        var key = String(num);
        if (customSegments[key]) {
            var segs = customSegments[key];
            var result = [];
            var prefix = bookId === "lunyu" ? "" : (bookId + "_");
            for (var i = 0; i < segs.length; i++)
                result.push({ id: prefix + num + "-m" + (i+1), idx: i+1, text: segs[i] });
            return result;
        }
        var basePassages = ch.passages || [];
        var custKey = bookId + "_" + num;
        var extra = customPassages[custKey] || [];
        return basePassages.concat(extra);
    }
    function hasCustomSegments(num) {
        return !!customSegments[String(num)];
    }

    /* ===== 辅助函数 ===== */
    function escapeHtml(s) {
        return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")
                .replace(/"/g,"&quot;").replace(/\'/g,"&#39;");
    }
    function pad(n) { return n < 10 ? "0" + n : "" + n; }
    function formatTime(ts) {
        if (!ts) return "尚未打开";
        var d = new Date(ts);
        return d.getFullYear() + "-" + pad(d.getMonth()+1) + "-" + pad(d.getDate()) +
               " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
    }
    function formatRelativeTime(ts) {
        if (!ts) return "";
        var diff = Date.now() - ts;
        var min = Math.floor(diff / 60000);
        var hr = Math.floor(diff / 3600000);
        var day = Math.floor(diff / 86400000);
        if (min < 1) return "刚刚";
        if (min < 60) return min + "分钟前";
        if (hr < 24) return hr + "小时前";
        if (day < 30) return day + "天前";
        return formatTime(ts).split(" ")[0];
    }
    function getChapter(bookId, num) {
        var chapters = getBookChapters(bookId);
        for (var i = 0; i < chapters.length; i++)
            if (chapters[i].num === num) return chapters[i];
        return null;
    }
    function findPassage(id) {
        var books = getAllBooks();
        for (var b = 0; b < books.length; b++) {
            var chapters = getBookChapters(books[b].id);
            for (var c = 0; c < chapters.length; c++) {
                var ch = chapters[c];
                var passages = getPassages(books[b].id, ch.num);
                for (var p = 0; p < passages.length; p++) {
                    if (passages[p].id === id)
                        return { book: books[b], ch: ch, p: passages[p] };
                }
            }
        }
        return null;
    }
    function chapterOpenCount(bookId, num) {
        var passages = getPassages(bookId, num);
        if (passages.length === 0) return { opened: 0, total: 0, opens: 0 };
        var opened = 0, opens = 0;
        for (var i = 0; i < passages.length; i++) {
            var s = stats[passages[i].id];
            if (s) { opened++; opens += s.count; }
        }
        return { opened: opened, total: passages.length, opens: opens };
    }
    function totalPassages() {
        var t = 0;
        var books = getAllBooks();
        for (var i = 0; i < books.length; i++) {
            var chapters = getBookChapters(books[i].id);
            for (var j = 0; j < chapters.length; j++) {
                t += getPassages(books[i].id, chapters[j].num).length;
            }
        }
        return t;
    }
    function totalOpened() {
        var c = 0;
        for (var k in stats) if (stats[k].count > 0) c++;
        return c;
    }
    function totalOpens() {
        var s = 0;
        for (var k in stats) s += stats[k].count;
        return s;
    }

    /* ===== 导航 ===== */
    function navigateTo(page) {
        currentPage = page;
        var pages = document.querySelectorAll(".page");
        for (var i = 0; i < pages.length; i++) pages[i].classList.remove("active");
        $("page-" + page).classList.add("active");
        var btns = document.querySelectorAll(".nav-btn");
        for (var j = 0; j < btns.length; j++) btns[j].classList.remove("active");
        var navBtn = $("nav-" + page);
        if (navBtn) navBtn.classList.add("active");
        if (page !== "reading") editMode = false;
        if (page === "bookshelf") renderBookshelf();
        if (page === "chapters") { renderChapterGrid(); renderOverallProgress(); }
        if (page === "stats") renderStats();
    }
    function openChapter(num) {
        currentChapterNum = num;
        editMode = false;
        var ch = getChapter(currentBookId, num);
        if (!ch) return;
        var book = getBook(currentBookId);
        var titlePrefix = book ? displayText(book.name) + " \u00b7 " : "";
        $("reading-title").textContent = titlePrefix + displayText(ch.title);
        $("passage-search").value = "";
        searchQuery = "";
        expandedId = null;
        navigateTo("reading");
        renderPassages();
        renderReadingProgress();
    }

    /* ===== 渲染：总进度 ===== */
    function renderOverallProgress() {
        var opened = totalOpened();
        var total = totalPassages();
        var pct = total > 0 ? Math.round(opened / total * 100) : 0;
        $('overall-progress').innerHTML =
            '<span class="progress-label">总进度</span>' +
            '<div class="progress-bar-wrap"><div class="progress-bar-fill" style="width:' + pct + '%"></div></div>' +
            '<span class="progress-num">' + opened + '/' + total + ' 段 (' + pct + '%) · 共打开 ' + totalOpens() + ' 次</span>';
    }

    /* ===== 书架页面 ===== */
    function renderBookshelf() {
        var books = getAllBooks();
        var html = "";
        for (var i = 0; i < books.length; i++) {
            var book = books[i];
            var chapters = getBookChapters(book.id);
            var totalP = 0, totalO = 0;
            for (var c = 0; c < chapters.length; c++) {
                var info = chapterOpenCount(book.id, chapters[c].num);
                totalP += info.total;
                totalO += info.opened;
            }
            var pct = totalP > 0 ? Math.round(totalO / totalP * 100) : 0;
            var badgeClass = totalO > 0 ? "has-progress" : "";
            var badgeText = totalO > 0 ? (pct + "%") : (chapters.length + "篇");
            html += '<div class="book-card" data-book="' + book.id + '">';
            html += '<div class="book-badge ' + badgeClass + '">' + badgeText + '</div>';
            html += '<div class="book-icon">' + book.icon + '</div>';
            html += '<div class="book-title">' + escapeHtml(displayText(book.name)) + '</div>';
            html += '<div class="book-meta">';
            html += '<span class="book-meta-item">📖 ' + chapters.length + '篇</span>';
            html += '<span class="book-meta-item">📄 ' + totalP + '段</span>';
            if (!book.builtIn) {
                html += '<span class="book-delete-btn" data-book="' + book.id + '">🗑</span>';
            }
            html += '</div></div>';
        }
        html += '<div class="book-card book-add-card" id="btn-add-book">';
        html += '<div class="book-add-icon">＋</div>';
        html += '<div class="book-add-text">添加书籍</div>';
        html += '</div>';
        $("bookshelf-grid").innerHTML = html;
        var cards = $("bookshelf-grid").querySelectorAll(".book-card[data-book]");
        for (var k = 0; k < cards.length; k++) {
            (function(card) {
                card.addEventListener("click", function(e) {
                    if (e.target.classList.contains("book-delete-btn")) return;
                    openBook(card.getAttribute("data-book"));
                });
            })(cards[k]);
        }
        var delBtns = $("bookshelf-grid").querySelectorAll(".book-delete-btn");
        for (var d = 0; d < delBtns.length; d++) {
            (function(btn) {
                btn.addEventListener("click", function(e) {
                    e.stopPropagation();
                    var bookId = btn.getAttribute("data-book");
                    var book = getBook(bookId);
                    if (book && confirm("确定要删除《" + book.name + "》吗？")) {
                        deleteCustomBook(bookId);
                        renderBookshelf();
                    }
                });
            })(delBtns[d]);
        }
        var addBtn = $("btn-add-book");
        if (addBtn) addBtn.addEventListener("click", openAddBookModal);
    }
    function openBook(bookId) {
        currentBookId = bookId;
        navigateTo("chapters");
        renderChapterGrid();
        renderOverallProgress();
    }
    function openAddBookModal() {
        $("book-name-input").value = "";
        $("book-icon-input").value = "📖";
        $("book-modal").classList.add("active");
        document.body.style.overflow = "hidden";
        setTimeout(function() { $("book-name-input").focus(); }, 100);
    }
    function closeBookModal() {
        $("book-modal").classList.remove("active");
        document.body.style.overflow = "";
    }
    function saveBookModal() {
        var name = $("book-name-input").value.trim();
        var icon = $("book-icon-input").value.trim() || "📖";
        if (!name) { alert("请输入书名"); return; }
        addCustomBook(name, icon);
        closeBookModal();
        renderBookshelf();
    }
    function openAddChapterModal() {
        $("chapter-name-input").value = "";
        $("chapter-modal").classList.add("active");
        document.body.style.overflow = "hidden";
        setTimeout(function() { $("chapter-name-input").focus(); }, 100);
    }
    function closeChapterModal() {
        $("chapter-modal").classList.remove("active");
        document.body.style.overflow = "";
    }
    function saveChapterModal() {
        var name = $("chapter-name-input").value.trim();
        if (!name) { alert("请输入篇章名称"); return; }
        addCustomChapter(currentBookId, name);
        closeChapterModal();
        renderChapterGrid();
        renderOverallProgress();
    }
    function openAddPassageModal() {
        $("passage-text-input").value = "";
        $("passage-modal").classList.add("active");
        document.body.style.overflow = "hidden";
        setTimeout(function() { $("passage-text-input").focus(); }, 100);
    }
    function closePassageModal() {
        $("passage-modal").classList.remove("active");
        document.body.style.overflow = "";
    }
    function savePassageModal() {
        var text = $("passage-text-input").value.trim();
        if (!text) { alert("请输入段落内容"); return; }
        addCustomPassage(currentBookId, currentChapterNum, text);
        closePassageModal();
        renderPassages();
        renderReadingProgress();
    }

    /* ===== 渲染：篇章网格 ===== */
    function renderChapterGrid() {
        var html = "";
        var chapters = getBookChapters(currentBookId);
        for (var i = 0; i < chapters.length; i++) {
            var ch = chapters[i];
            var info = chapterOpenCount(currentBookId, ch.num);
            var pct = info.total > 0 ? Math.round(info.opened / info.total * 100) : 0;
            var badgeClass = info.opened > 0 ? "has-progress" : "";
            var badgeText = info.opened > 0 ? (pct + "%") : (info.total + "段");
            html += '<div class="chapter-card" data-num="' + ch.num + '">';
            html += '<div class="chapter-badge ' + badgeClass + '">' + badgeText + '</div>';
            html += '<div class="chapter-num">' + ch.num + '</div>';
            html += '<div class="chapter-title">' + displayText(ch.title) + '</div>';
            html += '<div class="chapter-meta">';
            html += '<span class="chapter-meta-item">📄 ' + info.total + '段</span>';
            if (info.opens > 0) html += '<span class="chapter-meta-item">👀 ' + info.opens + '次</span>';
            html += '</div></div>';
        }
        html += '<div class="chapter-card chapter-add-card" id="btn-add-chapter">';
        html += '<div class="chapter-add-icon">＋</div>';
        html += '<div class="chapter-add-text">添加篇章</div>';
        html += '</div>';
        $("chapter-grid").innerHTML = html;
        var addChBtn = $("btn-add-chapter");
        if (addChBtn) addChBtn.addEventListener("click", openAddChapterModal);
        var cards = $("chapter-grid").querySelectorAll(".chapter-card:not(.chapter-add-card)");
        for (var k = 0; k < cards.length; k++) {
            (function(card) {
                card.addEventListener("click", function() {
                    openChapter(parseInt(card.getAttribute("data-num")));
                });
            })(cards[k]);
        }
    }

    /* ===== 渲染：篇章阅读进度 ===== */
    function renderReadingProgress() {
        if (!currentChapterNum) return;
        var info = chapterOpenCount(currentBookId, currentChapterNum);
        $("reading-progress").textContent = "已读 " + info.opened + "/" + info.total +
            " 段 · 共打开 " + info.opens + " 次";
    }

    /* ===== 渲染：段落列表 ===== */
    function renderPassages() {
        var ch = getChapter(currentBookId, currentChapterNum);
        if (!ch) return;
        var passages = getPassages(currentBookId, currentChapterNum);
        var html = "";
        var q = searchQuery.trim();
        var count = 0;
        for (var i = 0; i < passages.length; i++) {
            var p = passages[i];
            if (q && p.text.indexOf(q) < 0) continue;
            count++;
            var s = stats[p.id] || { count: 0, lastOpen: 0, history: [] };
            var expanded = editMode || (expandedId === p.id);
            var preview = p.text.length > 40 ? p.text.substring(0, 40) + "…" : p.text;
            preview = displayText(preview);
            var hotClass = s.count >= 5 ? " hot" : "";
            var editCls = editMode ? " edit-mode" : "";
            html += '<div class="passage-card' + (expanded ? ' expanded' : '') + editCls + '" data-id="' + p.id + '" data-idx="' + i + '">';
            html += '<div class="passage-header" data-id="' + p.id + '">';
            html += '<div class="passage-num">' + p.idx + '</div>';
            html += '<div class="passage-preview">';
            html += '<div class="passage-text-collapsed">' + escapeHtml(preview) + '</div>';
            html += '<div class="passage-meta-row">';
            if (s.count > 0) {
                html += '<span class="passage-meta-tag' + hotClass + '">👁 ' + s.count + '次</span>';
                html += '<span class="passage-meta-tag">🕐 ' + formatRelativeTime(s.lastOpen) + '</span>';
            } else {
                html += '<span class="passage-meta-tag">未打开</span>';
            }
            if (hasAnnotation(p.id)) {
                html += '<span class="passage-meta-tag anno-tag">📝 ' + getAnnotations(p.id).length + '</span>';
            }
            html += '</div></div>';
            html += '<div class="passage-chevron">▾</div>';
            html += '</div>';
            if (expanded) {
                html += '<div class="passage-body">';
                html += '<div class="passage-text-full">' + escapeHtml(displayText(p.text)) + '</div>';
                html += '<div class="passage-actions">';
                html += '<button class="btn btn-secondary btn-sm fs-btn" data-id="' + p.id + '">🔍 全屏放大</button>';
                html += '<button class="btn btn-secondary btn-sm split-btn" data-id="' + p.id + '">✂ 分段</button>';
                html += '<button class="btn btn-secondary btn-sm anno-btn" data-id="' + p.id + '">' + (hasAnnotation(p.id) ? '📝 批注' : '✏ 批注') + '</button>';
                if (editMode && i < passages.length - 1)
                    html += '<button class="btn btn-secondary btn-sm merge-btn" data-idx="' + i + '">⬇ 合并下段</button>';
                html += '</div>';
                html += '<div class="passage-stats">';
                html += '<span>👁 打开 ' + s.count + ' 次</span>';
                html += '<span>🕐 ' + (s.lastOpen ? formatTime(s.lastOpen) : '尚未打开') + '</span>';
                if (s.history.length > 1) {
                    var histHtml = s.history.slice(-5).map(function(t) { return formatTime(t); }).join(' · ');
                    html += '</div><div class="passage-history">最近打开: ' + histHtml + '</div>';
                } else {
                    html += '</div>';
                }
                var annoList = getAnnotations(p.id);
                if (annoList.length > 0) {
                    html += '<div class="passage-anno-list">';
                    for (var ai = 0; ai < annoList.length; ai++) {
                        var aItem = annoList[ai];
                        html += '<div class="passage-anno" data-pid="' + p.id + '" data-aid="' + aItem.id + '">';
                        html += '<div class="passage-anno-header">📝 批注';
                        if (aItem.selectedText) {
                            html += ' · <span class="passage-anno-sel">「' + escapeHtml(displayText(aItem.selectedText)) + '」</span>';
                        }
                        html += '</div>';
                        html += '<div class="passage-anno-text">' + escapeHtml(displayText(aItem.note)) + '</div>';
                        html += '<div class="passage-anno-meta">更新于 ' + formatTime(aItem.updatedAt) + '</div>';
                        html += '</div>';
                    }
                    html += '</div>';
                }
                html += '</div>';
            }
            html += '</div>';
        }
        if (count === 0) {
            html = '<div class="stats-empty">未找到包含「' + escapeHtml(q) + '」的段落</div>';
        }
        $("passage-list").innerHTML = html;
        bindPassageEvents();
    }
    function bindPassageEvents() {
        var headers = $("passage-list").querySelectorAll(".passage-header");
        for (var i = 0; i < headers.length; i++) {
            (function(hdr) {
                hdr.addEventListener("click", function() {
                    togglePassage(hdr.getAttribute("data-id"));
                });
            })(headers[i]);
        }
        var fsBtns = $("passage-list").querySelectorAll(".fs-btn");
        for (var j = 0; j < fsBtns.length; j++) {
            (function(btn) {
                btn.addEventListener("click", function(e) {
                    e.stopPropagation();
                    openFullscreen(btn.getAttribute("data-id"));
                });
            })(fsBtns[j]);
        }
        var splitBtns = $("passage-list").querySelectorAll(".split-btn");
        for (var k = 0; k < splitBtns.length; k++) {
            (function(btn) {
                btn.addEventListener("click", function(e) {
                    e.stopPropagation();
                    openSplitModal(btn.getAttribute("data-id"));
                });
            })(splitBtns[k]);
        }
        var annoBtns = $("passage-list").querySelectorAll(".anno-btn");
        for (var a = 0; a < annoBtns.length; a++) {
            (function(btn) {
                btn.addEventListener("click", function(e) {
                    e.stopPropagation();
                    openAnnoModal(btn.getAttribute("data-id"));
                });
            })(annoBtns[a]);
        }
        var annoItems = $("passage-list").querySelectorAll(".passage-anno");
        for (var a2 = 0; a2 < annoItems.length; a2++) {
            (function(item) {
                item.addEventListener("click", function(e) {
                    e.stopPropagation();
                    openAnnoModal(item.getAttribute("data-pid"), null, item.getAttribute("data-aid"));
                });
            })(annoItems[a2]);
        }
        var mergeBtns = $("passage-list").querySelectorAll(".merge-btn");
        for (var m = 0; m < mergeBtns.length; m++) {
            (function(btn) {
                btn.addEventListener("click", function(e) {
                    e.stopPropagation();
                    mergeWithNext(parseInt(btn.getAttribute("data-idx")));
                });
            })(mergeBtns[m]);
        }
    }

    function togglePassage(id) {
        if (editMode) return;
        if (expandedId === id) { expandedId = null; }
        else { expandedId = id; recordOpen(id); }
        renderPassages();
        renderReadingProgress();
    }

    /* ===== 随机一段 ===== */
    function randomPassage() {
        var passages = getPassages(currentBookId, currentChapterNum);
        if (passages.length === 0) return;
        var idx = Math.floor(Math.random() * passages.length);
        var p = passages[idx];
        expandedId = p.id;
        recordOpen(p.id);
        renderPassages();
        renderReadingProgress();
        var el = $("passage-list").querySelector("[data-id=\x22" + p.id + "\x22]");
        if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    /* ===== 分段编辑 ===== */
    function toggleEditMode() {
        editMode = !editMode;
        if (editMode) {
            expandedId = null;
            searchQuery = "";
            $("passage-search").value = "";
        }
        updateEditBar();
        renderPassages();
    }
    function updateEditBar() {
        var bar = $("edit-bar");
        var btnEdit = $("btn-edit");
        var btnReset = $("btn-reset-seg");
        if (editMode) {
            if (bar) bar.style.display = "flex";
            if (btnEdit) btnEdit.textContent = "✓ 完成编辑";
            if (btnReset) btnReset.style.display = hasCustomSegments(currentChapterNum) ? "inline-flex" : "none";
        } else {
            if (bar) bar.style.display = "none";
            if (btnEdit) btnEdit.textContent = "✂ 分段编辑";
            if (btnReset) btnReset.style.display = "none";
        }
    }
    function mergeWithNext(idx) {
        var passages = getPassages(currentBookId, currentChapterNum);
        if (idx < 0 || idx >= passages.length - 1) return;
        if (!confirm("将第 " + (idx+1) + " 段与第 " + (idx+2) + " 段合并？")) return;
        var segs = passages.map(function(p) { return p.text; });
        segs[idx] = segs[idx] + segs[idx+1];
        segs.splice(idx+1, 1);
        customSegments[String(currentChapterNum)] = segs;
        saveCustomSegments();
        renderPassages();
        renderReadingProgress();
        renderChapterGrid();
        renderOverallProgress();
        updateEditBar();
    }
    function openSplitModal(id) {
        var found = findPassage(id);
        if (!found) return;
        splitPassageId = id;
        $("split-textarea").value = found.p.text;
        $("split-overlay").classList.add("active");
        document.body.style.overflow = "hidden";
        setTimeout(function() { $("split-textarea").focus(); }, 100);
    }
    function closeSplitModal() {
        splitPassageId = null;
        $("split-overlay").classList.remove("active");
        document.body.style.overflow = "";
    }
    function confirmSplit() {
        if (!splitPassageId) return;
        var ta = $("split-textarea");
        var pos = ta.selectionStart;
        var fullText = ta.value;
        if (pos <= 0 || pos >= fullText.length) {
            alert("请将光标放在需要分段的位置（两个字符之间）");
            return;
        }
        var part1 = fullText.substring(0, pos);
        var part2 = fullText.substring(pos);
        var passages = getPassages(currentBookId, currentChapterNum);
        var segs = passages.map(function(p) { return p.text; });
        var splitIdx = -1;
        for (var i = 0; i < passages.length; i++) {
            if (passages[i].id === splitPassageId) { splitIdx = i; break; }
        }
        if (splitIdx < 0) return;
        segs[splitIdx] = part1;
        segs.splice(splitIdx + 1, 0, part2);
        customSegments[String(currentChapterNum)] = segs;
        saveCustomSegments();
        closeSplitModal();
        expandedId = null;
        renderPassages();
        renderReadingProgress();
        renderChapterGrid();
        renderOverallProgress();
        updateEditBar();
    }
    function resetSegments() {
        if (!confirm("恢复该篇章的原始分段？自定义分段将被删除。")) return;
        delete customSegments[String(currentChapterNum)];
        saveCustomSegments();
        expandedId = null;
        renderPassages();
        renderReadingProgress();
        renderChapterGrid();
        renderOverallProgress();
        updateEditBar();
    }

    /* ===== 全屏放大 ===== */
    function openFullscreen(id) {
        var found = findPassage(id);
        if (!found) return;
        hideSelBtn();
        fullscreenId = id;
        recordOpen(id);
        zoomLevel = 1.0;
        updateFullscreenContent();
        $("fullscreen-overlay").classList.add("active");
        document.body.style.overflow = "hidden";
    }
    function closeFullscreen() {
        fullscreenId = null;
        $("fullscreen-overlay").classList.remove("active");
        document.body.style.overflow = "";
        hideSelBtn();
        renderPassages();
        renderReadingProgress();
    }
    function fsNavigate(dir) {
        if (!fullscreenId) return;
        hideSelBtn();
        var found = findPassage(fullscreenId);
        if (!found) return;
        var ch = found.ch;
        var idx = -1;
        for (var i = 0; i < ch.passages.length; i++) {
            if (ch.passages[i].id === fullscreenId) { idx = i; break; }
        }
        var nextIdx = idx + dir;
        if (nextIdx < 0) {
            var prevCh = getChapter(currentBookId, ch.num - 1);
            if (prevCh && prevCh.passages.length > 0)
                openFullscreen(prevCh.passages[prevCh.passages.length - 1].id);
            return;
        }
        if (nextIdx >= ch.passages.length) {
            var nextCh = getChapter(currentBookId, ch.num + 1);
            if (nextCh && nextCh.passages.length > 0)
                openFullscreen(nextCh.passages[0].id);
            return;
        }
        openFullscreen(ch.passages[nextIdx].id);
    }

    /* ===== 渲染：统计页 ===== */
    function renderStats() {
        var opened = totalOpened();
        var total = totalPassages();
        var opens = totalOpens();
        var pct = total > 0 ? Math.round(opened / total * 100) : 0;
        var chaptersExplored = 0;
        var allBooks = getAllBooks();
        for (var bi = 0; bi < allBooks.length; bi++) {
            var bch = getBookChapters(allBooks[bi].id);
            for (var ci = 0; ci < bch.length; ci++)
                if (chapterOpenCount(allBooks[bi].id, bch[ci].num).opened > 0) chaptersExplored++;
        }
        var html = "";
        html += '<div class="stats-grid">';
        html += statCard(opens, "总打开次数");
        html += statCard(opened, "已读段落数");
        html += statCard(pct + "%", "阅读覆盖率");
        html += statCard(chaptersExplored + "/20", "已读篇章");
        html += '</div>';

        var allPassages = [];
        for (var k in stats) {
            if (stats[k].count > 0) {
                var found = findPassage(k);
                if (found) allPassages.push({ id: k, count: stats[k].count, lastOpen: stats[k].lastOpen, ch: found.ch, p: found.p });
            }
        }
        allPassages.sort(function(a, b) { return b.count - a.count; });

        html += '<div class="stats-section">';
        html += '<div class="stats-section-title">🔥 最多打开的段落</div>';
        if (allPassages.length === 0) {
            html += '<div class="stats-empty">还没有打开过任何段落</div>';
        } else {
            for (var m = 0; m < Math.min(10, allPassages.length); m++) {
                var item = allPassages[m];
                var rankClass = m === 0 ? "top1" : m === 1 ? "top2" : m === 2 ? "top3" : "";
                var preview = item.p.text.length > 30 ? item.p.text.substring(0, 30) + "…" : item.p.text;
                html += '<div class="stats-list-item" data-ch="' + item.ch.num + '" data-id="' + item.id + '">';
                html += '<div class="stats-rank ' + rankClass + '">' + (m+1) + '</div>';
                html += '<div class="stats-item-text">' + escapeHtml(item.ch.title) + ' · ' + escapeHtml(preview) + '</div>';
                html += '<div class="stats-item-count">' + item.count + '次</div>';
                html += '</div>';
            }
        }
        html += '</div>';

        var recent = allPassages.slice().sort(function(a, b) { return b.lastOpen - a.lastOpen; });
        html += '<div class="stats-section">';
        html += '<div class="stats-section-title">🕐 最近打开</div>';
        if (recent.length === 0) {
            html += '<div class="stats-empty">还没有打开过任何段落</div>';
        } else {
            for (var r = 0; r < Math.min(10, recent.length); r++) {
                var item2 = recent[r];
                var preview2 = item2.p.text.length > 30 ? item2.p.text.substring(0, 30) + "…" : item2.p.text;
                html += '<div class="stats-list-item" data-ch="' + item2.ch.num + '" data-id="' + item2.id + '">';
                html += '<div class="stats-rank">' + (r+1) + '</div>';
                html += '<div class="stats-item-text">' + escapeHtml(item2.ch.title) + ' · ' + escapeHtml(preview2) + '</div>';
                html += '<div class="stats-item-count">' + formatRelativeTime(item2.lastOpen) + '</div>';
                html += '</div>';
            }
        }
        html += '</div>';

        html += '<div class="stats-section">';
        html += '<div class="stats-section-title">📖 各篇统计</div>';
        var statsChapters = getBookChapters(currentBookId);
        for (var c = 0; c < statsChapters.length; c++) {
            var ch2 = statsChapters[c];
            var info2 = chapterOpenCount(currentBookId, ch2.num);
            html += '<div class="stats-list-item" data-ch="' + ch2.num + '">';
            html += '<div class="stats-rank">' + ch2.num + '</div>';
            html += '<div class="stats-item-text">' + escapeHtml(ch2.title) + ' (' + info2.opened + '/' + info2.total + '段)</div>';
            html += '<div class="stats-item-count">' + (info2.opens > 0 ? info2.opens + '次' : '—') + '</div>';
            html += '</div>';
        }
        html += '</div>';

        html += '<div class="stats-reset-wrap">';
        html += '<button id="btn-reset" class="btn btn-danger btn-sm">🗑 清空所有记录</button>';
        html += '</div>';

        $("stats-content").innerHTML = html;

        var items = $("stats-content").querySelectorAll(".stats-list-item[data-ch]");
        for (var n = 0; n < items.length; n++) {
            (function(item) {
                item.addEventListener("click", function() {
                    var chNum = parseInt(item.getAttribute("data-ch"));
                    var pid = item.getAttribute("data-id");
                    openChapter(chNum);
                    if (pid) {
                        expandedId = pid;
                        recordOpen(pid);
                        renderPassages();
                        renderReadingProgress();
                        setTimeout(function() {
                            var el = $("passage-list").querySelector("[data-id=\x22" + pid + "\x22]");
                            if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
                        }, 200);
                    }
                });
            })(items[n]);
        }
        var resetBtn = $("btn-reset");
        if (resetBtn) {
            resetBtn.addEventListener("click", function() {
                if (confirm("确定要清空所有阅读记录吗？此操作不可撤销。")) {
                    resetStats();
                    renderStats();
                    renderOverallProgress();
                    renderChapterGrid();
                }
            });
        }
    }

    function statCard(value, label) {
        return '<div class="stat-card"><div class="stat-value">' + value + '</div><div class="stat-label">' + label + '</div></div>';
    }

    /* ===== 批注功能 ===== */
    var annotations = {};
    var ANNO_KEY = "lunyu-annotations";
    var editingAnnoId = null;
    var editingAnnoItemId = null;
    var editingSelectedText = null;

    function genAnnoId() {
        return Date.now().toString(36) + Math.random().toString(36).substr(2, 6);
    }

    function loadAnnotations() {
        try {
            annotations = JSON.parse(localStorage.getItem(ANNO_KEY) || "{}");
            for (var k in annotations) {
                if (!Array.isArray(annotations[k])) {
                    var old = annotations[k];
                    if (old && old.text) {
                        annotations[k] = [{
                            id: genAnnoId(),
                            selectedText: "",
                            note: old.text,
                            createdAt: old.updatedAt || Date.now(),
                            updatedAt: old.updatedAt || Date.now()
                        }];
                    } else {
                        delete annotations[k];
                    }
                }
            }
        }
        catch(e) { annotations = {}; }
    }
    function saveAnnotations() {
        try { localStorage.setItem(ANNO_KEY, JSON.stringify(annotations)); }
        catch(e) {}
    }
    function getAnnotations(id) {
        return annotations[id] || [];
    }
    function hasAnnotation(id) {
        return annotations[id] && annotations[id].length > 0;
    }
    function findAnnoItem(passageId, itemId) {
        var arr = annotations[passageId] || [];
        for (var i = 0; i < arr.length; i++) {
            if (arr[i].id === itemId) return arr[i];
        }
        return null;
    }
    function openAnnoModal(id, selectedText, annoItemId) {
        var found = findPassage(id);
        if (!found) return;
        editingAnnoId = id;
        editingAnnoItemId = annoItemId || null;
        editingSelectedText = selectedText || null;
        var preview = found.p.text;
        if (preview.length > 60) preview = preview.substring(0, 60) + "…";
        $("anno-passage-preview").textContent = displayText(preview);
        var existing = annoItemId ? findAnnoItem(id, annoItemId) : null;
        var ctxEl = $("anno-selected-context");
        var selText = selectedText || (existing && existing.selectedText);
        if (selText && ctxEl) {
            ctxEl.style.display = "block";
            $("anno-selected-text").textContent = displayText(selText);
        } else if (ctxEl) {
            ctxEl.style.display = "none";
        }
        $("anno-textarea").value = existing ? existing.note : "";
        $("anno-delete").style.display = existing ? "inline-flex" : "none";
        $("anno-overlay").classList.add("active");
        document.body.style.overflow = "hidden";
        setTimeout(function() { $("anno-textarea").focus(); }, 100);
    }
    function closeAnnoModal() {
        editingAnnoId = null;
        editingAnnoItemId = null;
        editingSelectedText = null;
        $("anno-overlay").classList.remove("active");
        document.body.style.overflow = "";
    }
    function saveAnnotation() {
        if (!editingAnnoId) return;
        var text = $("anno-textarea").value.trim();
        if (!annotations[editingAnnoId]) annotations[editingAnnoId] = [];
        var arr = annotations[editingAnnoId];
        if (editingAnnoItemId) {
            var item = findAnnoItem(editingAnnoId, editingAnnoItemId);
            if (item) {
                if (text) {
                    item.note = text;
                    if (editingSelectedText) item.selectedText = editingSelectedText;
                    item.updatedAt = Date.now();
                } else {
                    annotations[editingAnnoId] = arr.filter(function(a) { return a.id !== editingAnnoItemId; });
                }
            }
        } else {
            if (text) {
                arr.push({
                    id: genAnnoId(),
                    selectedText: editingSelectedText || "",
                    note: text,
                    createdAt: Date.now(),
                    updatedAt: Date.now()
                });
            }
        }
        if (annotations[editingAnnoId] && annotations[editingAnnoId].length === 0) {
            delete annotations[editingAnnoId];
        }
        saveAnnotations();
        closeAnnoModal();
        renderPassages();
        if (fullscreenId) updateFullscreenContent();
    }
    function deleteAnnotation() {
        if (!editingAnnoId) return;
        if (!confirm("确定要删除这条批注吗？")) return;
        if (editingAnnoItemId && annotations[editingAnnoId]) {
            annotations[editingAnnoId] = annotations[editingAnnoId].filter(function(a) {
                return a.id !== editingAnnoItemId;
            });
            if (annotations[editingAnnoId].length === 0) delete annotations[editingAnnoId];
        } else {
            delete annotations[editingAnnoId];
        }
        saveAnnotations();
        closeAnnoModal();
        renderPassages();
        if (fullscreenId) updateFullscreenContent();
    }

    /* ===== 繁简切换 ===== */
    function convertText(text, mode) {
        if (mode === "traditional") return s2t(text);
        return t2s(text);
    }
    function toggleFontMode() {
        fontMode = (fontMode === "simplified") ? "traditional" : "simplified";
        localStorage.setItem("lunyu-font-mode", fontMode);
        var btn = $("btn-font-toggle");
        if (btn) btn.textContent = (fontMode === "traditional") ? "简" : "繁";
        if (currentPage === "chapters") { renderChapterGrid(); renderOverallProgress(); }
        if (currentPage === "reading") { renderPassages(); renderReadingProgress(); }
        if (currentPage === "stats") renderStats();
        if (fullscreenId) updateFullscreenContent();
    }
    function displayText(text) {
        if (fontMode === "traditional") return s2t(text);
        return text;
    }
    function s2t(s) {
        var r = "";
        for (var i = 0; i < s.length; i++) {
            r += (S2T_MAP[s.charAt(i)] || s.charAt(i));
        }
        return r;
    }
    function t2s(s) {
        var r = "";
        for (var i = 0; i < s.length; i++) {
            r += (T2S_MAP[s.charAt(i)] || s.charAt(i));
        }
        return r;
    }

    /* ===== 全屏缩放 ===== */
    function updateZoomDisplay() {
        var pct = Math.round(zoomLevel * 100);
        var levelEl = $("fs-zoom-level");
        if (levelEl) levelEl.textContent = pct + "%";
        var textEl = $("fs-text");
        if (textEl) {
            textEl.style.fontSize = (2 * zoomLevel) + "rem";
            textEl.style.lineHeight = (2.2 * Math.sqrt(zoomLevel)) + "";
        }
    }
    function zoomIn() {
        zoomLevel = Math.min(zoomLevel + 0.2, 4.0);
        updateZoomDisplay();
    }
    function zoomOut() {
        zoomLevel = Math.max(zoomLevel - 0.2, 0.5);
        updateZoomDisplay();
    }
    function zoomFit() {
        // Calculate fit-to-screen zoom based on text length and viewport
        var found = findPassage(fullscreenId);
        if (!found) { zoomLevel = 1.0; updateZoomDisplay(); return; }
        var textLen = found.p.text.length;
        var viewportH = window.innerHeight;
        var viewportW = window.innerWidth;
        // Base font size 2rem = 32px. Estimate chars per line and lines needed.
        var maxFontSize = Math.min(viewportH / 6, viewportW / 8);
        var zoom = maxFontSize / 32;
        zoomLevel = Math.max(0.5, Math.min(zoom, 4.0));
        updateZoomDisplay();
    }
    function renderAnnotatedText(text, annoList) {
        var dt = displayText(text);
        if (!annoList || annoList.length === 0) return escapeHtml(dt);
        var sels = [];
        for (var i = 0; i < annoList.length; i++) {
            if (annoList[i].selectedText) {
                var s = displayText(annoList[i].selectedText);
                if (s && sels.indexOf(s) < 0) sels.push(s);
            }
        }
        if (sels.length === 0) return escapeHtml(dt);
        sels.sort(function(a, b) { return b.length - a.length; });
        var html = escapeHtml(dt);
        for (var j = 0; j < sels.length; j++) {
            var escaped = escapeHtml(sels[j]);
            var marker = "\u0001" + j + "\u0001";
            html = html.split(escaped).join(marker);
        }
        for (var k = 0; k < sels.length; k++) {
            var marker2 = "\u0001" + k + "\u0001";
            var escaped2 = escapeHtml(sels[k]);
            var replacement = '<mark class="anno-highlight">' + escaped2 + '</mark>';
            html = html.split(marker2).join(replacement);
        }
        return html;
    }
    function updateFullscreenContent() {
        var found = findPassage(fullscreenId);
        if (!found) return;
        var s = stats[fullscreenId] || { count: 0, lastOpen: 0, history: [] };
        $("fs-chapter").textContent = displayText(found.ch.title);
        $("fs-num").textContent = "第 " + found.p.idx + " 段";
        var annoList = getAnnotations(fullscreenId);
        $("fs-text").innerHTML = renderAnnotatedText(found.p.text, annoList);
        var fsMetaHtml =
            '<span>👁 打开 ' + s.count + ' 次</span>' +
            '<span>🕐 ' + (s.lastOpen ? formatTime(s.lastOpen) : '尚未打开') + '</span>';
        if (annoList.length > 0) {
            fsMetaHtml += '<span>📝 批注 ' + annoList.length + ' 条</span>';
        }
        $("fs-meta").innerHTML = fsMetaHtml;
        var annoEl = $("fs-annotation");
        if (annoEl) {
            if (annoList.length > 0) {
                var aHtml = '';
                for (var i = 0; i < annoList.length; i++) {
                    var a = annoList[i];
                    aHtml += '<div class="fs-anno-item" data-aid="' + a.id + '">';
                    aHtml += '<div class="fs-anno-header">📝 批注';
                    if (a.selectedText) {
                        aHtml += ' · <span class="fs-anno-sel">「' + escapeHtml(displayText(a.selectedText)) + '」</span>';
                    }
                    aHtml += '</div>';
                    aHtml += '<div class="fs-anno-text">' + escapeHtml(displayText(a.note)) + '</div>';
                    aHtml += '<div class="fs-anno-meta">更新于 ' + formatTime(a.updatedAt) + '</div>';
                    aHtml += '</div>';
                }
                annoEl.innerHTML = aHtml;
                annoEl.style.display = 'block';
                var aItems = annoEl.querySelectorAll(".fs-anno-item");
                for (var m = 0; m < aItems.length; m++) {
                    (function(item) {
                        item.addEventListener("click", function() {
                            openAnnoModal(fullscreenId, null, item.getAttribute("data-aid"));
                        });
                    })(aItems[m]);
                }
            } else {
                annoEl.innerHTML = '';
                annoEl.style.display = 'none';
            }
        }
        updateZoomDisplay();
    }

    /* ===== 选中文本批注 ===== */
    var fsSelBtn = null;
    function initFullscreenSelection() {
        fsSelBtn = $("fs-sel-btn");
        if (!fsSelBtn) return;
        fsSelBtn.addEventListener("mousedown", function(e) {
            e.preventDefault();
            e.stopPropagation();
        });
        fsSelBtn.addEventListener("click", function(e) {
            e.preventDefault();
            e.stopPropagation();
            var sel = window.getSelection();
            var selectedText = sel.toString().trim();
            if (selectedText && fullscreenId) {
                sel.removeAllRanges();
                fsSelBtn.style.display = "none";
                openAnnoModal(fullscreenId, selectedText);
            }
        });
        function checkSelection() {
            if (!fsSelBtn) return;
            var fsOverlay = $("fullscreen-overlay");
            if (!fsOverlay || !fsOverlay.classList.contains("active")) {
                fsSelBtn.style.display = "none";
                return;
            }
            var annoOverlay = $("anno-overlay");
            if (annoOverlay && annoOverlay.classList.contains("active")) {
                fsSelBtn.style.display = "none";
                return;
            }
            var splitOverlay = $("split-overlay");
            if (splitOverlay && splitOverlay.classList.contains("active")) {
                fsSelBtn.style.display = "none";
                return;
            }
            var sel = window.getSelection();
            if (!sel || sel.rangeCount === 0) {
                fsSelBtn.style.display = "none";
                return;
            }
            var selectedText = sel.toString().trim();
            if (!selectedText || selectedText.length === 0) {
                fsSelBtn.style.display = "none";
                return;
            }
            var range = sel.getRangeAt(0);
            var fsTextEl = $("fs-text");
            if (!fsTextEl) {
                fsSelBtn.style.display = "none";
                return;
            }
            var container = range.commonAncestorContainer;
            var isInside = (container === fsTextEl) || fsTextEl.contains(container);
            if (!isInside) {
                fsSelBtn.style.display = "none";
                return;
            }
            var rect = range.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
                fsSelBtn.style.display = "block";
                var btnWidth = 130;
                var btnHeight = 42;
                var left = rect.left + rect.width / 2 - btnWidth / 2;
                var top = rect.top - btnHeight - 8;
                if (top < 8) top = rect.bottom + 8;
                if (left < 8) left = 8;
                if (left + btnWidth > window.innerWidth - 8) left = window.innerWidth - btnWidth - 8;
                fsSelBtn.style.left = left + "px";
                fsSelBtn.style.top = top + "px";
            } else {
                fsSelBtn.style.display = "none";
            }
        }
        document.addEventListener("mouseup", function(e) {
            if (fsSelBtn && fsSelBtn.contains(e.target)) return;
            setTimeout(checkSelection, 1);
        });
        document.addEventListener("touchend", function() { setTimeout(checkSelection, 200); });
        document.addEventListener("selectionchange", function() {
            if ($("fullscreen-overlay") && $("fullscreen-overlay").classList.contains("active")) {
                setTimeout(checkSelection, 1);
            }
        });
    }
    function hideSelBtn() {
        if (fsSelBtn) fsSelBtn.style.display = "none";
    }

    /* ===== 版本检查 ===== */
    var APP_VERSION = "1.2.0";
    var versionCheckTimer = null;

    function compareVersion(a, b) {
        var pa = a.split("."), pb = b.split(".");
        for (var i = 0; i < Math.max(pa.length, pb.length); i++) {
            var na = parseInt(pa[i] || "0"), nb = parseInt(pb[i] || "0");
            if (na > nb) return 1;
            if (na < nb) return -1;
        }
        return 0;
    }
    function showUpdateToast(serverVersion) {
        var toast = $("update-toast");
        var desc = $("update-toast-desc");
        if (!toast) return;
        if (desc) desc.textContent = "当前 v" + APP_VERSION + " → 最新 v" + serverVersion + "，点击立即更新";
        toast.classList.remove("hidden");
        toast.classList.add("show");
    }
    function hideUpdateToast() {
        var toast = $("update-toast");
        if (!toast) return;
        toast.classList.add("hidden");
        toast.classList.remove("show");
    }
    async function checkForUpdate(manual) {
        try {
            var resp = await fetch(SERVER_URL + "/api/version", { cache: "no-cache", headers: { "ngrok-skip-browser-warning": "1" } });
            var data = await resp.json();
            var serverVersion = data.version;
            if (compareVersion(serverVersion, APP_VERSION) > 0) {
                showUpdateToast(serverVersion);
            } else {
                hideUpdateToast();
                if (manual && $("nav-version")) {
                    var orig = $("nav-version").textContent;
                    $("nav-version").textContent = "✓ 最新";
                    setTimeout(function() { $("nav-version").textContent = orig; }, 2000);
                }
            }
        } catch (err) {
            if (manual && $("nav-version")) {
                var orig2 = $("nav-version").textContent;
                $("nav-version").textContent = "✗ 无法检查";
                setTimeout(function() { $("nav-version").textContent = orig2; }, 2000);
            }
        }
    }
    function applyUpdate() {
        hideUpdateToast();
        if (caches) {
            caches.keys().then(function(names) {
                names.forEach(function(name) { caches.delete(name); });
            }).finally(function() { window.location.reload(true); });
        } else {
            window.location.reload(true);
        }
    }
    function startVersionCheck() {
        checkForUpdate(false);
        if (versionCheckTimer) clearInterval(versionCheckTimer);
        versionCheckTimer = setInterval(function() { checkForUpdate(false); }, 5 * 60 * 1000);
    }

    /* ===== 账号与同步 ===== */
    var authToken = localStorage.getItem("lunyu-auth-token") || "";
    var authUsername = localStorage.getItem("lunyu-auth-username") || "";
    (function(){var u=localStorage.getItem("lunyu-server-url");if(u&&u.indexOf("localhost")>=0){localStorage.removeItem("lunyu-server-url");}})();var SERVER_URL = localStorage.getItem("lunyu-server-url") || (window.location.protocol.startsWith("http") ? window.location.origin : "https://scanner-resolute-sensation.ngrok-free.dev");
    var authMode = "login";
    var isSyncing = false;

    function initAuth() {
        var savedUrl = localStorage.getItem("lunyu-server-url");
        var urlInput = $("auth-server-url");
        if (urlInput) urlInput.value = savedUrl || SERVER_URL || "https://scanner-resolute-sensation.ngrok-free.dev";
        updateAuthUI();
        if (authToken) {
            doSync();
        }
    }
    function updateAuthUI() {
        var loggedIn = !!authToken;
        var btnAccount = $("btn-account");
        var btnSync = $("btn-sync");
        var btnLogout = $("btn-logout");
        if (loggedIn) {
            btnAccount.classList.remove("hidden");
            var displayName = authUsername.length > 6 ? authUsername.substring(0, 6) + "…" : authUsername;
            btnAccount.querySelector(".btn-text").textContent = displayName;
            btnAccount.title = authUsername;
            btnSync.classList.remove("hidden");
            btnLogout.classList.remove("hidden");
        } else {
            btnAccount.classList.remove("hidden");
            btnAccount.querySelector(".btn-text").textContent = "登录";
            btnSync.classList.add("hidden");
            btnLogout.classList.add("hidden");
        }
    }
    function openAuthModal() {
        if (authToken) return;
        $("auth-modal").classList.remove("hidden");
        $("auth-error").classList.add("hidden");
        switchAuthTab("login");
        $("auth-username").focus();
    }
    function closeAuthModal() {
        $("auth-modal").classList.add("hidden");
        $("auth-username").value = "";
        $("auth-password").value = "";
        $("auth-confirm").value = "";
        $("auth-error").classList.add("hidden");
    }
    function switchAuthTab(tab) {
        authMode = tab;
        var tabs = document.querySelectorAll(".auth-tab");
        for (var i = 0; i < tabs.length; i++)
            tabs[i].classList.toggle("active", tabs[i].getAttribute("data-tab") === tab);
        var isRegister = (tab === "register");
        $("auth-confirm-group").classList.toggle("hidden", !isRegister);
        $("btn-auth-submit").textContent = isRegister ? "注册" : "登录";
        $("auth-error").classList.add("hidden");
    }
    function showAuthError(msg) {
        var el = $("auth-error");
        el.textContent = msg;
        el.classList.remove("hidden");
    }
    async function handleAuthSubmit() {
        var username = $("auth-username").value.trim();
        var password = $("auth-password").value;
        var serverUrl = $("auth-server-url").value.trim().replace(/\/$/, "");
        if (!username) { showAuthError("请输入用户名"); return; }
        if (!password) { showAuthError("请输入密码"); return; }
        if (!serverUrl) { showAuthError("请输入服务器地址"); return; }
        SERVER_URL = serverUrl;
        localStorage.setItem("lunyu-server-url", serverUrl);
        if (authMode === "register") {
            var confirm = $("auth-confirm").value;
            if (password !== confirm) { showAuthError("两次密码不一致"); return; }
        }
        var btn = $("btn-auth-submit");
        btn.disabled = true;
        btn.textContent = "请稍候...";
        try {
            var resp = await fetch(SERVER_URL + "/api/" + authMode, {
                method: "POST",
                headers: { "Content-Type": "application/json", "ngrok-skip-browser-warning": "1" },
                body: JSON.stringify({ username: username, password: password })
            });
            var data = await resp.json();
            if (!resp.ok) { showAuthError(data.error || "操作失败"); return; }
            authToken = data.token;
            authUsername = data.username;
            localStorage.setItem("lunyu-auth-token", authToken);
            localStorage.setItem("lunyu-auth-username", authUsername);
            closeAuthModal();
            updateAuthUI();
            await doSync();
        } catch (err) {
            showAuthError("无法连接服务器: " + err.message);
        } finally {
            btn.disabled = false;
            btn.textContent = (authMode === "register") ? "注册" : "登录";
        }
    }
    function doLogout() {
        if (!confirm("确定要退出登录吗？")) return;
        authToken = "";
        authUsername = "";
        localStorage.removeItem("lunyu-auth-token");
        localStorage.removeItem("lunyu-auth-username");
        updateAuthUI();
    }
    async function doSync() {
        if (!authToken) { openAuthModal(); return; }
        if (isSyncing) return;
        isSyncing = true;
        var syncBtn = $("btn-sync");
        var origText = syncBtn.querySelector(".btn-text").textContent;
        syncBtn.querySelector(".btn-text").textContent = "同步中...";
        try {
            var payload = {
                passageStats: stats,
                customSegments: customSegments,
                annotations: annotations,
                customBooks: customBooks,
                customChapters: customChapters,
                customPassages: customPassages
            };
            var resp = await fetch(SERVER_URL + "/api/sync", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": "Bearer " + authToken,
                    "ngrok-skip-browser-warning": "1"
                },
                body: JSON.stringify(payload)
            });
            var data = await resp.json();
            if (!resp.ok) throw new Error(data.error || "同步失败");
            applySyncData(data.data);
            syncBtn.querySelector(".btn-text").textContent = "已同步";
            setTimeout(function() { syncBtn.querySelector(".btn-text").textContent = "同步"; }, 2000);
        } catch (err) {
            syncBtn.querySelector(".btn-text").textContent = "失败";
            setTimeout(function() { syncBtn.querySelector(".btn-text").textContent = "同步"; }, 2000);
            if (err.message.indexOf("登录") >= 0 || err.message.indexOf("token") >= 0 || err.message.indexOf("过期") >= 0) {
                authToken = "";
                localStorage.removeItem("lunyu-auth-token");
                updateAuthUI();
            }
            alert("同步失败: " + err.message);
        } finally {
            isSyncing = false;
        }
    }
    function applySyncData(data) {
        if (!data) return;
        if (data.passageStats) {
            stats = data.passageStats;
            saveStats();
        }
        if (data.customSegments) {
            customSegments = data.customSegments;
            saveCustomSegments();
        }
        if (data.customBooks) {
            // Merge books by id (union, keep both local and remote)
            var bookById = {};
            for (var bi = 0; bi < customBooks.length; bi++) bookById[customBooks[bi].id] = customBooks[bi];
            for (var bi2 = 0; bi2 < data.customBooks.length; bi2++) {
                var rb = data.customBooks[bi2];
                var lb = bookById[rb.id];
                if (!lb) {
                    bookById[rb.id] = rb;
                } else {
                    // Merge chapters by num
                    var chByNum = {};
                    (lb.chapters || []).forEach(function(c) { chByNum[c.num] = c; });
                    (rb.chapters || []).forEach(function(c) { chByNum[c.num] = c; });
                    bookById[rb.id] = Object.assign({}, rb, { chapters: Object.values(chByNum) });
                }
            }
            customBooks = Object.keys(bookById).map(function(k) { return bookById[k]; });
            // Merge custom chapters by key then by num
            var rChapters = data.customChapters || {};
            var allChKeys = new Set([].concat(Object.keys(customChapters), Object.keys(rChapters)));
            var mergedChapters = {};
            allChKeys.forEach(function(key) {
                var lArr = Array.isArray(customChapters[key]) ? customChapters[key] : [];
                var rArr = Array.isArray(rChapters[key]) ? rChapters[key] : [];
                var byNum = {};
                lArr.forEach(function(c) { byNum[c.num] = c; });
                rArr.forEach(function(c) { byNum[c.num] = c; });
                var arr = Object.keys(byNum).map(function(k) { return byNum[k]; });
                if (arr.length > 0) mergedChapters[key] = arr;
            });
            customChapters = mergedChapters;
            // Merge custom passages by key then by id
            var rPassages = data.customPassages || {};
            var allPKeys = new Set([].concat(Object.keys(customPassages), Object.keys(rPassages)));
            var mergedPassages = {};
            allPKeys.forEach(function(key) {
                var lArr = Array.isArray(customPassages[key]) ? customPassages[key] : [];
                var rArr = Array.isArray(rPassages[key]) ? rPassages[key] : [];
                var byId = {};
                lArr.forEach(function(p) { byId[p.id] = p; });
                rArr.forEach(function(p) { byId[p.id] = p; });
                var arr = Object.keys(byId).map(function(k) { return byId[k]; });
                if (arr.length > 0) mergedPassages[key] = arr;
            });
            customPassages = mergedPassages;
            saveCustomBooks();
        }
        if (data.annotations) {
            for (var k in data.annotations) {
                var localArr = annotations[k] || [];
                var remoteArr = data.annotations[k] || [];
                if (!Array.isArray(localArr)) localArr = [];
                if (!Array.isArray(remoteArr)) remoteArr = [];
                var mergedById = {};
                for (var i = 0; i < localArr.length; i++) {
                    mergedById[localArr[i].id] = localArr[i];
                }
                for (var j = 0; j < remoteArr.length; j++) {
                    var r = remoteArr[j];
                    var l = mergedById[r.id];
                    if (!l || (r.updatedAt || 0) >= (l.updatedAt || 0)) {
                        mergedById[r.id] = r;
                    }
                }
                var mergedArr = [];
                for (var key in mergedById) {
                    mergedArr.push(mergedById[key]);
                }
                if (mergedArr.length > 0) {
                    annotations[k] = mergedArr;
                }
            }
            saveAnnotations();
        }
        if (currentPage === "chapters") { renderChapterGrid(); renderOverallProgress(); }
        if (currentPage === "reading") { renderPassages(); renderReadingProgress(); }
        if (currentPage === "bookshelf") renderBookshelf();
        if (currentPage === "chapters") { renderChapterGrid(); renderOverallProgress(); }
        if (currentPage === "stats") renderStats();
    }

    /* ===== 粒子背景 ===== */
    function initParticles() {
        var canvas = $("particle-canvas");
        if (!canvas) return;
        var ctx = canvas.getContext("2d");
        var particles = [];
        var colors = ["#D4AC0D", "#8D6E63", "#BCAAA4", "#A1887F"];
        function resize() {
            canvas.width = window.innerWidth;
            canvas.height = window.innerHeight;
        }
        resize();
        window.addEventListener("resize", resize);
        var count = Math.min(40, Math.floor(window.innerWidth / 30));
        for (var i = 0; i < count; i++) {
            particles.push({
                x: Math.random() * canvas.width,
                y: Math.random() * canvas.height,
                r: Math.random() * 3 + 1,
                vx: (Math.random() - 0.5) * 0.3,
                vy: -Math.random() * 0.4 - 0.1,
                color: colors[Math.floor(Math.random() * colors.length)],
                opacity: Math.random() * 0.3 + 0.1
            });
        }
        function animate() {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            for (var i = 0; i < particles.length; i++) {
                var p = particles[i];
                p.x += p.vx; p.y += p.vy;
                if (p.y < -10) { p.y = canvas.height + 10; p.x = Math.random() * canvas.width; }
                if (p.x < -10) p.x = canvas.width + 10;
                if (p.x > canvas.width + 10) p.x = -10;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                ctx.fillStyle = p.color;
                ctx.globalAlpha = p.opacity;
                ctx.fill();
            }
            ctx.globalAlpha = 1;
            requestAnimationFrame(animate);
        }
        animate();
    }

    /* ===== 事件绑定 ===== */
    function bindEvents() {
        var navBtns = document.querySelectorAll(".nav-btn");
        for (var i = 0; i < navBtns.length; i++) {
            (function(btn) {
                btn.addEventListener("click", function() {
                    navigateTo(btn.getAttribute("data-page"));
                });
            })(navBtns[i]);
        }
        $("btn-back").addEventListener("click", function() { navigateTo(currentPage === "reading" ? "chapters" : "bookshelf"); });
        $("passage-search").addEventListener("input", function(e) {
            searchQuery = e.target.value;
            expandedId = null;
            renderPassages();
        });
        $("btn-random").addEventListener("click", randomPassage);
        $("btn-edit").addEventListener("click", toggleEditMode);
        $("btn-reset-seg").addEventListener("click", resetSegments);
        $("split-close").addEventListener("click", closeSplitModal);
        $("split-cancel").addEventListener("click", closeSplitModal);
        $("split-confirm").addEventListener("click", confirmSplit);
        $("split-overlay").addEventListener("click", function(e) {
            if (e.target === this) closeSplitModal();
        });
        $("btn-account").addEventListener("click", function() {
            if (authToken) {
                if (confirm("已登录: " + authUsername + "\n确定要退出吗？")) doLogout();
            } else {
                openAuthModal();
            }
        });
        $("btn-sync").addEventListener("click", doSync);
        $("btn-logout").addEventListener("click", doLogout);
        $("btn-auth-submit").addEventListener("click", handleAuthSubmit);
        $("btn-auth-close").addEventListener("click", closeAuthModal);
        var authTabs = document.querySelectorAll(".auth-tab");
        for (var t = 0; t < authTabs.length; t++) {
            (function(tab) {
                tab.addEventListener("click", function() {
                    switchAuthTab(tab.getAttribute("data-tab"));
                });
            })(authTabs[t]);
        }
        $("auth-modal").addEventListener("click", function(e) {
            if (e.target === this) closeAuthModal();
        });
        $("anno-close").addEventListener("click", closeAnnoModal);
        if ($("book-save")) $("book-save").addEventListener("click", saveBookModal);
        if ($("book-cancel")) $("book-cancel").addEventListener("click", closeBookModal);
        if ($("book-close")) $("book-close").addEventListener("click", closeBookModal);
        if ($("chapter-close")) $("chapter-close").addEventListener("click", closeChapterModal);
        if ($("passage-close")) $("passage-close").addEventListener("click", closePassageModal);
        if ($("book-modal")) $("book-modal").addEventListener("click", function(e) { if (e.target === this) closeBookModal(); });
        if ($("chapter-save")) $("chapter-save").addEventListener("click", saveChapterModal);
        if ($("chapter-cancel")) $("chapter-cancel").addEventListener("click", closeChapterModal);
        if ($("chapter-modal")) $("chapter-modal").addEventListener("click", function(e) { if (e.target === this) closeChapterModal(); });
        if ($("passage-save")) $("passage-save").addEventListener("click", savePassageModal);
        if ($("passage-cancel")) $("passage-cancel").addEventListener("click", closePassageModal);
        if ($("passage-modal")) $("passage-modal").addEventListener("click", function(e) { if (e.target === this) closePassageModal(); });
        if ($("btn-add-passage")) $("btn-add-passage").addEventListener("click", openAddPassageModal);
        $("anno-cancel").addEventListener("click", closeAnnoModal);
        $("anno-save").addEventListener("click", saveAnnotation);
        $("anno-delete").addEventListener("click", deleteAnnotation);
        $("anno-overlay").addEventListener("click", function(e) {
            if (e.target === this) closeAnnoModal();
        });
        $("btn-font-toggle").addEventListener("click", toggleFontMode);
        $("fs-zoom-in").addEventListener("click", zoomIn);
        $("fs-zoom-out").addEventListener("click", zoomOut);
        $("fs-zoom-fit").addEventListener("click", zoomFit);
        var navVer = $("nav-version");
        if (navVer) navVer.addEventListener("click", function() { checkForUpdate(true); });
        var btnUpdateNow = $("btn-update-now");
        if (btnUpdateNow) btnUpdateNow.addEventListener("click", applyUpdate);
        var btnUpdateLater = $("btn-update-later");
        if (btnUpdateLater) btnUpdateLater.addEventListener("click", hideUpdateToast);
        $("fs-close").addEventListener("click", closeFullscreen);
        $("fs-prev").addEventListener("click", function() { fsNavigate(-1); });
        $("fs-next").addEventListener("click", function() { fsNavigate(1); });
        $("fullscreen-overlay").addEventListener("click", function(e) {
            if (e.target === this) closeFullscreen();
        });
        document.addEventListener("keydown", function(e) {
            if (e.key === "Escape") {
                if ($("anno-overlay").classList.contains("active")) closeAnnoModal();
                else if ($("split-overlay").classList.contains("active")) closeSplitModal();
                else if ($("fullscreen-overlay").classList.contains("active")) closeFullscreen();
            }
            else if ($("fullscreen-overlay").classList.contains("active") &&
                     !$("anno-overlay").classList.contains("active") &&
                     !$("split-overlay").classList.contains("active")) {
                if (e.key === "ArrowLeft") fsNavigate(-1);
                else if (e.key === "ArrowRight") fsNavigate(1);
            }
        });
    }

    /* ===== 初始化 ===== */
    function init() {
        loadStats();
        loadCustomSegments();
        loadAnnotations();
        loadCustomBooks();
        initAuth();
        bindEvents();
        initFullscreenSelection();
        renderBookshelf();
        var ftBtn = $("btn-font-toggle");
        if (ftBtn) ftBtn.textContent = (fontMode === "traditional") ? "简" : "繁";
        startVersionCheck();
        initParticles();
    }

    if (document.readyState === "loading")
        document.addEventListener("DOMContentLoaded", init);
    else init();
})();
