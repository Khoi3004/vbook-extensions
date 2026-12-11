load("config.js");

function execute(key, page) {
    var q = trimText(key);
    var pageNum = parseInt(page || "1", 10) || 1;
    var endpoint = "";

    if (q.indexOf("cat:") === 0) {
        endpoint = "/movies/by-category/" + encodeURIComponent(q.slice(4)) + "?page=" + pageNum;
    } else if (q.indexOf("reg:") === 0) {
        endpoint = "/movies/by-region/" + encodeURIComponent(q.slice(4)) + "?page=" + pageNum;
    } else if (q.indexOf("type:") === 0) {
        endpoint = "/movies/by-type/" + encodeURIComponent(q.slice(5)) + "?page=" + pageNum;
    } else if (!q) {
        endpoint = "/movies/by-type/series?page=" + pageNum;
    } else {
        endpoint = "/movies/search?keyword=" + encodeURIComponent(q) + "&page=" + pageNum + "&limit=32";
    }

    var res = apiGet(endpoint);
    if (!res.ok) return Response.error(res.error);

    var items = mapMovieList(res.data ? res.data.result : []);
    var meta = res.data && res.data.meta ? res.data.meta : {};
    var totalPage = parseInt(meta.totalPage || meta.totalPages || "1", 10) || 1;
    var next = (items.length > 0 && pageNum < totalPage) ? String(pageNum + 1) : "";
    return Response.success(items, next);
}
