exports.wrapReportHtml = wrapReportHtml;

function wrapReportHtml(title, fragment) {
    return '<!doctype html>\n<html lang="zh-CN">\n<head>\n' +
        '<meta charset="utf-8">\n' +
        '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
        "<title>" + escapeHtml(title) + "</title>\n" +
        "<style>\n" +
        "body{margin:0;background:#f4f5f7;color:#1f2329;font:16px/1.75 -apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;}\n" +
        "main.report{max-width:960px;margin:0 auto;padding:32px 28px 64px;background:#fff;}\n" +
        "h1{font-size:28px;line-height:1.35;margin:36px 0 16px;}\n" +
        "h2{font-size:22px;line-height:1.4;margin:28px 0 12px;}\n" +
        "p{margin:8px 0;}\n" +
        "img{display:block;max-width:100%;height:auto;margin:16px auto;border:1px solid #e5e6eb;}\n" +
        ".mammoth-toc{margin:0 0 32px;padding:18px 22px;border:1px solid #d9dce3;border-radius:8px;background:#fafbfc;}\n" +
        ".toc-title{font-weight:700;font-size:18px;margin:0 0 10px;}\n" +
        ".toc-list,.toc-children{margin:0;padding-left:22px;}\n" +
        ".toc-item{margin:4px 0;}\n" +
        ".toc-level-1>a{font-weight:600;}\n" +
        ".toc-link{color:#245bdb;text-decoration:none;}\n" +
        ".toc-link:hover{text-decoration:underline;}\n" +
        "</style>\n</head>\n<body>\n<main class=\"report\">\n" +
        fragment +
        "\n</main>\n</body>\n</html>\n";
}

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}
