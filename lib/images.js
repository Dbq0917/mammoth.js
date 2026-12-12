var _ = require("underscore");

var promises = require("./promises");
var Html = require("./html");

exports.imgElement = imgElement;

function imgElement(func) {
    return function(element, messages) {
        return promises.resolve(func(element)).then(function(result) {
            var attributes = {};
            if (element.altText) {
                attributes.alt = element.altText;
            }
            if (isPositiveInteger(element.width)) {
                attributes.width = String(element.width);
            }
            if (isPositiveInteger(element.height)) {
                attributes.height = String(element.height);
            }
            _.extend(attributes, result);

            return [Html.freshElement("img", attributes)];
        });
    };
}

function isPositiveInteger(value) {
    return typeof value === "number" && isFinite(value) && value > 0 && Math.floor(value) === value;
}

// Undocumented, but retained for backwards-compatibility with 0.3.x
exports.inline = exports.imgElement;

exports.dataUri = imgElement(function(element) {
    return element.readAsBase64String().then(function(imageBuffer) {
        return {
            src: "data:" + element.contentType + ";base64," + imageBuffer
        };
    });
});

function imageFilenameExtension(image) {
    return image.contentType.split(/\/|\\/)[1];
}

exports.imageFilenameExtension = imageFilenameExtension;
