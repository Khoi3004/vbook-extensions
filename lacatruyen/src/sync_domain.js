load("config.js");

function execute() {
    console.log("Domain hiện tại: " + BASE_URL);
    if (HUB_URL) {
        console.log("Trang nguồn tên miền: " + HUB_URL);
    }
    if (USER_CUSTOM_DOMAIN) {
        console.log("Lưu ý: Bạn đang đặt DOMAIN tùy chỉnh nên tự động ghi đè domain mặc định đang tạm bỏ qua.");
    }

    var res = resolveLaCaDomain(true, true);
    if (!res.ok) {
        console.log("Lỗi: " + res.message);
        return Response.error(res.message);
    }

    console.log("Kết quả -> " + res.message);
    return Response.success(res.message);
}
