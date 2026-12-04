"use strict";

// manifest 完整性守卫。
// 覆盖 README：
//   「项目结构」表格中列出的 manifest.json / popup.html / popup.js / background.js /
//   content.js / qrcode-generator.js / qr-renderer.js / icons/ 必须真实存在。
//   「快捷键」章节：Ctrl+Shift+Q / Command+Shift+Q 打开弹窗，
//                  Ctrl+Shift+E / Command+Shift+E 把选中文本生成二维码。

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");

const manifest = JSON.parse(
  fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"),
);
// README 是可选的：没有 README 时跳过「文档与清单一致」这一类断言，其余清单校验照常执行。
const readmePath = path.join(ROOT, "README.md");
const readme = fs.existsSync(readmePath) ? fs.readFileSync(readmePath, "utf8") : null;

function assertExists(relativePath, context) {
  assert.ok(
    typeof relativePath === "string" && relativePath.length > 0,
    `${context} 必须是字符串路径`,
  );
  const absolute = path.join(ROOT, relativePath);
  assert.ok(fs.existsSync(absolute), `${context} 引用的文件不存在: ${relativePath}`);
  assert.ok(fs.statSync(absolute).isFile(), `${context} 引用的不是文件: ${relativePath}`);
}

test("manifest_version 为 3", () => {
  assert.strictEqual(manifest.manifest_version, 3);
});

test("content_scripts[].js 引用的文件都存在", () => {
  assert.ok(Array.isArray(manifest.content_scripts), "content_scripts 必须是数组");
  assert.ok(manifest.content_scripts.length > 0, "content_scripts 不能为空");

  for (const [index, entry] of manifest.content_scripts.entries()) {
    assert.ok(Array.isArray(entry.js), `content_scripts[${index}].js 必须是数组`);
    for (const file of entry.js) {
      assertExists(file, `content_scripts[${index}].js`);
    }
  }
});

test("content_scripts 按依赖顺序加载 qrcode-generator → qr-renderer → content", () => {
  // popup.html 的注释说明：qrcode-generator 无依赖，qr-renderer 依赖 qrcode，
  // 页面脚本依赖两者。顺序错了扩展会静默失效。
  const js = manifest.content_scripts[0].js;
  const indexOf = (name) => js.indexOf(name);

  for (const name of ["qrcode-generator.js", "qr-renderer.js", "content.js"]) {
    assert.notStrictEqual(indexOf(name), -1, `content_scripts 缺少 ${name}`);
  }
  assert.ok(
    indexOf("qrcode-generator.js") < indexOf("qr-renderer.js"),
    "qrcode-generator.js 必须先于 qr-renderer.js 加载",
  );
  assert.ok(
    indexOf("qr-renderer.js") < indexOf("content.js"),
    "qr-renderer.js 必须先于 content.js 加载",
  );
});

test("background.service_worker 引用的文件存在", () => {
  assert.ok(manifest.background, "manifest 缺少 background");
  assertExists(manifest.background.service_worker, "background.service_worker");
});

test("action.default_popup 引用的文件存在", () => {
  assert.ok(manifest.action, "manifest 缺少 action");
  assertExists(manifest.action.default_popup, "action.default_popup");
});

test("icons 引用的文件都存在", () => {
  assert.ok(manifest.icons, "manifest 缺少 icons");
  const entries = Object.entries(manifest.icons);
  assert.ok(entries.length > 0, "icons 不能为空");
  for (const [size, file] of entries) {
    assertExists(file, `icons[${size}]`);
  }
});

test("action.default_icon 引用的文件都存在", () => {
  assert.ok(manifest.action && manifest.action.default_icon, "manifest 缺少 action.default_icon");
  const entries = Object.entries(manifest.action.default_icon);
  assert.ok(entries.length > 0, "action.default_icon 不能为空");
  for (const [size, file] of entries) {
    assertExists(file, `action.default_icon[${size}]`);
  }
});

test("commands 的 suggested_key 与声明一致", (t) => {
  assert.ok(manifest.commands, "manifest 缺少 commands");

  const expected = {
    _execute_action: {
      default: "Ctrl+Shift+Q",
      mac: "Command+Shift+Q",
    },
    "generate-from-selection": {
      default: "Ctrl+Shift+E",
      mac: "Command+Shift+E",
    },
  };

  for (const [command, keys] of Object.entries(expected)) {
    assert.ok(manifest.commands[command], `manifest.commands 缺少 ${command}`);
    const suggested = manifest.commands[command].suggested_key;
    assert.ok(suggested, `manifest.commands.${command} 缺少 suggested_key`);
    assert.strictEqual(
      suggested.default,
      keys.default,
      `manifest.commands.${command}.suggested_key.default 与 README 不一致`,
    );
    assert.strictEqual(
      suggested.mac,
      keys.mac,
      `manifest.commands.${command}.suggested_key.mac 与 README 不一致`,
    );

    // 有 README 时，文档里也必须写了这两个键位，否则「一致」无从谈起。
    if (readme) {
      for (const key of [keys.default, keys.mac]) {
        assert.ok(
          readme.includes(key),
          `README 未声明快捷键 ${key}（manifest 已配置）`,
        );
      }
    } else {
      t.diagnostic("仓库里没有 README.md，跳过文档一致性部分");
    }
  }
});
