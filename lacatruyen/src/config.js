var DEFAULT_DOMAIN = "https://lacatruyen.space";
var BASE_URL = DEFAULT_DOMAIN;
var USER_CUSTOM_DOMAIN = false;
var IS_AUTO_DOMAIN = true;
var HUB_URL = "";

var LS_DOMAIN_KEY = "lacatruyen_live_domain";
var LS_TS_KEY = "lacatruyen_domain_ts";
var DOMAIN_TTL_MS = 12 * 3600 * 1000;
var LS_FAIL_TS_KEY = "lacatruyen_domain_fail_ts";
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

var USER_TOKEN = "";
try {
    if (typeof TOKEN !== "undefined" && TOKEN) {
        USER_TOKEN = String(TOKEN).replace(/^\s+|\s+$/g, "");
    }
} catch (e) {}

var IMAGE_BASE = "https://cms.metruyen.com/storage/uploads";
var RAW_MAIN_KEY = "T5Hr41U5jKTTrtUOXdYZnyx3wjZEKUoxv16Clwwu4D5zIbd0-q9sdfh";
var MAIN_KEY_CACHE = "";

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

function isLaCaHtml(html) {
    if (!html || html.indexOf("__NEXT_DATA__") === -1) return false;
    var lower = html.toLowerCase();
    return lower.indexOf("lacatruyen") !== -1 ||
        lower.indexOf("cms.metruyen.com") !== -1 ||
        html.indexOf("\"storyExists\"") !== -1 ||
        html.indexOf("\"categories\"") !== -1 ||
        html.indexOf("\"story_slug\"") !== -1;
}

function probeLaCaOrigin(origin) {
    var target = cleanOrigin(origin);
    if (!target) return { ok: false, origin: "", status: 0 };
    var res = null;
    try {
        res = fetch(target + "/", {
            headers: {
                "User-Agent": "Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
                "Referer": target + "/"
            },
            timeout: 10000
        });
    } catch (e) {
        res = null;
    }
    var status = res ? res.status : 0;
    if (!res || !res.ok) return { ok: false, origin: "", status: status };
    var html = "";
    try {
        html = res.text() || "";
    } catch (e) {
        html = "";
    }
    if (!isLaCaHtml(html)) return { ok: false, origin: "", status: status };
    var finalOrigin = cleanOrigin(res.url || target) || target;
    return { ok: true, origin: finalOrigin, status: status };
}

function extractLaCaOriginFromHub(hubUrl) {
    if (!hubUrl) return "";
    var res = null;
    try {
        res = fetch(hubUrl + "/", {
            headers: {
                "User-Agent": "Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
                "Referer": hubUrl + "/"
            },
            timeout: 12000
        });
    } catch (e) {
        res = null;
    }
    if (!res || !res.ok) return "";
    var finalOrig = cleanOrigin(res.url || "");
    if (finalOrig && finalOrig !== cleanOrigin(hubUrl) && finalOrig.indexOf("lacatruyen") !== -1) {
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
        var linkEl = doc.select("a[href*=lacatruyen]").first();
        if (linkEl) {
            var c1 = cleanOrigin(linkEl.attr("href"));
            if (c1) return c1;
        }
        var ogEl = doc.select("meta[property=\"og:url\"]").first();
        if (ogEl) {
            var c2 = cleanOrigin(ogEl.attr("content"));
            if (c2 && c2.indexOf("lacatruyen") !== -1) return c2;
        }
    } catch (e) {}
    var m = html.match(/https?:\/\/(?:www\.)?lacatruyen\.[a-z0-9.-]+/i);
    return m ? cleanOrigin(m[0]) : "";
}

function resolveLaCaDomain(force, debugLog) {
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
        var p = probeLaCaOrigin(c);
        if (debugLog) {
            console.log("Probe " + c + " -> " + (p.ok ? ("OK (" + p.origin + ")") : ("FAIL HTTP " + p.status)));
        }
        return p.ok ? p.origin : "";
    }

    if (HUB_URL) {
        var hubOrigin = extractLaCaOriginFromHub(HUB_URL);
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
        var tlds = ["space", "email", "com", "net", "vn", "me", "xyz", "org", "info", "site", "online", "store", "club", "vip", "pro", "top"];
        for (var i = 0; i < tlds.length; i++) {
            resolved = tryOrigin("https://lacatruyen." + tlds[i]);
            if (resolved) break;
        }
    }

    if (!resolved) {
        writeLS(LS_FAIL_TS_KEY, String(new Date().getTime()));
        return {
            ok: false,
            baseUrl: BASE_URL,
            changed: false,
            message: "Không tìm thấy domain La Cà Truyện đang hoạt động (đã kiểm tra " + BASE_URL + " và các đuôi miền dự phòng)"
        };
    }

    if (!USER_CUSTOM_DOMAIN) {
        BASE_URL = resolved;
        writeLS(LS_DOMAIN_KEY, BASE_URL);
    }
    writeLS(LS_TS_KEY, String(new Date().getTime()));
    writeLS(LS_FAIL_TS_KEY, "0");

    var changed = (BASE_URL !== prevBase);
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

function buildCover(img) {
    if (!img) return "";
    var s = trimText(img);
    if (!s) return "";
    if (s.indexOf("http://") === 0 || s.indexOf("https://") === 0) {
        return s;
    }
    if (s.charAt(0) === "/") {
        return BASE_URL + s;
    }
    return IMAGE_BASE + "/" + s;
}

function getHeaders(isJson) {
    var headers = {
        "User-Agent": "Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
        "Referer": BASE_URL + "/"
    };
    if (isJson) {
        headers["Content-Type"] = "application/json";
        headers["Accept"] = "application/json";
    }
    if (USER_TOKEN) {
        headers["Cookie"] = "token=" + USER_TOKEN;
    }
    return headers;
}

function apiGet(path) {
    if (IS_AUTO_DOMAIN && !USER_CUSTOM_DOMAIN && isDomainTtlExpired() && !isDomainFailCooldownActive()) {
        resolveLaCaDomain(false);
    }
    var res = null;
    try {
        res = fetch(BASE_URL + "/api/" + path, {
            headers: getHeaders(false),
            timeout: 30000
        });
    } catch (e) {
        res = null;
    }
    if (shouldRetryAutoDomain(res) && !isDomainFailCooldownActive()) {
        var prevBase = BASE_URL;
        var domRes = resolveLaCaDomain(true);
        if (domRes.ok && domRes.changed && BASE_URL !== prevBase) {
            try {
                res = fetch(BASE_URL + "/api/" + path, {
                    headers: getHeaders(false),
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
    try {
        return { ok: true, data: res.json() };
    } catch (e) {
        return { ok: false, error: "Invalid JSON: " + e };
    }
}

function apiPost(path, bodyObj) {
    if (IS_AUTO_DOMAIN && !USER_CUSTOM_DOMAIN && isDomainTtlExpired() && !isDomainFailCooldownActive()) {
        resolveLaCaDomain(false);
    }
    var bodyStr = JSON.stringify(bodyObj);
    var res = null;
    try {
        res = fetch(BASE_URL + "/api/" + path, {
            method: "POST",
            headers: getHeaders(true),
            body: bodyStr,
            timeout: 30000
        });
    } catch (e) {
        res = null;
    }
    if (shouldRetryAutoDomain(res) && !isDomainFailCooldownActive()) {
        var prevBase = BASE_URL;
        var domRes = resolveLaCaDomain(true);
        if (domRes.ok && domRes.changed && BASE_URL !== prevBase) {
            try {
                res = fetch(BASE_URL + "/api/" + path, {
                    method: "POST",
                    headers: getHeaders(true),
                    body: bodyStr,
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
    try {
        return { ok: true, data: res.json() };
    } catch (e) {
        return { ok: false, error: "Invalid JSON: " + e };
    }
}

function fetchNextData(url) {
    if (IS_AUTO_DOMAIN && !USER_CUSTOM_DOMAIN && isDomainTtlExpired() && !isDomainFailCooldownActive()) {
        resolveLaCaDomain(false);
    }
    var targetUrl = normalizeUrl(url);
    var res = null;
    try {
        res = fetch(targetUrl, {
            headers: getHeaders(false),
            timeout: 30000
        });
    } catch (e) {
        res = null;
    }
    if (shouldRetryAutoDomain(res) && !isDomainFailCooldownActive()) {
        var prevBase = BASE_URL;
        var domRes = resolveLaCaDomain(true);
        if (domRes.ok && domRes.changed && BASE_URL !== prevBase) {
            targetUrl = normalizeUrl(url);
            try {
                res = fetch(targetUrl, {
                    headers: getHeaders(false),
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
    if (IS_AUTO_DOMAIN && !USER_CUSTOM_DOMAIN && res.url) {
        var liveOrigin = cleanOrigin(res.url);
        if (liveOrigin && liveOrigin !== BASE_URL && liveOrigin.indexOf("lacatruyen") !== -1) {
            BASE_URL = liveOrigin;
            writeLS(LS_DOMAIN_KEY, BASE_URL);
            writeLS(LS_TS_KEY, String(new Date().getTime()));
            targetUrl = normalizeUrl(targetUrl);
        }
    }
    var html = res.text();
    if (!html) {
        return { ok: false, error: "Empty HTML response" };
    }
    var raw = "";
    try {
        var doc = Html.parse(html);
        var el = doc.select("script#__NEXT_DATA__").first();
        if (el) {
            raw = el.html() || el.text();
        }
    } catch (e) {}
    if (!raw) {
        // Regex fallback for embedded Next.js SSR JSON state when DOM script content is empty
        var m = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
        if (m && m[1]) {
            raw = m[1];
        }
    }
    if (!raw) {
        return { ok: false, error: "Không tìm thấy __NEXT_DATA__" };
    }
    try {
        var parsed = JSON.parse(raw);
        var pageProps = parsed && parsed.props ? parsed.props.pageProps : null;
        if (!pageProps) {
            return { ok: false, error: "Thiếu dữ liệu trang" };
        }
        return { ok: true, data: pageProps, url: targetUrl };
    } catch (e) {
        return { ok: false, error: "Lỗi JSON trang: " + e };
    }
}

function mapStoryItem(item) {
    if (!item) return null;
    var slug = trimText(item.story_slug || item.slug);
    var name = trimText(item.story_title || item.title);
    if (!slug || !name) return null;

    var cover = buildCover(item.story_image || item.image);
    var author = trimText(
        item.pen_name_user ||
        item.author_pen_name ||
        item.story_author ||
        item.author ||
        item.author_name ||
        item.name_user
    );
    var desc = trimText(item.story_description || item.description).replace(/\s+/g, " ");
    var status = trimText(item.story_status || item.status);
    var countChap = item.count_chap !== undefined && item.count_chap !== null
        ? item.count_chap
        : item.chapter_count;

    if (!desc && author) {
        desc = author;
    }

    var tag = "";
    if (status === "complete") {
        tag = "Full";
    } else if (item.name_category) {
        tag = trimText(item.name_category);
    } else if (countChap !== undefined && countChap !== null) {
        tag = String(countChap) + " chương";
    } else if (item.not_free === "false" || item.not_free === false) {
        tag = "Miễn phí";
    }

    return {
        name: name,
        link: BASE_URL + "/story/" + slug,
        cover: cover,
        description: desc,
        tag: tag,
        host: BASE_URL
    };
}

function mapStoryList(arr) {
    if (!arr || !arr.length) return [];
    var out = [];
    var seen = {};
    var i;
    for (i = 0; i < arr.length; i++) {
        var mapped = mapStoryItem(arr[i]);
        if (mapped && !seen[mapped.link]) {
            seen[mapped.link] = true;
            out.push(mapped);
        }
    }
    return out;
}

function deriveMainKey() {
    if (MAIN_KEY_CACHE) return MAIN_KEY_CACHE;
    var parts = RAW_MAIN_KEY.split("-");
    var prefix = parts[0] || "default";
    var suffix = parts[1] || "0000";
    var mul = 1;
    var i;
    for (i = 0; i < suffix.length; i++) {
        mul = (mul * suffix.charCodeAt(i)) % 255;
    }
    var out = [];
    for (i = 0; i < prefix.length; i++) {
        var ch = prefix.charAt(i);
        var code = prefix.charCodeAt(i);
        var shift = (mul + i * code) % 26;
        if (code >= 65 && code <= 90) {
            out.push(String.fromCharCode(((code - 65 + shift) % 26) + 65));
        } else if (code >= 97 && code <= 122) {
            out.push(String.fromCharCode(((code - 97 + shift) % 26) + 97));
        } else {
            out.push(ch);
        }
    }
    MAIN_KEY_CACHE = out.join("");
    return MAIN_KEY_CACHE;
}

function encryptMain(val) {
    if (val === null || val === undefined) return "";
    return CryptoJS.AES.encrypt(String(val), deriveMainKey()).toString();
}

function decryptWithKey(cipher, key) {
    if (!cipher || !key) return "";
    try {
        return CryptoJS.AES.decrypt(String(cipher), String(key)).toString(CryptoJS.enc.Utf8);
    } catch (e) {
        return "";
    }
}

function decryptMain(cipher) {
    return decryptWithKey(cipher, deriveMainKey());
}

function decryptObjectWithKey(obj, key) {
    if (!obj || typeof obj !== "object" || !key) return null;
    var out = {};
    var k;
    for (k in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, k)) {
            if (typeof obj[k] === "string") {
                out[k] = decryptWithKey(obj[k], key);
            } else {
                out[k] = obj[k];
            }
        }
    }
    return out;
}
