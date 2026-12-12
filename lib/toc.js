var Html = require("./html");
var htmlPaths = require("./styles/html-paths");

exports.insertTableOfContents = insertTableOfContents;
exports.buildTableOfContents = buildTableOfContents;

function insertTableOfContents(nodes) {
    var headings = collectHeadings(nodes);
    if (headings.length === 0) {
        return nodes;
    }

    var toc = buildTableOfContents(headings);
    nodes.unshift(toc);
    return nodes;
}

function collectHeadings(nodes) {
    var headings = [];

    walk(nodes, function(node) {
        if (node.type !== "element" || !/^h[1-6]$/.test(node.tag.tagName)) {
            return;
        }

        var level = parseInt(node.tag.tagName.charAt(1), 10);
        var id = "heading-" + (headings.length + 1);
        node.tag = withUniqueId(node.tag, id);

        headings.push({
            level: level,
            id: id,
            text: nodeText(node)
        });
    });

    return headings;
}

function withUniqueId(tag, id) {
    var attributes = {};
    Object.keys(tag.attributes || {}).forEach(function(name) {
        attributes[name] = tag.attributes[name];
    });
    attributes.id = id;
    return htmlPaths.element(tag.tagName, attributes, {
        fresh: tag.fresh,
        separator: tag.separator
    });
}

function buildTableOfContents(headings) {
    var list = Html.freshElement("ol", {class: "toc-list"}, []);
    var stack = [{level: 0, children: list.children}];

    headings.forEach(function(heading) {
        while (stack.length > 1 && stack[stack.length - 1].level >= heading.level) {
            stack.pop();
        }

        var link = Html.freshElement("a", {
            class: "toc-link",
            href: "#" + heading.id
        }, [Html.text(heading.text)]);
        var item = Html.freshElement("li", {
            class: "toc-item toc-level-" + heading.level
        }, [link]);
        var childrenList = Html.freshElement("ol", {class: "toc-children"}, []);
        item.children.push(childrenList);
        stack[stack.length - 1].children.push(item);
        stack.push({level: heading.level, children: childrenList.children});
    });

    var title = Html.freshElement("p", {class: "toc-title"}, [Html.text("目录")]);
    return Html.freshElement("nav", {
        class: "mammoth-toc",
        "aria-label": "目录"
    }, [title, list]);
}

function walk(nodes, visitor) {
    nodes.forEach(function(node) {
        visitor(node);
        if (node.children) {
            walk(node.children, visitor);
        }
    });
}

function nodeText(node) {
    if (node.type === "text") {
        return node.value;
    }
    if (!node.children) {
        return "";
    }
    return node.children.map(nodeText).join("");
}

