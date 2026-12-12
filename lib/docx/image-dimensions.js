var EMU_PER_PIXEL = 9525;

exports.readDrawingDimensions = readDrawingDimensions;
exports.readVmlStyleDimensions = readVmlStyleDimensions;
exports.emuToPixels = emuToPixels;

function readDrawingDimensions(element) {
    var extent = findFirstDescendant(element, "wp:extent");
    if (!extent) {
        extent = findFirstDescendant(element, "a:ext");
    }
    if (!extent) {
        return null;
    }

    var width = emuToPixels(extent.attributes.cx);
    var height = emuToPixels(extent.attributes.cy);
    if (!width || !height) {
        return null;
    }
    return {width: width, height: height};
}

function readVmlStyleDimensions(style) {
    if (!style || typeof style !== "string") {
        return null;
    }

    var widthMatch = /(?:^|;)\s*width\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*(px|pt|in|cm|mm)?/i.exec(style);
    var heightMatch = /(?:^|;)\s*height\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*(px|pt|in|cm|mm)?/i.exec(style);
    if (!widthMatch || !heightMatch) {
        return null;
    }

    var width = lengthToPixels(parseFloat(widthMatch[1]), widthMatch[2]);
    var height = lengthToPixels(parseFloat(heightMatch[1]), heightMatch[2]);
    if (!width || !height) {
        return null;
    }
    return {width: width, height: height};
}

function emuToPixels(value) {
    var emu = parseNonNegativeNumber(value);
    if (emu === null || emu === 0) {
        return null;
    }
    return Math.max(1, Math.round(emu / EMU_PER_PIXEL));
}

function lengthToPixels(value, unit) {
    if (!isFinite(value) || value <= 0) {
        return null;
    }

    var pixels;
    switch (String(unit || "px").toLowerCase()) {
    case "pt":
        pixels = value * 96 / 72;
        break;
    case "in":
        pixels = value * 96;
        break;
    case "cm":
        pixels = value * 96 / 2.54;
        break;
    case "mm":
        pixels = value * 96 / 25.4;
        break;
    case "px":
    default:
        pixels = value;
        break;
    }
    return Math.max(1, Math.round(pixels));
}

function parseNonNegativeNumber(value) {
    if (value === undefined || value === null || value === "") {
        return null;
    }
    var number = Number(value);
    return isFinite(number) && number >= 0 ? number : null;
}

function findFirstDescendant(element, name) {
    if (!element || !element.children) {
        return null;
    }

    for (var index = 0; index < element.children.length; index += 1) {
        var child = element.children[index];
        if (child.name === name) {
            return child;
        }
        var descendant = findFirstDescendant(child, name);
        if (descendant) {
            return descendant;
        }
    }
    return null;
}
