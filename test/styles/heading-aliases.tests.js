var assert = require("assert");

var headingAliases = require("../../lib/styles/heading-aliases").headingStyleMap;
var headingClassifier = require("../../lib/styles/heading-classifier");
var styleReader = require("../../lib/style-reader");
var test = require("../test")(module);

test("Chinese and WPS heading aliases are valid style mappings", function() {
    var mappings = headingAliases();

    var requiredMappings = [
        "p[style-name='标题 1'] => h1:fresh",
        "p[style-name='标题 2'] => h2:fresh",
        "p[style-name='一级标题'] => h1:fresh",
        "p[style-name='二级小标题'] => h2:fresh",
        "p[style-name='一級小標題'] => h1:fresh"
    ];
    requiredMappings.forEach(function(mapping) {
        assert.ok(mappings.indexOf(mapping) !== -1, "missing mapping: " + mapping);
    });

    mappings.forEach(function(mapping) {
        var result = styleReader.readStyle(mapping);
        assert.ok(result.value, "mapping failed to parse: " + mapping);
        assert.deepEqual(result.messages, []);
    });
});

test("parsed Chinese heading mappings match paragraph style names", function() {
    var first = styleReader.readStyle("p[style-name='一级标题'] => h1:fresh").value;
    var second = styleReader.readStyle("p[style-name='标题 2'] => h2:fresh").value;

    assert.ok(first.from.matches({type: "paragraph", styleName: "一级标题"}));
    assert.ok(!first.from.matches({type: "paragraph", styleName: "二级标题"}));
    assert.ok(second.from.matches({type: "paragraph", styleName: "标题 2"}));
});

test("heading classifier understands localized names and outline levels", function() {
    assert.equal(headingClassifier.headingLevelForParagraph({styleName: "一级小标题"}), 1);
    assert.equal(headingClassifier.headingLevelForParagraph({styleName: "标题2"}), 2);
    assert.equal(headingClassifier.headingLevelForParagraph({styleId: "Heading2"}), 2);
    assert.equal(headingClassifier.headingLevelForParagraph({outlineLevel: 0}), 1);
    assert.equal(headingClassifier.headingLevelForParagraph({outlineLevel: 1}), 2);
    assert.equal(headingClassifier.headingLevelForParagraph({styleName: "Normal"}), null);
});
