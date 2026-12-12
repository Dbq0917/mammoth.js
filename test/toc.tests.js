var assert = require("assert");

var DocumentConverter = require("../lib/document-to-html").DocumentConverter;
var documents = require("../lib/documents");
var test = require("./test")(module);

test("inserts a nested table of contents and anchors headings", function() {
    var document = documents.Document([
        heading("一级标题 A", 1, "Heading1"),
        heading("二级标题 A-1", 2, "Heading2"),
        heading("一级标题 B", 1, "Heading1"),
        documents.paragraph([documents.run([documents.text("正文")])])
    ]);

    var converter = new DocumentConverter({
        toc: true,
        recognizeSemanticHeadings: true
    });

    return converter.convertToHtml(document).then(function(result) {
        assert.equal(result.messages.length, 0);
        assert.ok(result.value.indexOf('<nav class="mammoth-toc" aria-label="目录">') === 0);
        assert.ok(result.value.indexOf('<p class="toc-title">目录</p>') !== -1);
        assert.ok(result.value.indexOf(
            '<li class="toc-item toc-level-1"><a class="toc-link" href="#heading-1">一级标题 A</a>' +
            '<ol class="toc-children"><li class="toc-item toc-level-2"><a class="toc-link" href="#heading-2">二级标题 A-1</a></li></ol></li>'
        ) !== -1);
        assert.ok(result.value.indexOf(
            '<li class="toc-item toc-level-1"><a class="toc-link" href="#heading-3">一级标题 B</a></li>'
        ) !== -1);
        assert.equal(countOccurrences(result.value, "<h1 id=\"heading-1\">"), 1);
        assert.equal(countOccurrences(result.value, "<h2 id=\"heading-2\">"), 1);
        assert.equal(countOccurrences(result.value, "<h1 id=\"heading-3\">"), 1);
        assert.ok(result.value.indexOf("<p>正文</p>") !== -1);
    });
});

test("does not add a table of contents when option is disabled", function() {
    var document = documents.Document([heading("Only", 1, "Heading1")]);
    var converter = new DocumentConverter({recognizeSemanticHeadings: true});

    return converter.convertToHtml(document).then(function(result) {
        assert.equal(result.value.indexOf("mammoth-toc"), -1);
        assert.equal(result.value, "<h1>Only</h1>");
    });
});

function heading(text, level, styleId) {
    return documents.paragraph([documents.run([documents.text(text)])], {
        styleId: styleId,
        styleName: "Heading " + level,
        outlineLevel: level - 1
    });
}

function countOccurrences(value, needle) {
    return value.split(needle).length - 1;
}
