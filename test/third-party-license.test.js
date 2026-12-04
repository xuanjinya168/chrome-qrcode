"use strict";

// 第三方版权守卫。
// 覆盖 README「许可」章节：
//   "`qrcode-generator.js` 是 Kazuhiko Arase 的二维码编码库，版权归原作者所有，同样以 MIT 许可发布。"
//   "This project is released under the MIT License."（指向 LICENSE）

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");

function read(file) {
  return fs.readFileSync(path.join(ROOT, file), "utf8");
}

test("qrcode-generator.js 顶部保留 Kazuhiko Arase 版权声明", () => {
  const source = read("qrcode-generator.js");
  const header = source.slice(0, 2000);

  assert.match(
    header,
    /Copyright \(c\)\s*\d{4}\s*Kazuhiko Arase/,
    "qrcode-generator.js 顶部必须保留 Kazuhiko Arase 的版权声明",
  );
  assert.match(
    header,
    /QR Code Generator for JavaScript/,
    "qrcode-generator.js 顶部必须保留原始库标题",
  );
  assert.match(
    header,
    /https?:\/\/www\.d-project\.com\//,
    "qrcode-generator.js 顶部必须保留原作者项目地址",
  );
});

test("qrcode-generator.js 顶部保留 MIT 许可链接", () => {
  const source = read("qrcode-generator.js");
  const header = source.slice(0, 2000);

  assert.match(
    header,
    /Licensed under the MIT license/i,
    "qrcode-generator.js 顶部必须声明 MIT 许可",
  );
  assert.match(
    header,
    /https?:\/\/(www\.)?opensource\.org\/licenses\/mit-license\.php/i,
    "qrcode-generator.js 顶部必须保留 MIT 许可链接",
  );
});

test("LICENSE 提到第三方库 qrcode-generator.js", () => {
  const license = read("LICENSE");

  assert.match(
    license,
    /qrcode-generator\.js/,
    "LICENSE 必须提到第三方库 qrcode-generator.js",
  );
  assert.match(
    license,
    /Kazuhiko Arase/,
    "LICENSE 必须提到原作者 Kazuhiko Arase",
  );
});
