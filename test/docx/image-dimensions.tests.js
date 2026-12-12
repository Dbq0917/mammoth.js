var assert = require("assert");

var xml = require("../../lib/xml");
var imageDimensions = require("../../lib/docx/image-dimensions");
var test = require("../test")(module);

var XmlElement = xml.Element;

test("reads DrawingML extent in EMUs and converts to CSS pixels", function() {
    var drawing = new XmlElement("wp:inline", {}, [
        new XmlElement("wp:extent", {cx: "5486400", cy: "3657600"})
    ]);

    assert.deepEqual(imageDimensions.readDrawingDimensions(drawing), {
        width: 576,
        height: 384
    });
});

test("rounds EMU dimensions and accepts numeric attributes", function() {
    var drawing = new XmlElement("wp:anchor", {}, [
        new XmlElement("wp:extent", {cx: 100000, cy: 90000})
    ]);

    assert.deepEqual(imageDimensions.readDrawingDimensions(drawing), {
        width: 10,
        height: 9
    });
});

test("reads dimensions from VML style with point units", function() {
    var dimensions = imageDimensions.readVmlStyleDimensions(
        "position:absolute;width:414.6pt;height:291.45pt"
    );

    assert.deepEqual(dimensions, {width: 553, height: 389});
});

test("returns null when dimensions are absent or invalid", function() {
    assert.equal(imageDimensions.readDrawingDimensions(new XmlElement("wp:inline", {}, [])), null);
    assert.equal(imageDimensions.readVmlStyleDimensions("width:auto;height:auto"), null);
    assert.equal(imageDimensions.emuToPixels("not-a-number"), null);
});
