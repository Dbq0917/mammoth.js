var assert = require("assert");
var fs = require("fs");
var os = require("os");
var path = require("path");

var JSZip = require("jszip");
var reportDelivery = require("../lib/report-delivery");
var test = require("./test")(module);

test("groups delivery files into packages of at most twenty", function() {
    var outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "mammoth-delivery-test-"));
    var files = [{
        archivePath: "index.html",
        data: "<!doctype html><title>report</title>"
    }];
    for (var index = 1; index <= 24; index += 1) {
        files.push({
            archivePath: "assets/image-" + pad(index) + ".png",
            buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, index])
        });
    }

    return reportDelivery.createDeliveryPackages({
        outputDir: outputDir,
        rootName: "weekly-report",
        maxFilesPerPackage: 20,
        packagePrefix: "report-package",
        files: files
    }).then(function(result) {
        assert.equal(result.fileCount, 25);
        assert.equal(result.packageCount, 2);
        result.packages.forEach(function(packageInfo) {
            assert.ok(packageInfo.fileCount <= 20);
            assert.ok(fs.existsSync(packageInfo.path));
        });
        assert.equal(result.packages[0].fileCount, 20);
        assert.equal(result.packages[1].fileCount, 7);

        return Promise.all(result.packages.map(function(packageInfo) {
            return JSZip.loadAsync(fs.readFileSync(packageInfo.path)).then(function(zip) {
                var entries = Object.keys(zip.files).filter(function(name) {
                    return !zip.files[name].dir;
                });
                assert.equal(entries.length, packageInfo.fileCount);
                return entries;
            });
        })).then(function(entriesByPackage) {
            var allEntries = Array.prototype.concat.apply([], entriesByPackage);
            assert.ok(allEntries.indexOf("weekly-report/index.html") !== -1);
            assert.ok(allEntries.indexOf("weekly-report/assets/image-24.png") !== -1);
            assert.ok(allEntries.indexOf("weekly-report/交付清单.json") !== -1);
            assert.ok(allEntries.indexOf("weekly-report/先读我-解压后合并.txt") !== -1);
            assert.ok(fs.existsSync(result.manifestPath));
            assert.equal(result.manifest.packageCount, 2);
            assert.equal(result.manifest.maxFilesPerPackage, 20);
        });
    });
});

test("planFileGroups preserves order and never exceeds limit", function() {
    var groups = reportDelivery.planFileGroups([1, 2, 3, 4, 5], 2);
    assert.deepEqual(groups, [[1, 2], [3, 4], [5]]);
    assert.deepEqual(reportDelivery.planFileGroups([1, 2], 20), [[1, 2]]);
});

function pad(value) {
    return value < 10 ? "0" + value : String(value);
}
