var crypto = require("crypto");
var fs = require("fs");
var path = require("path");

var JSZip = require("jszip");

var DEFAULT_MAX_FILES_PER_PACKAGE = 20;
var DEFAULT_ROOT_NAME = "report-delivery";

exports.DEFAULT_MAX_FILES_PER_PACKAGE = DEFAULT_MAX_FILES_PER_PACKAGE;
exports.planFileGroups = planFileGroups;
exports.createDeliveryPackages = createDeliveryPackages;
exports.hashFile = hashFile;

function planFileGroups(files, maxFilesPerPackage) {
    var limit = normalizeLimit(maxFilesPerPackage);
    var groups = [];
    for (var index = 0; index < files.length; index += limit) {
        groups.push(files.slice(index, index + limit));
    }
    return groups;
}

function createDeliveryPackages(options) {
    options = options || {};
    var outputDir = path.resolve(options.outputDir || ".");
    var rootName = sanitizeRootName(options.rootName || DEFAULT_ROOT_NAME);
    var maxFiles = normalizeLimit(options.maxFilesPerPackage);
    var packagePrefix = options.packagePrefix || rootName + "-package";

    fs.mkdirSync(outputDir, {recursive: true});

    var reportFiles = (options.files || []).map(function(file) {
        var entry = normalizeFileEntry(file);
        var archivePath = joinArchivePath(rootName, entry.archivePath);
        var buffer = readEntryBuffer(entry);
        return {
            sourcePath: entry.sourcePath || null,
            archivePath: archivePath,
            bytes: buffer.length,
            sha256: sha256(buffer),
            buffer: buffer
        };
    });

    var manifest = {
        format: "mammoth-report-delivery-manifest",
        version: 1,
        rootName: rootName,
        maxFilesPerPackage: maxFiles,
        fileCount: reportFiles.length,
        files: reportFiles.map(function(file) {
            return manifestFile(file, rootName);
        })
    };

    var readme = {
        archivePath: joinArchivePath(rootName, "先读我-解压后合并.txt"),
        data: buildReadme(rootName, reportFiles.length, maxFiles)
    };
    var manifestEntry = {
        archivePath: joinArchivePath(rootName, "交付清单.json"),
        data: Buffer.from(JSON.stringify(manifest, null, 2), "utf8")
    };

    var allEntries = [readme, manifestEntry].concat(reportFiles);
    var groups = planFileGroups(allEntries, maxFiles);
    var packages = [];

    groups.forEach(function(groupFiles, groupIndex) {
        var packageNumber = groupIndex + 1;
        var packageCount = groups.length;
        var packageName = packagePrefix + "-" + twoDigits(packageNumber) + "-of-" + twoDigits(packageCount) + ".zip";
        var packagePath = path.join(outputDir, packageName);

        var packageInfo = {
            index: packageNumber,
            name: packageName,
            path: packagePath,
            fileCount: groupFiles.length,
            entries: groupFiles.map(function(file) {
                return file.archivePath;
            })
        };
        packages.push(packageInfo);
    });

    manifest.packageCount = packages.length;
    manifest.packages = packages.map(function(packageInfo) {
        return {
            index: packageInfo.index,
            name: packageInfo.name,
            fileCount: packageInfo.fileCount,
            files: packageInfo.entries
        };
    });
    manifestEntry.data = Buffer.from(JSON.stringify(manifest, null, 2), "utf8");

    var writeChain = Promise.resolve();
    packages.forEach(function(packageInfo, groupIndex) {
        var groupFiles = groups[groupIndex];
        var zip = new JSZip();
        groupFiles.forEach(function(file) {
            zip.file(file.archivePath, file.buffer || file.data);
        });
        writeChain = writeChain.then(function() {
            return zip.generateAsync({
                type: "nodebuffer",
                compression: "DEFLATE",
                compressionOptions: {level: 6}
            });
        }).then(function(buffer) {
            fs.writeFileSync(packageInfo.path, buffer);
            packageInfo.bytes = buffer.length;
        });
    });

    return writeChain.then(function() {
        var manifestPath = path.join(outputDir, "交付清单.json");
        fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf8");
        return {
            outputDir: outputDir,
            rootName: rootName,
            maxFilesPerPackage: maxFiles,
            fileCount: reportFiles.length,
            packageCount: packages.length,
            packages: packages,
            manifestPath: manifestPath,
            manifest: manifest
        };
    });
}

function normalizeFileEntry(file) {
    if (typeof file === "string") {
        return {sourcePath: file, archivePath: path.basename(file)};
    }
    if (!file || (!file.sourcePath && file.data === undefined && !file.buffer)) {
        throw new Error("Delivery file requires sourcePath, data, or buffer");
    }
    var archivePath = file.archivePath || (file.sourcePath ? path.basename(file.sourcePath) : "file");
    return {
        sourcePath: file.sourcePath || null,
        archivePath: archivePath.replace(/\\/g, "/"),
        data: file.data,
        buffer: file.buffer
    };
}

function readEntryBuffer(entry) {
    if (entry.buffer) {
        return Buffer.isBuffer(entry.buffer) ? entry.buffer : Buffer.from(entry.buffer);
    }
    if (entry.data !== undefined) {
        return Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data), "utf8");
    }
    return fs.readFileSync(entry.sourcePath);
}

function hashFile(sourcePath) {
    return sha256(fs.readFileSync(sourcePath));
}

function sha256(buffer) {
    return crypto.createHash("sha256").update(buffer).digest("hex");
}

function manifestFile(file, rootName) {
    return {
        path: stripRootPrefix(file.archivePath, rootName),
        archivePath: file.archivePath,
        bytes: file.bytes,
        sha256: file.sha256
    };
}

function stripRootPrefix(archivePath, rootName) {
    var prefix = rootName + "/";
    return archivePath.indexOf(prefix) === 0 ? archivePath.slice(prefix.length) : archivePath;
}

function joinArchivePath(rootName, relativePath) {
    return rootName + "/" + String(relativePath).replace(/^\/+/, "").replace(/\\/g, "/");
}

function sanitizeRootName(value) {
    var sanitized = String(value).replace(/[<>:"/\\|?*]/g, "_");
    var result = "";
    for (var index = 0; index < sanitized.length; index += 1) {
        var code = sanitized.charCodeAt(index);
        result += code < 32 ? "_" : sanitized.charAt(index);
    }
    return result.trim() || DEFAULT_ROOT_NAME;
}

function normalizeLimit(value) {
    var limit = parseInt(value || DEFAULT_MAX_FILES_PER_PACKAGE, 10);
    if (!isFinite(limit) || limit < 1) {
        return DEFAULT_MAX_FILES_PER_PACKAGE;
    }
    return limit;
}

function twoDigits(value) {
    return value < 10 ? "0" + value : String(value);
}

function buildReadme(rootName, fileCount, maxFiles) {
    return [
        "快报交付分包说明",
        "",
        "根目录：" + rootName,
        "交付文件数：" + fileCount,
        "每个包裹最多文件数：" + maxFiles,
        "",
        "这些 ZIP 是同一份报告的连续分包。请把所有 ZIP 解压到同一个文件夹，",
        "保留其中的 " + rootName + " 目录结构，再打开 " + rootName + "/index.html。",
        "目录锚点、HTML 与 assets 下的图片使用相对路径；只解压其中一个包会缺图或缺少清单。",
        "",
        "每个 ZIP 内的文件数均不超过 " + maxFiles + "。交付清单.json 记录每个文件的字节数与 SHA-256。",
        ""
    ].join("\n");
}
