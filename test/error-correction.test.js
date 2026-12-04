"use strict";

// 纠错级别回退守卫。
// 覆盖 README「智能纠错」：
//   "二维码以 SVG 绘制，优先使用 H 级纠错；内容过长时会依次降到 Q、M、L 级别以确保生成成功。"
//   "Error correction starts at level H and falls back to Q, M, then L when the text is
//    too long to ensure successful generation."
//
// README 没有描述「所有级别都放不下」时的行为，这里按任务要求断言会抛出 too large 类错误。

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");

const EXPECTED_LEVELS = ["H", "Q", "M", "L"];

// 每次调用都新建一个干净的 context：qr-renderer.js 开头有
// `if (window.QRCodeGenerator) return;`，复用 context 会拿不到新实例。
function loadExtensionRuntime() {
  const sandbox = {};

  // qr-renderer.js 需要 window；把自己当作 window 即可让 window.QRCodeGenerator
  // 落到 context 全局上，供后续读取。
  sandbox.window = sandbox;

  // drawToSVG 只用到 createElementNS + setAttribute/appendChild/style。
  const documentStub = {
    createElementNS() {
      return {
        style: {},
        setAttribute() {},
        appendChild() {},
      };
    },
  };
  sandbox.document = documentStub;

  vm.createContext(sandbox);

  for (const file of ["qrcode-generator.js", "qr-renderer.js"]) {
    const code = fs.readFileSync(path.join(ROOT, file), "utf8");
    vm.runInContext(code, sandbox, { filename: file });
  }

  // 刻意不提供 exports / define，让 qrcode-generator.js 的 UMD 尾部走
  // 「什么都不做」分支，把 qrcode 留在 context 全局上（浏览器里的行为）。
  assert.strictEqual(typeof sandbox.qrcode, "function", "qrcode 未挂到全局");
  assert.strictEqual(
    typeof sandbox.QRCodeGenerator,
    "object",
    "QRCodeGenerator 未挂到 window",
  );

  return sandbox;
}

function makeContainer() {
  return {
    replaced: null,
    replaceChildren(node) {
      this.replaced = node;
    },
  };
}

// 绕过 qr-renderer 的回退逻辑，直接问编码库「这个级别单独能不能放下」。
// 用来构造并验证测试前提（H 放不下 / L 放得下 / 都放不下）。
function fitsAtLevel(sandbox, text, level) {
  try {
    const model = sandbox.qrcode(0, level);
    model.addData(text, "Byte");
    model.make();
    return true;
  } catch {
    return false;
  }
}

// 与 qr-renderer.js 的 prepareLibrary() 保持一致，保证直接调用与 render() 的
// 字节编码相同（UTF-8）。
function useUtf8(sandbox) {
  const utf8 = sandbox.qrcode.stringToBytesFuncs["UTF-8"];
  if (utf8) sandbox.qrcode.stringToBytes = utf8;
}

test("qr-renderer.js 中 ERROR_LEVELS 顺序为 H → Q → M → L", () => {
  const source = fs.readFileSync(path.join(ROOT, "qr-renderer.js"), "utf8");

  const match = source.match(
    /ERROR_LEVELS\s*=\s*\[([^\]]*)\]/,
  );
  assert.ok(match, "qr-renderer.js 中找不到 ERROR_LEVELS 定义");

  const levels = match[1]
    .split(",")
    .map((part) => part.trim().replace(/^["']|["']$/g, ""))
    .filter((part) => part.length > 0);

  assert.deepStrictEqual(levels, EXPECTED_LEVELS);
});

test("短文本使用 H 级纠错", () => {
  const sandbox = loadExtensionRuntime();
  const container = makeContainer();

  const result = sandbox.QRCodeGenerator.render(container, "https://example.com");

  assert.strictEqual(result.errorCorrectionLevel, "H");
  assert.ok(result.moduleCount >= 21, "moduleCount 不合理");
  assert.strictEqual(container.replaced, result.canvas, "SVG 未挂到容器上");
});

test("H 放不下但 L 放得下的文本会降级，且降级顺序遵循 H → Q → M → L", () => {
  const sandbox = loadExtensionRuntime();
  useUtf8(sandbox);

  // 逐级试探：每档长度都要求「该级别放不下、下一级别放得下」。
  const cases = [
    { length: 1500, expected: "Q" },
    { length: 2000, expected: "M" },
    { length: 2500, expected: "L" },
  ];

  for (const { length, expected } of cases) {
    const text = "A".repeat(length);
    const expectedIndex = EXPECTED_LEVELS.indexOf(expected);

    // 前提：比 expected 更高的级别都放不下。
    for (let i = 0; i < expectedIndex; i += 1) {
      assert.strictEqual(
        fitsAtLevel(sandbox, text, EXPECTED_LEVELS[i]),
        false,
        `前提不成立：${length} 字符在 ${EXPECTED_LEVELS[i]} 级应当放不下`,
      );
    }
    // 前提：expected 级别本身放得下（因此 L 一定放得下）。
    assert.strictEqual(
      fitsAtLevel(sandbox, text, expected),
      true,
      `前提不成立：${length} 字符在 ${expected} 级应当放得下`,
    );

    const result = sandbox.QRCodeGenerator.render(makeContainer(), text);

    assert.notStrictEqual(
      result.errorCorrectionLevel,
      "H",
      `${length} 字符不应停留在 H 级`,
    );
    assert.strictEqual(
      result.errorCorrectionLevel,
      expected,
      `${length} 字符应当降到 ${expected} 级`,
    );
    assert.ok(
      EXPECTED_LEVELS.indexOf(result.errorCorrectionLevel) >
        EXPECTED_LEVELS.indexOf("H"),
      "最终级别应当低于 H",
    );
  }
});

test("所有级别都放不下的文本抛出 too large 类错误", () => {
  const sandbox = loadExtensionRuntime();
  useUtf8(sandbox);

  const text = "A".repeat(4000);

  // 前提：连 L 都放不下。
  for (const level of EXPECTED_LEVELS) {
    assert.strictEqual(
      fitsAtLevel(sandbox, text, level),
      false,
      `前提不成立：4000 字符在 ${level} 级应当放不下`,
    );
  }

  assert.throws(
    () => sandbox.QRCodeGenerator.render(makeContainer(), text),
    (error) => {
      // 错误是在 vm context 里构造的，与测试文件不属同一个 realm，
      // 所以不能用 instanceof Error，要用跨 realm 安全的判断。
      assert.strictEqual(
        Object.prototype.toString.call(error),
        "[object Error]",
        "应当抛出 Error 实例",
      );
      assert.match(error.message, /too large/i);
      return true;
    },
  );
});
