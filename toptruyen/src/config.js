var DEFAULT_DOMAIN = "https://www.toptruyenzone15.com";
var BASE_URL = DEFAULT_DOMAIN;
var USER_CUSTOM_DOMAIN = false;
var IS_AUTO_DOMAIN = true;
var HUB_URL = "";

var LS_DOMAIN_KEY = "toptruyen_live_domain";
var LS_TS_KEY = "toptruyen_domain_ts";
var DOMAIN_TTL_MS = 12 * 3600 * 1000;
var LS_FAIL_TS_KEY = "toptruyen_domain_fail_ts";
var DOMAIN_FAIL_COOLDOWN_MS = 10 * 60 * 1000;

function trimText(str) {
    if (str === null || str === undefined) return "";
    return String(str).replace(/^\s+|\s+$/g, "");
}

function cleanOrigin(url) {
    var s = trimText(url).replace(/\/+$/, "");
    if (!s) return "";
    if (s.indexOf("http://") !== 0 && s.indexOf("https://") !== 0) {
        s = "https://" + s;
    }
    var m = s.match(/^(https?:\/\/[^\/?#]+)/i);
    return m ? m[1].toLowerCase() : "";
}

try {
    if (typeof DOMAIN !== "undefined" && DOMAIN) {
        var domVal = cleanOrigin(DOMAIN);
        if (domVal) {
            BASE_URL = domVal;
            USER_CUSTOM_DOMAIN = (domVal !== cleanOrigin(DEFAULT_DOMAIN));
        }
    }
} catch (e) {}

try {
    if (typeof AUTO_DOMAIN !== "undefined" && AUTO_DOMAIN !== null && AUTO_DOMAIN !== "") {
        IS_AUTO_DOMAIN = String(AUTO_DOMAIN) === "true";
    }
} catch (e) {}

try {
    if (typeof DOMAIN_HUB !== "undefined" && DOMAIN_HUB) {
        var customHub = cleanOrigin(DOMAIN_HUB);
        if (customHub) {
            HUB_URL = customHub;
        }
    }
} catch (e) {}

function readLS(key) {
    try {
        if (typeof localStorage === "undefined") return "";
        return trimText(localStorage.getItem(key));
    } catch (e) {
        return "";
    }
}

function writeLS(key, val) {
    try {
        if (typeof localStorage === "undefined") return;
        localStorage.setItem(key, String(val));
    } catch (e) {}
}

if (IS_AUTO_DOMAIN && !USER_CUSTOM_DOMAIN) {
    var savedDom = cleanOrigin(readLS(LS_DOMAIN_KEY));
    if (savedDom) {
        BASE_URL = savedDom;
    }
}

var USER_EMAIL = "";
try {
    if (typeof EMAIL !== "undefined" && EMAIL) {
        USER_EMAIL = String(EMAIL).replace(/^\s+|\s+$/g, "");
    }
} catch (e) {}

var USER_PASSWORD = "";
try {
    if (typeof PASSWORD !== "undefined" && PASSWORD) {
        USER_PASSWORD = String(PASSWORD);
    }
} catch (e) {}

var IS_AUTO_LOGIN = true;
try {
    if (typeof AUTO_LOGIN !== "undefined" && AUTO_LOGIN !== null && AUTO_LOGIN !== "") {
        IS_AUTO_LOGIN = String(AUTO_LOGIN) === "true";
    }
} catch (e) {}

var LOGIN_CACHE_KEY = "toptruyen_login_sig";
var LOGIN_CACHE_TTL_MS = 6 * 3600 * 1000;

function isDomainTtlExpired() {
    var ts = parseInt(readLS(LS_TS_KEY) || "0", 10) || 0;
    if (!ts) return true;
    return (new Date().getTime() - ts) >= DOMAIN_TTL_MS;
}

function isDomainFailCooldownActive() {
    var ts = parseInt(readLS(LS_FAIL_TS_KEY) || "0", 10) || 0;
    if (!ts) return false;
    return (new Date().getTime() - ts) < DOMAIN_FAIL_COOLDOWN_MS;
}

function shouldRetryAutoDomain(res) {
    if (!IS_AUTO_DOMAIN || USER_CUSTOM_DOMAIN) return false;
    if (!res) return true;
    var st = res.status || 0;
    if (st >= 400 && st < 500) return false;
    return !res.ok;
}

function isTopTruyenHtml(html) {
    if (!html || html.length < 500) return false;
    var hasMarker = html.indexOf("item-manga") !== -1 ||
        html.indexOf("title-manga") !== -1 ||
        html.indexOf("list-chapter-dt") !== -1 ||
        html.indexOf("/truyen-tranh/") !== -1 ||
        html.indexOf("/tim-truyen") !== -1;
    if (!hasMarker) return false;
    return html.toLowerCase().indexOf("toptruyen") !== -1 || html.indexOf("item-manga") !== -1;
}

function probeTopTruyenOrigin(origin) {
    var target = cleanOrigin(origin);
    if (!target) return { ok: false, origin: "" };
    var res = null;
    try {
        res = fetch(target + "/", {
            headers: getHeaders(target + "/"),
            timeout: 10000
        });
    } catch (e) {
        res = null;
    }
    if (!res || !res.ok) return { ok: false, origin: "" };
    var html = "";
    try {
        html = res.text() || "";
    } catch (e) {
        html = "";
    }
    if (!isTopTruyenHtml(html)) return { ok: false, origin: "" };
    var finalOrigin = cleanOrigin(res.url || target) || target;
    return { ok: true, origin: finalOrigin };
}

function extractOriginFromHub(hubUrl) {
    if (!hubUrl) return "";
    var res = null;
    try {
        res = fetch(hubUrl + "/", {
            headers: getHeaders(hubUrl + "/"),
            timeout: 12000
        });
    } catch (e) {
        res = null;
    }
    if (!res || !res.ok) return "";
    var finalOrig = cleanOrigin(res.url || "");
    if (finalOrig && finalOrig !== cleanOrigin(hubUrl) && finalOrig.indexOf("toptruyen") !== -1) {
        return finalOrig;
    }
    var html = "";
    try {
        html = res.text() || "";
    } catch (e) {
        html = "";
    }
    if (!html) return "";
    try {
        var doc = Html.parse(html);
        var linkEl = doc.select("a[href*=toptruyen]").first();
        if (linkEl) {
            var c1 = cleanOrigin(linkEl.attr("href"));
            if (c1) return c1;
        }
        var ogEl = doc.select("meta[property=\"og:url\"]").first();
        if (ogEl) {
            var c2 = cleanOrigin(ogEl.attr("content"));
            if (c2 && c2.indexOf("toptruyen") !== -1) return c2;
        }
    } catch (e) {}
    var m = html.match(/https?:\/\/(?:www\.)?toptruyen[a-z0-9.-]+/i);
    return m ? cleanOrigin(m[0]) : "";
}

function buildTopTruyenCandidates() {
    var candidates = [];
    var seen = {};
    function addCand(orig) {
        var c = cleanOrigin(orig);
        if (!c || seen[c]) return;
        seen[c] = true;
        candidates.push(c);
    }

    var zoneMatch = (BASE_URL + " " + DEFAULT_DOMAIN).match(/toptruyenzone(\d+)/i);
    var baseNum = zoneMatch ? parseInt(zoneMatch[1], 10) : 15;
    if (isNaN(baseNum) || baseNum < 1) baseNum = 15;

    var i;
    for (i = 1; i <= 6; i++) {
        addCand("https://www.toptruyenzone" + (baseNum + i) + ".com");
    }
    if (baseNum > 1) {
        addCand("https://www.toptruyenzone" + (baseNum - 1) + ".com");
    }
    addCand("https://www.toptruyen.net");
    addCand("https://toptruyen.net");
    return candidates;
}

function resolveTopTruyenDomain(force) {
    if (!force && (!isDomainTtlExpired() || isDomainFailCooldownActive())) {
        return { ok: true, cached: true, baseUrl: BASE_URL, changed: false, message: "Domain: " + BASE_URL };
    }

    var prevBase = BASE_URL;
    var resolved = "";
    var tried = {};

    function tryOrigin(orig) {
        var c = cleanOrigin(orig);
        if (!c || tried[c]) return "";
        tried[c] = true;
        var p = probeTopTruyenOrigin(c);
        return p.ok ? p.origin : "";
    }

    if (HUB_URL) {
        var hubOrigin = extractOriginFromHub(HUB_URL);
        if (hubOrigin) {
            resolved = tryOrigin(hubOrigin);
        }
    }

    if (!resolved) {
        resolved = tryOrigin(BASE_URL);
    }
    if (!resolved && cleanOrigin(DEFAULT_DOMAIN) !== cleanOrigin(BASE_URL)) {
        resolved = tryOrigin(DEFAULT_DOMAIN);
    }
    if (!resolved) {
        var candidates = buildTopTruyenCandidates();
        for (var i = 0; i < candidates.length; i++) {
            resolved = tryOrigin(candidates[i]);
            if (resolved) break;
        }
    }

    if (!resolved) {
        writeLS(LS_FAIL_TS_KEY, String(new Date().getTime()));
        return {
            ok: false,
            baseUrl: BASE_URL,
            changed: false,
            message: "Không tìm thấy domain TopTruyen đang hoạt động (đã kiểm tra " + BASE_URL + " và các domain dự phòng)"
        };
    }

    if (!USER_CUSTOM_DOMAIN) {
        BASE_URL = resolved;
        writeLS(LS_DOMAIN_KEY, BASE_URL);
    }
    writeLS(LS_TS_KEY, String(new Date().getTime()));
    writeLS(LS_FAIL_TS_KEY, "0");

    var changed = (BASE_URL !== prevBase);
    if (changed) {
        clearLoginCache();
    }

    return {
        ok: true,
        baseUrl: BASE_URL,
        changed: changed,
        message: "Domain: " + BASE_URL + (changed ? " (đã cập nhật mới)" : " (đang hoạt động)")
    };
}

function normalizeUrl(url) {
    if (!url) return BASE_URL;
    var s = trimText(url);
    if (s.indexOf("//") === 0) {
        s = "https:" + s;
    }
    if (s.indexOf("http://") !== 0 && s.indexOf("https://") !== 0) {
        if (s.charAt(0) !== "/") s = "/" + s;
        s = BASE_URL + s;
    } else {
        s = s.replace(/^https?:\/\/[^\/]+/i, BASE_URL);
    }
    if (s.length > BASE_URL.length + 1 && s.charAt(s.length - 1) === "/") {
        s = s.slice(0, -1);
    }
    return s;
}

function extractPath(url) {
    if (!url) return "/";
    var s = trimText(url);
    if (s.indexOf("http://") === 0 || s.indexOf("https://") === 0) {
        s = s.replace(/^https?:\/\/[^\/]+/i, "");
    }
    if (!s || s.charAt(0) !== "/") {
        s = "/" + s;
    }
    return s;
}

function fixImgUrl(url) {
    var s = trimText(url);
    if (!s) return "";
    if (s.indexOf("//") === 0) {
        return "https:" + s;
    }
    if (s.indexOf("http://") === 0 || s.indexOf("https://") === 0) {
        return s;
    }
    if (s.charAt(0) !== "/") s = "/" + s;
    return BASE_URL + s;
}

function getHeaders(referer) {
    return {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Referer": referer || (BASE_URL + "/")
    };
}

function getLoginCache() {
    try {
        if (typeof cacheStorage === "undefined") return null;
        var raw = cacheStorage.getItem(LOGIN_CACHE_KEY);
        if (!raw) return null;
        return JSON.parse(raw);
    } catch (e) {
        return null;
    }
}

function setLoginCache() {
    try {
        if (typeof cacheStorage === "undefined") return;
        cacheStorage.setItem(LOGIN_CACHE_KEY, JSON.stringify({
            u: BASE_URL,
            e: USER_EMAIL,
            t: new Date().getTime()
        }));
    } catch (e) {}
}

function clearLoginCache() {
    try {
        if (typeof cacheStorage === "undefined") return;
        cacheStorage.removeItem(LOGIN_CACHE_KEY);
    } catch (e) {}
}

function getCookieNames() {
    try {
        if (typeof localCookie === "undefined") return "n/a";
        var raw = String(localCookie.getCookie() || "");
        if (!raw) return "empty";
        var parts = raw.split(";");
        var names = [];
        var i;
        for (i = 0; i < parts.length; i++) {
            var kv = trimText(parts[i]);
            var eq = kv.indexOf("=");
            if (eq > 0) names.push(kv.slice(0, eq));
        }
        return names.join(",");
    } catch (e) {
        return "err";
    }
}

function syncCookieFromRes(res) {
    try {
        if (!res || typeof localCookie === "undefined") return;
        var sc = res.header("set-cookie");
        if (sc) {
            localCookie.setCookie(sc);
        }
    } catch (e) {}
}

function checkLoggedIn() {
    var res = null;
    try {
        res = fetch(BASE_URL + "/header-login", {
            headers: getHeaders(BASE_URL + "/"),
            timeout: 20000
        });
    } catch (e) {
        res = null;
    }
    if (!res || !res.ok) return false;
    var body = "";
    try {
        body = res.text() || "";
    } catch (e) {
        body = "";
    }
    if (!body) return false;
    if (body.indexOf("info-user-login") !== -1) return true;
    var hasLoginLink = body.indexOf("btn-login") !== -1 || body.indexOf("/login\"") !== -1 || body.indexOf("/login'") !== -1;
    if (hasLoginLink) return false;
    return body.indexOf("/logout") !== -1 || body.indexOf("btn-logout") !== -1 || body.indexOf("thong-tin-tai-khoan") !== -1;
}

function loginViaBrowser() {
    if (typeof Engine === "undefined" || !Engine || typeof Engine.newBrowser !== "function") {
        return null;
    }
    var browser = null;
    try {
        browser = Engine.newBrowser();
        var loginUrl = BASE_URL + "/login";
        console.log("[Browser] Mở " + loginUrl);
        var doc = browser.launch(loginUrl, 15000);

        if (doc && doc.select("form input[name=\"password\"]").isEmpty()) {
            console.log("[Browser] Đã đăng nhập sẵn trên WebView");
            browser.close();
            browser = null;
            if (checkLoggedIn()) {
                setLoginCache();
                return { ok: true, message: "Đã đăng nhập sẵn (" + USER_EMAIL + ")" };
            }
        }

        if (!browser) {
            browser = Engine.newBrowser();
            browser.launch(loginUrl, 15000);
        }

        var submitJs = "(function(){" +
            "var p=document.querySelector('form input[name=\"password\"]');" +
            "if(!p)return 'no_form';" +
            "var form=p.form||document.querySelector('form');" +
            "var e=form?form.querySelector('input[name=\"email\"]'):null;" +
            "var r=form?form.querySelector('input[name=\"remember\"]'):null;" +
            "if(e)e.value=" + JSON.stringify(USER_EMAIL) + ";" +
            "p.value=" + JSON.stringify(USER_PASSWORD) + ";" +
            "if(r)r.checked=true;" +
            "if(form){form.submit();return 'submitted';}" +
            "return 'no_form';" +
        "})()";

        var submitRes = trimText(browser.callJs(submitJs, 5000).text());
        console.log("[Browser] submit=" + submitRes);
        if (submitRes !== "submitted") {
            browser.close();
            return { ok: false, message: "Không tìm thấy form đăng nhập trong WebView (" + submitRes + ")" };
        }

        var afterDoc = browser.html(5000);
        var afterTitle = afterDoc ? trimText(afterDoc.select("title").text()) : "";
        var stillOnLogin = afterDoc ? !afterDoc.select("form input[name=\"password\"]").isEmpty() : false;
        var errText = "";
        if (afterDoc && stillOnLogin) {
            var errEl = afterDoc.select(".login-box-body .text-danger, form .text-danger, .text-danger, .alert-danger").first();
            if (errEl) errText = trimText(errEl.text());
        }

        console.log("[Browser] afterTitle=" + afterTitle.slice(0, 40) + ", stillOnLogin=" + stillOnLogin + ", cookies=" + getCookieNames());
        browser.close();
        browser = null;

        if (stillOnLogin && errText) {
            clearLoginCache();
            return { ok: false, message: errText };
        }

        var headerOk = checkLoggedIn();
        console.log("[Browser] headerOk=" + headerOk + ", cookies=" + getCookieNames());
        if (headerOk) {
            setLoginCache();
            return {
                ok: true,
                message: "Đăng nhập thành công qua WebView (" + USER_EMAIL + ")"
            };
        }

        clearLoginCache();
        return { ok: false, message: "Đăng nhập WebView chưa xác nhận được phiên (stillOnLogin=" + stillOnLogin + ", cookies=" + getCookieNames() + ")" };
    } catch (e) {
        try {
            if (browser) browser.close();
        } catch (ce) {}
        console.log("[Browser] lỗi: " + e);
        return null;
    }
}

function ensureLogin(force) {
    if (!USER_EMAIL || !USER_PASSWORD) {
        return { ok: false, skipped: true, message: "Chưa cấu hình Email và Mật khẩu trong cài đặt tiện ích" };
    }
    if (!force && !IS_AUTO_LOGIN) {
        return { ok: false, skipped: true, message: "Tự động đăng nhập đang tắt" };
    }

    if (!force) {
        var cached = getLoginCache();
        if (cached && cached.u === BASE_URL && cached.e === USER_EMAIL) {
            if (new Date().getTime() - (cached.t || 0) < LOGIN_CACHE_TTL_MS) {
                return { ok: true, cached: true, message: "Đã có phiên đăng nhập" };
            }
        }
    }

    // Prefer Headless WebView login so Android CookieManager persists remember_web_* for both app browser and fetch()
    var browserResult = loginViaBrowser();
    if (browserResult !== null) {
        return browserResult;
    }

    var loginUrl = BASE_URL + "/login";
    console.log("GET " + loginUrl);
    var pageRes = fetch(loginUrl, {
        headers: getHeaders(BASE_URL + "/"),
        timeout: 30000
    });
    if (!pageRes || !pageRes.ok) {
        return { ok: false, message: "Không tải được trang đăng nhập (HTTP " + (pageRes ? pageRes.status : 0) + ")" };
    }
    syncCookieFromRes(pageRes);

    if (pageRes.url && pageRes.url.indexOf("/login") === -1) {
        if (checkLoggedIn()) {
            setLoginCache();
            return { ok: true, message: "Đã đăng nhập sẵn" };
        }
    }

    var doc = pageRes.html();
    var tokenEl = doc.select("input[name=\"_token\"]").first();
    var csrfToken = tokenEl ? trimText(tokenEl.attr("value")) : "";
    if (!csrfToken) {
        var metaEl = doc.select("meta[name=\"csrf-token\"]").first();
        csrfToken = metaEl ? trimText(metaEl.attr("content")) : "";
    }
    if (!csrfToken) {
        return { ok: false, message: "Không tìm thấy CSRF _token trên trang đăng nhập" };
    }

    var postUrl = pageRes.url || loginUrl;
    var postOrigin = postUrl.replace(/^(https?:\/\/[^\/]+).*$/i, "$1");
    var postHeaders = getHeaders(postUrl);
    postHeaders["Origin"] = postOrigin;
    postHeaders["Content-Type"] = "application/x-www-form-urlencoded";
    postHeaders["Accept"] = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";

    var formBody = "_token=" + encodeURIComponent(csrfToken) +
        "&email=" + encodeURIComponent(USER_EMAIL) +
        "&password=" + encodeURIComponent(USER_PASSWORD) +
        "&remember=1";

    console.log("POST " + postUrl + " (tokenLen=" + csrfToken.length + ", cookies=" + getCookieNames() + ")");
    var postRes = fetch(postUrl, {
        method: "POST",
        headers: postHeaders,
        body: formBody,
        timeout: 30000
    });
    if (!postRes) {
        return { ok: false, message: "Không nhận được phản hồi khi đăng nhập" };
    }
    syncCookieFromRes(postRes);

    var postErr = "";
    if (postRes.ok) {
        try {
            var postDoc = postRes.html();
            var errEl = postDoc.select(".login-box-body .text-danger, form .text-danger, .text-danger, .alert-danger, .invalid-feedback, .help-block strong").first();
            if (errEl) postErr = trimText(errEl.text());
        } catch (e) {}
    }

    var headerOk = checkLoggedIn();
    console.log("POST status=" + postRes.status + ", headerOk=" + headerOk + (postErr ? (", err=" + postErr) : ""));
    if (headerOk) {
        setLoginCache();
        return { ok: true, message: "Đăng nhập thành công (" + USER_EMAIL + ")" };
    }

    clearLoginCache();
    return {
        ok: false,
        message: postErr || ("Đăng nhập chưa lưu được phiên (HTTP " + postRes.status + ", cookies=" + getCookieNames() + ")")
    };
}

function fetchDoc(url, requireAuth) {
    if (IS_AUTO_DOMAIN && !USER_CUSTOM_DOMAIN && isDomainTtlExpired() && !isDomainFailCooldownActive()) {
        resolveTopTruyenDomain(false);
    }

    if (requireAuth && IS_AUTO_LOGIN && USER_EMAIL && USER_PASSWORD) {
        ensureLogin(false);
    }

    var targetUrl = normalizeUrl(url);
    var res = null;
    try {
        res = fetch(targetUrl, {
            headers: getHeaders(BASE_URL + "/"),
            timeout: 30000
        });
    } catch (e) {
        res = null;
    }

    if (shouldRetryAutoDomain(res) && !isDomainFailCooldownActive()) {
        var prevBase = BASE_URL;
        var domRes = resolveTopTruyenDomain(true);
        if (domRes.ok && domRes.changed && BASE_URL !== prevBase) {
            targetUrl = normalizeUrl(url);
            try {
                res = fetch(targetUrl, {
                    headers: getHeaders(BASE_URL + "/"),
                    timeout: 30000
                });
            } catch (e) {
                res = null;
            }
        }
    }

    if (!res || !res.ok) {
        return { ok: false, error: "HTTP " + (res ? res.status : 0) };
    }

    if (IS_AUTO_DOMAIN && !USER_CUSTOM_DOMAIN && res.url && res.url.indexOf("/login") === -1) {
        var liveOrigin = cleanOrigin(res.url);
        if (liveOrigin && liveOrigin !== BASE_URL && liveOrigin.indexOf("toptruyen") !== -1) {
            BASE_URL = liveOrigin;
            writeLS(LS_DOMAIN_KEY, BASE_URL);
            writeLS(LS_TS_KEY, String(new Date().getTime()));
            clearLoginCache();
        }
    }

    if (res.url && res.url.indexOf("/login") !== -1) {
        if (USER_EMAIL && USER_PASSWORD) {
            clearLoginCache();
            var loginRes = ensureLogin(true);
            if (loginRes.ok) {
                res = fetch(targetUrl, {
                    headers: getHeaders(BASE_URL + "/"),
                    timeout: 30000
                });
                if (!res || !res.ok) {
                    return { ok: false, error: "HTTP " + (res ? res.status : 0) };
                }
            } else {
                return { ok: false, error: loginRes.message };
            }
        }
        if (requireAuth && res.url && res.url.indexOf("/login") !== -1) {
            return { ok: false, error: "Cần đăng nhập để xem mục này (nhập Email & Mật khẩu trong cài đặt hoặc đăng nhập qua trình duyệt)" };
        }
    }

    return {
        ok: true,
        doc: res.html(),
        url: targetUrl,
        finalUrl: res.url || targetUrl
    };
}

function parseComicList(doc) {
    var items = [];
    var seen = {};
    var els = doc.select(".item-manga");
    var i;
    for (i = 0; i < els.size(); i++) {
        var el = els.get(i);
        var titleLink = el.select(".caption h3 a.title-manga").first();
        if (!titleLink || !trimText(titleLink.attr("href"))) {
            titleLink = el.select(".image-item a").first();
        }
        if (!titleLink) continue;

        var name = trimText(titleLink.text() || titleLink.attr("title"));
        var rawHref = trimText(titleLink.attr("href"));
        if (!name || !rawHref) continue;

        var link = normalizeUrl(rawHref);
        if (seen[link]) continue;
        seen[link] = true;

        var imgEl = el.select(".image-item img").first();
        var cover = imgEl
            ? fixImgUrl(imgEl.attr("data-original") || imgEl.attr("data-src") || imgEl.attr("src"))
            : "";

        var chapEl = el.select(".caption li.chapter-detail a.chapter").first();
        var timeEl = el.select(".caption li.chapter-detail i.time").first();
        var desc = chapEl ? trimText(chapEl.text()) : "";
        var chapTime = timeEl ? trimText(timeEl.text()) : "";
        if (desc && chapTime) {
            desc = desc + " (" + chapTime + ")";
        }

        var tag = "";
        if (!el.select(".icon-hot, .label-hot").isEmpty()) {
            tag = "Hot";
        }

        items.push({
            name: name,
            link: link,
            cover: cover,
            description: desc,
            tag: tag,
            host: BASE_URL
        });
    }
    return items;
}

function parseNextPage(doc, currentPage) {
    var nextEl = doc.select("ul.pagination li.active + li a.page-link").first();
    if (!nextEl || !trimText(nextEl.attr("href"))) {
        nextEl = doc.select("ul.pagination a[rel=next]").first();
    }
    if (nextEl && trimText(nextEl.attr("href"))) {
        return String(currentPage + 1);
    }
    return "";
}
