#!/usr/bin/env node

var fs = require("fs");
var os = require("os");
var path = require("path");
var spawnSync = require("child_process").spawnSync;
var performance = require("perf_hooks").performance;

var JSZip = require("jszip");

var repoRoot = path.resolve(__dirname, "..");
var mammoth = require(path.join(repoRoot, "lib", "index.js"));
var reportDelivery = require(path.join(repoRoot, "lib", "report-delivery.js"));
var reportHtml = require(path.join(repoRoot, "lib", "report-html.js"));

var COUNTS = {
    h1: 120,
    h2: 240,
    bodyLines: 7240,
    images: 40
};

var LIMITS = {
    htmlBytes: 400 * 1024,
    filesPerPackage: 20,
    medianConversionMs: 560,
    peakRssMb: 210
};

var EMU_PER_PIXEL = 9525;

var PROFILES = {
    word: {
        label: "Word canonical Heading styles",
        h1Id: "Heading1",
        h1Name: "Heading 1",
        h2Id: "Heading2",
        h2Name: "Heading 2",
        h1Outline: 0,
        h2Outline: 1
    },
    wps: {
        label: "WPS/Chinese Word localized heading names and numeric IDs",
        h1Id: "1",
        h1Name: "标题 1",
        h2Id: "2",
        h2Name: "标题 2",
        h1Outline: 0,
        h2Outline: 1
    },
    custom: {
        label: "WPS first/second-level custom heading names",
        h1Id: "wpsLevel1",
        h1Name: "一级标题",
        h2Id: "wpsLevel2",
        h2Name: "二级标题"
    },
    outline: {
        label: "Unknown names resolved by outline level",
        h1Id: "outlineH1",
        h1Name: "内部章节样式 1",
        h2Id: "outlineH2",
        h2Name: "内部章节样式 2",
        h1Outline: 0,
        h2Outline: 1
    }
};

main().catch(function(error) {
    console.error(error && error.stack ? error.stack : error);
    process.exit(1);
});

async function main() {
    if (process.argv[2] === "--bench-once") {
        await runBenchmarkOnce(process.argv[3]);
        return;
    }
    if (process.argv[2] === "--bench") {
        await runBenchmarkMode(process.argv[3], parseInt(process.argv[4] || "7", 10));
        return;
    }

    var outputDir = optionValue("--output", path.join(os.tmpdir(), "mammoth-report-delivery"));
    fs.rmSync(outputDir, {recursive: true, force: true});
    fs.mkdirSync(outputDir, {recursive: true});

    var fixtureDir = path.join(outputDir, "fixtures");
    fs.mkdirSync(fixtureDir, {recursive: true});
    var pngBuffer = fs.readFileSync(path.join(repoRoot, "test", "test-data", "tiny-picture.png"));

    var fixturePaths = {};
    Object.keys(PROFILES).forEach(function(profileId) {
        var fixturePath = path.join(fixtureDir, "report-" + profileId + ".docx");
        fixturePaths[profileId] = fixturePath;
    });
    await Promise.all(Object.keys(fixturePaths).map(function(profileId) {
        return generateFixture(PROFILES[profileId], pngBuffer, fixturePaths[profileId]);
    }));

    var failures = [];
    var profileResults = {};
    var benchmarks = {};

    for (var profileId of Object.keys(PROFILES)) {
        var result = await mammoth.convertToHtml({path: fixturePaths[profileId]}, {toc: true});
        var analysis = analyzeHtml(result.value);
        profileResults[profileId] = {
            label: PROFILES[profileId].label,
            htmlBytes: Buffer.byteLength(result.value, "utf8"),
            messages: result.messages,
            analysis: analysis
        };
        assertAnalysis(profileId, analysis, result.messages, failures);

        var benchmark = runBenchmark(fixturePaths[profileId], 5);
        benchmarks[profileId] = benchmark;
        if (benchmark.medianMs > LIMITS.medianConversionMs) {
            failures.push(profileId + " median conversion " + benchmark.medianMs + "ms exceeds " + LIMITS.medianConversionMs + "ms");
        }
        if (benchmark.peakRssMb > LIMITS.peakRssMb) {
            failures.push(profileId + " peak RSS " + benchmark.peakRssMb + "MB exceeds " + LIMITS.peakRssMb + "MB");
        }
    }

    var delivery = await buildExternalDelivery(PROFILES.wps, fixturePaths.wps, outputDir);
    if (delivery.htmlBytes > LIMITS.htmlBytes) {
        failures.push("single HTML " + delivery.htmlBytes + " bytes exceeds " + LIMITS.htmlBytes);
    }
    if (delivery.imageCount !== COUNTS.images) {
        failures.push("delivery image count " + delivery.imageCount + " is not " + COUNTS.images);
    }
    delivery.packages.forEach(function(packageInfo) {
        if (packageInfo.fileCount > LIMITS.filesPerPackage) {
            failures.push("package " + packageInfo.name + " contains " + packageInfo.fileCount + " files");
        }
    });
    if (delivery.packageCount !== 3) {
        failures.push("expected 3 delivery packages for 41 report files plus manifest/readme, got " + delivery.packageCount);
    }

    var report = {
        ok: failures.length === 0,
        generatedAt: new Date().toISOString(),
        counts: COUNTS,
        limits: LIMITS,
        profiles: profileResults,
        benchmarks: benchmarks,
        delivery: delivery,
        failures: failures
    };

    var artifactDir = path.join(repoRoot, "artifacts");
    fs.mkdirSync(artifactDir, {recursive: true});
    var reportPath = path.join(artifactDir, "report-delivery.json");
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), "utf8");

    console.log("== report delivery acceptance ==");
    console.log(JSON.stringify({
        ok: report.ok,
        outputDir: outputDir,
        reportPath: reportPath,
        counts: profileResults.word.analysis.counts,
        bodyIndicesComplete: profileResults.word.analysis.bodyIndicesComplete,
        dimensionsComplete: profileResults.word.analysis.dimensionsComplete,
        benchmarks: benchmarks,
        delivery: {
            htmlBytes: delivery.htmlBytes,
            imageCount: delivery.imageCount,
            packageCount: delivery.packageCount,
            packages: delivery.packages.map(function(packageInfo) {
                return {name: packageInfo.name, bytes: packageInfo.bytes, fileCount: packageInfo.fileCount};
            })
        },
        failures: failures
    }, null, 2));

    if (failures.length > 0) {
        process.exitCode = 1;
        return;
    }
    console.log("REPORT_DELIVERY_VERIFICATION_PASSED");
}

function generateFixture(profile, pngBuffer, fixturePath) {
    var zip = new JSZip();
    zip.file("[Content_Types].xml", contentTypesXml());
    zip.file("_rels/.rels", rootRelationshipsXml());
    zip.file("word/document.xml", documentXml(profile));
    zip.file("word/styles.xml", stylesXml(profile));
    zip.file("word/_rels/document.xml.rels", documentRelationshipsXml());

    for (var imageIndex = 1; imageIndex <= COUNTS.images; imageIndex += 1) {
        zip.file("word/media/image-" + pad(imageIndex, 3) + ".png", pngBuffer);
    }

    return zip.generateAsync({type: "nodebuffer", compression: "DEFLATE"}).then(function(buffer) {
        fs.writeFileSync(fixturePath, buffer);
    });
}

function documentXml(profile) {
    var blocks = [];
    var bodyIndex = 0;
    var imageIndex = 0;

    for (var sectionIndex = 0; sectionIndex < COUNTS.h1; sectionIndex += 1) {
        blocks.push(paragraphXml(
            "w:pStyle", profile.h1Id,
            "一级小标题 " + pad(sectionIndex + 1, 3)
        ));

        bodyIndex = appendBodyRange(blocks, bodyIndex, 10);

        blocks.push(paragraphXml(
            "w:pStyle", profile.h2Id,
            "二级小标题 " + pad(sectionIndex + 1, 3) + "-1"
        ));
        bodyIndex = appendBodyRange(blocks, bodyIndex, 20);

        blocks.push(paragraphXml(
            "w:pStyle", profile.h2Id,
            "二级小标题 " + pad(sectionIndex + 1, 3) + "-2"
        ));

        var remainingBodyCount = sectionIndex < 40 ? 31 : 30;
        bodyIndex = appendBodyRange(blocks, bodyIndex, remainingBodyCount);

        if (sectionIndex < COUNTS.images) {
            blocks.push(imageParagraphXml(imageIndex));
            imageIndex += 1;
        }
    }

    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
        'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
        'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
        'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
        "<w:body>" + blocks.join("") +
        '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr>' +
        "</w:body></w:document>";
}

function appendBodyRange(blocks, startIndex, count) {
    for (var offset = 0; offset < count; offset += 1) {
        var index = startIndex + offset + 1;
        blocks.push('<w:p><w:r><w:t xml:space="preserve">正文 ' + pad(index, 4) + "</w:t></w:r></w:p>");
    }
    return startIndex + count;
}

function paragraphXml(styleTagName, styleId, text) {
    return "<w:p><w:pPr><w:pStyle w:val=\"" + escapeXml(styleId) + "\"/></w:pPr>" +
        "<w:r><w:t xml:space=\"preserve\">" + escapeXml(text) + "</w:t></w:r></w:p>";
}

function imageParagraphXml(imageIndex) {
    var number = imageIndex + 1;
    var widthPixels = 480 + (imageIndex % 8) * 40;
    var heightPixels = 320 + (imageIndex % 6) * 30;
    var cx = widthPixels * EMU_PER_PIXEL;
    var cy = heightPixels * EMU_PER_PIXEL;
    var relationshipId = "rIdImage" + number;
    var docPrId = 1000 + number;
    var name = "image-" + pad(number, 3) + ".png";

    return "<w:p><w:r><w:drawing>" +
        '<wp:inline distT="0" distB="0" distL="0" distR="0">' +
        '<wp:extent cx="' + cx + '" cy="' + cy + '"/>' +
        '<wp:effectExtent l="0" t="0" r="0" b="0"/>' +
        '<wp:docPr id="' + docPrId + '" name="Picture ' + number + '" descr="插图 ' + number + '"/>' +
        '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
        "<pic:pic>" +
        '<pic:nvPicPr><pic:cNvPr id="' + docPrId + '" name="' + name + '"/><pic:cNvPicPr/></pic:nvPicPr>' +
        '<pic:blipFill><a:blip r:embed="' + relationshipId + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
        '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm>' +
        '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
        "</pic:pic>" +
        "</a:graphicData></a:graphic>" +
        "</wp:inline></w:drawing></w:r></w:p>";
}

function stylesXml(profile) {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
        '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        '<w:style w:type="paragraph" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
        styleXml(profile.h1Id, profile.h1Name, profile.h1Outline) +
        styleXml(profile.h2Id, profile.h2Name, profile.h2Outline) +
        "</w:styles>";
}

function styleXml(styleId, name, outlineLevel) {
    var outline = outlineLevel === undefined || outlineLevel === null ? "" :
        "<w:pPr><w:outlineLvl w:val=\"" + outlineLevel + "\"/></w:pPr>";
    return '<w:style w:type="paragraph" w:styleId="' + escapeXml(styleId) + '">' +
        '<w:name w:val="' + escapeXml(name) + '"/><w:basedOn w:val="Normal"/><w:qFormat/>' +
        outline + "</w:style>";
}

function contentTypesXml() {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Default Extension="png" ContentType="image/png"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
        "</Types>";
}

function rootRelationshipsXml() {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rIdDocument" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        "</Relationships>";
}

function documentRelationshipsXml() {
    var relationships = [
        '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    ];
    for (var imageIndex = 1; imageIndex <= COUNTS.images; imageIndex += 1) {
        relationships.push(
            '<Relationship Id="rIdImage' + imageIndex + '" ' +
            'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" ' +
            'Target="media/image-' + pad(imageIndex, 3) + '.png"/>'
        );
    }
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        relationships.join("") + "</Relationships>";
}

function analyzeHtml(html) {
    var h1 = countMatches(html, /<h1\b/g);
    var h2 = countMatches(html, /<h2\b/g);
    var images = countMatches(html, /<img\b/g);
    var tocLevel1 = countMatches(html, /class="toc-item toc-level-1"/g);
    var tocLevel2 = countMatches(html, /class="toc-item toc-level-2"/g);

    var bodyIndices = [];
    var bodyPattern = /<p>正文 (\d{4})<\/p>/g;
    var match;
    while ((match = bodyPattern.exec(html)) !== null) {
        bodyIndices.push(parseInt(match[1], 10));
    }
    var bodyIndicesComplete = bodyIndices.length === COUNTS.bodyLines &&
        bodyIndices.every(function(value, index) { return value === index + 1; });

    var imageTags = html.match(/<img\b[^>]*\/>/g) || [];
    var dimensionsComplete = imageTags.length === COUNTS.images && imageTags.every(function(tag) {
        return /\bwidth="\d+"/.test(tag) && /\bheight="\d+"/.test(tag);
    });
    var dimensions = imageTags.map(function(tag) {
        var width = /\bwidth="(\d+)"/.exec(tag);
        var height = /\bheight="(\d+)"/.exec(tag);
        return {width: width ? parseInt(width[1], 10) : null, height: height ? parseInt(height[1], 10) : null};
    });

    return {
        counts: {h1: h1, h2: h2, bodyLines: bodyIndices.length, images: images, tocLevel1: tocLevel1, tocLevel2: tocLevel2},
        bodyIndicesComplete: bodyIndicesComplete,
        dimensionsComplete: dimensionsComplete,
        dimensions: dimensions
    };
}

function assertAnalysis(profileId, analysis, messages, failures) {
    var expected = [
        ["h1", COUNTS.h1],
        ["h2", COUNTS.h2],
        ["bodyLines", COUNTS.bodyLines],
        ["images", COUNTS.images],
        ["tocLevel1", COUNTS.h1],
        ["tocLevel2", COUNTS.h2]
    ];
    expected.forEach(function(pair) {
        if (analysis.counts[pair[0]] !== pair[1]) {
            failures.push(profileId + " " + pair[0] + " count " + analysis.counts[pair[0]] + " is not " + pair[1]);
        }
    });
    if (!analysis.bodyIndicesComplete) {
        failures.push(profileId + " body indices are not exactly 1..7240");
    }
    if (!analysis.dimensionsComplete) {
        failures.push(profileId + " some images are missing numeric width/height attributes");
    }
    var unrecognized = messages.filter(function(message) {
        return message && /Unrecognised .* style/.test(message.message || "");
    });
    if (unrecognized.length > 0) {
        failures.push(profileId + " has unrecognized style messages: " +
            unrecognized.map(function(message) { return message.message; }).join(" | "));
    }
}

function runBenchmark(fixturePath, rounds) {
    var timing = runPersistentBenchmark(fixturePath, rounds + 4);
    var memorySamples = [];
    for (var memoryRound = 0; memoryRound < 3; memoryRound += 1) {
        memorySamples.push(runOnceBenchmark(fixturePath));
    }
    return {
        rounds: rounds,
        timingRounds: timing.rounds,
        timingsMs: timing.timingsMs,
        minMs: timing.minMs,
        medianMs: timing.medianMs,
        maxMs: timing.maxMs,
        oneShotTimingsMs: memorySamples.map(function(sample) { return sample.ms; }),
        peakRssMb: Math.max.apply(null, memorySamples.map(function(sample) { return sample.peakRssMb; }))
    };
}

function runOnceBenchmark(fixturePath) {
    var result = spawnSync(process.execPath, [__filename, "--bench-once", fixturePath], {
        encoding: "utf8",
        timeout: 120000,
        env: process.env
    });
    if (result.error) {
        throw result.error;
    }
    if (result.status !== 0) {
        throw new Error("one-shot benchmark failed for " + fixturePath + "\n" + (result.stderr || result.stdout));
    }
    var line = result.stdout.split(/\r?\n/).filter(function(outputLine) {
        return outputLine.indexOf("BENCH_ONCE_RESULT ") === 0;
    }).pop();
    if (!line) {
        throw new Error("missing one-shot benchmark result: " + result.stdout + "\n" + result.stderr);
    }
    return JSON.parse(line.slice("BENCH_ONCE_RESULT ".length));
}

async function runBenchmarkOnce(fixturePath) {
    var started = performance.now();
    var result = await convertOnce(fixturePath);
    var ms = Math.round((performance.now() - started) * 1000) / 1000;
    console.log("BENCH_ONCE_RESULT " + JSON.stringify({
        ms: ms,
        htmlBytes: Buffer.byteLength(result.value, "utf8"),
        peakRssMb: Math.round(readPeakRssMb() * 100) / 100
    }));
}

function runPersistentBenchmark(fixturePath, rounds) {
    var result = spawnSync(process.execPath, [__filename, "--bench", fixturePath, String(rounds)], {
        encoding: "utf8",
        timeout: 120000,
        env: process.env
    });
    if (result.error) {
        throw result.error;
    }
    if (result.status !== 0) {
        throw new Error("benchmark failed for " + fixturePath + "\n" + (result.stderr || result.stdout));
    }
    var line = result.stdout.split(/\r?\n/).filter(function(outputLine) {
        return outputLine.indexOf("BENCH_RESULT ") === 0;
    }).pop();
    if (!line) {
        throw new Error("missing benchmark result: " + result.stdout + "\n" + result.stderr);
    }
    return JSON.parse(line.slice("BENCH_RESULT ".length));
}

async function runBenchmarkMode(fixturePath, rounds) {
    await convertOnce(fixturePath);
    var timings = [];
    for (var round = 0; round < rounds; round += 1) {
        var started = performance.now();
        await convertOnce(fixturePath);
        timings.push(Math.round((performance.now() - started) * 1000) / 1000);
    }
    var sorted = timings.slice().sort(function(a, b) { return a - b; });
    var median = sorted.length % 2 === 1 ?
        sorted[(sorted.length - 1) / 2] :
        (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
    var peakRssMb = readPeakRssMb();
    console.log("BENCH_RESULT " + JSON.stringify({
        rounds: rounds,
        timingsMs: timings,
        minMs: sorted[0],
        medianMs: Math.round(median * 1000) / 1000,
        maxMs: sorted[sorted.length - 1],
        peakRssMb: Math.round(peakRssMb * 100) / 100
    }));
}

function convertOnce(fixturePath) {
    return mammoth.convertToHtml({path: fixturePath}, {toc: true});
}

function readPeakRssMb() {
    try {
        var status = fs.readFileSync("/proc/self/status", "utf8");
        var match = /VmHWM:\s+(\d+)\s+kB/.exec(status);
        return match ? parseInt(match[1], 10) / 1024 : process.memoryUsage().rss / 1024 / 1024;
    } catch (error) {
        return process.memoryUsage().rss / 1024 / 1024;
    }
}

async function buildExternalDelivery(profile, fixturePath, outputDir) {
    var rootName = "weekly-express-report";
    var stagingRoot = path.join(outputDir, "delivery", rootName);
    var assetsDir = path.join(stagingRoot, "assets");
    fs.mkdirSync(assetsDir, {recursive: true});

    var imageFiles = [];
    var imageIndex = 0;
    var convertImage = mammoth.images.imgElement(function(element) {
        imageIndex += 1;
        var filename = "image-" + pad(imageIndex, 3) + ".png";
        var archivePath = "assets/" + filename;
        var targetPath = path.join(stagingRoot, archivePath);
        return element.readAsBuffer().then(function(buffer) {
            fs.writeFileSync(targetPath, buffer);
            imageFiles.push({sourcePath: targetPath, archivePath: archivePath});
            return {src: archivePath};
        });
    });

    var result = await mammoth.convertToHtml({path: fixturePath}, {
        toc: true,
        convertImage: convertImage
    });
    var title = "上周快报交付包";
    var html = reportHtml.wrapReportHtml(title, result.value);
    var htmlPath = path.join(stagingRoot, "index.html");
    fs.writeFileSync(htmlPath, html, "utf8");

    var packageResult = await reportDelivery.createDeliveryPackages({
        outputDir: path.join(outputDir, "packages"),
        rootName: rootName,
        packagePrefix: "express-report-package",
        maxFilesPerPackage: LIMITS.filesPerPackage,
        files: [{sourcePath: htmlPath, archivePath: "index.html"}].concat(imageFiles)
    });

    var packageChecks = await Promise.all(packageResult.packages.map(function(packageInfo) {
        return JSZip.loadAsync(fs.readFileSync(packageInfo.path)).then(function(zip) {
            packageInfo.zipEntries = Object.keys(zip.files).filter(function(name) {
                return !zip.files[name].dir;
            }).length;
            return packageInfo;
        });
    }));

    return {
        title: title,
        htmlPath: htmlPath,
        htmlBytes: Buffer.byteLength(html, "utf8"),
        imageCount: imageFiles.length,
        messages: result.messages,
        packageCount: packageResult.packageCount,
        packages: packageChecks.map(function(packageInfo) {
            return {
                name: packageInfo.name,
                path: packageInfo.path,
                bytes: packageInfo.bytes,
                fileCount: packageInfo.fileCount,
                zipEntries: packageInfo.zipEntries
            };
        }),
        manifestPath: packageResult.manifestPath
    };
}

function countMatches(value, pattern) {
    var matches = value.match(pattern);
    return matches ? matches.length : 0;
}

function optionValue(name, defaultValue) {
    var index = process.argv.indexOf(name);
    return index === -1 ? defaultValue : process.argv[index + 1];
}

function pad(value, width) {
    return String(value).padStart(width || 2, "0");
}

function escapeXml(value) {
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}
