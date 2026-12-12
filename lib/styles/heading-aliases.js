exports.headingStyleMap = headingStyleMap;

var chineseDigits = ["一", "二", "三", "四", "五", "六", "七", "八", "九"];
var traditionalDigits = ["壹", "貳", "參", "肆", "伍", "陸", "柒", "捌", "玖"];

function headingStyleMap() {
    var mappings = [];
    for (var level = 1; level <= 9; level += 1) {
        var htmlLevel = Math.min(level, 6);
        var target = "h" + htmlLevel + ":fresh";
        var chinese = chineseDigits[level - 1];
        var traditional = traditionalDigits[level - 1];

        add(mappings, "p[style-name='标题 " + level + "'] => " + target);
        add(mappings, "p[style-name='标题" + level + "'] => " + target);
        add(mappings, "p[style-name='标题 " + chinese + "'] => " + target);
        add(mappings, "p[style-name='标题" + chinese + "'] => " + target);
        add(mappings, "p[style-name='" + chinese + "级标题'] => " + target);
        add(mappings, "p[style-name='" + chinese + "級標題'] => " + target);
        add(mappings, "p[style-name='" + chinese + "级小标题'] => " + target);
        add(mappings, "p[style-name='" + chinese + "級小標題'] => " + target);
        add(mappings, "p[style-name='" + traditional + "級標題'] => " + target);
        add(mappings, "p[style-name='" + level + "级标题'] => " + target);
        add(mappings, "p[style-name='H" + level + "'] => " + target);
        add(mappings, "p[style-name='h" + level + "'] => " + target);
    }

    add(mappings, "p[style-name='一级'] => h1:fresh");
    add(mappings, "p[style-name='二级'] => h2:fresh");
    add(mappings, "p[style-name='一级小标题'] => h1:fresh");
    add(mappings, "p[style-name='二级小标题'] => h2:fresh");
    add(mappings, "p[style-name='一級小標題'] => h1:fresh");
    add(mappings, "p[style-name='二級小標題'] => h2:fresh");
    add(mappings, "p[style-name='Title'] => h1:fresh");
    add(mappings, "p[style-name='标题'] => h1:fresh");
    add(mappings, "p[style-name='標題'] => h1:fresh");

    return mappings;
}

function add(mappings, mapping) {
    if (mappings.indexOf(mapping) === -1) {
        mappings.push(mapping);
    }
}
