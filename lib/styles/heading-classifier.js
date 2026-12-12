exports.headingLevelForParagraph = headingLevelForParagraph;

var chineseNumerals = {
    "一": 1,
    "二": 2,
    "三": 3,
    "四": 4,
    "五": 5,
    "六": 6,
    "七": 7,
    "八": 8,
    "九": 9
};

function headingLevelForParagraph(paragraph) {
    if (!paragraph) {
        return null;
    }

    if (paragraph.outlineLevel == null && !paragraph.styleName && !paragraph.styleId) {
        return null;
    }

    var outlineLevel = parseOutlineLevel(paragraph.outlineLevel);
    if (outlineLevel !== null) {
        return Math.min(outlineLevel + 1, 6);
    }

    var nameLevel = headingLevelFromName(paragraph.styleName);
    if (nameLevel !== null) {
        return Math.min(nameLevel, 6);
    }

    var idLevel = headingLevelFromName(paragraph.styleId);
    if (idLevel !== null) {
        return Math.min(idLevel, 6);
    }

    return null;
}

function parseOutlineLevel(value) {
    var level = parseInt(value, 10);
    return isFinite(level) && level >= 0 && level <= 8 ? level : null;
}

function headingLevelFromName(value) {
    var normalized = normalize(value);
    if (!normalized) {
        return null;
    }

    var latinMatch = /^(?:heading|title|h)([1-9])$/.exec(normalized);
    if (latinMatch) {
        return parseInt(latinMatch[1], 10);
    }

    var arabicChineseTitleMatch = /^(?:标题|標題)([1-9])$/.exec(normalized);
    if (arabicChineseTitleMatch) {
        return parseInt(arabicChineseTitleMatch[1], 10);
    }

    var chineseTitleMatch = /^(?:标题|標題)([一二三四五六七八九])$/.exec(normalized);
    if (chineseTitleMatch) {
        return chineseNumerals[chineseTitleMatch[1]] || null;
    }

    var chineseLevelMatch = /^([一二三四五六七八九])(?:级|級)?(?:小标题|小標題|标题|標題)?$/.exec(normalized);
    if (chineseLevelMatch) {
        return chineseNumerals[chineseLevelMatch[1]] || null;
    }

    return null;
}

function normalize(value) {
    return String(value || "")
        .toLowerCase()
        .replace(/[\s_\-–—·.()（）\[\]【】:：]/g, "");
}
