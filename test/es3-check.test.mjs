import "./support/isolation.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const JSX_DIR = path.join(REPO_ROOT, "cep", "jsx");

function stripCommentsAndStrings(src) {
  let out = "";
  let i = 0;
  let state = "code"; // code | sq | dq | lineComment | blockComment | regex
  while (i < src.length) {
    const ch = src[i];
    const nx = src[i + 1];
    if (state === "code") {
      if (ch === "/" && nx === "/") {
        state = "lineComment";
        i += 2;
      } else if (ch === "/" && nx === "*") {
        state = "blockComment";
        i += 2;
      } else if (ch === '"') {
        out += '""';
        state = "dq";
        i++;
      } else if (ch === "'") {
        out += "''";
        state = "sq";
        i++;
      } else {
        out += ch;
        i++;
      }
    } else if (state === "lineComment") {
      if (ch === "\n") {
        out += "\n";
        state = "code";
      }
      i++;
    } else if (state === "blockComment") {
      if (ch === "*" && nx === "/") {
        state = "code";
        i += 2;
      } else {
        if (ch === "\n") out += "\n";
        i++;
      }
    } else if (state === "dq") {
      if (ch === "\\") {
        i += 2;
      } else if (ch === '"') {
        state = "code";
        i++;
      } else {
        i++;
      }
    } else if (state === "sq") {
      if (ch === "\\") {
        i += 2;
      } else if (ch === "'") {
        state = "code";
        i++;
      } else {
        i++;
      }
    }
  }
  return out;
}

const FORBIDDEN = [
  { name: "optional chaining/nullish", re: /\?\.|\?\?/ },
  { name: "const keyword", re: /\bconst\b/ },
  { name: "let keyword", re: /\blet\b/ },
  { name: "arrow function =>", re: /=>/ },
  { name: "template literal backtick", re: /`/ },
  { name: "Object.keys", re: /\bObject\.keys\b/ },
  { name: "Array.isArray", re: /\bArray\.isArray\b/ },
  { name: "Array ES5 methods (.forEach/.map/.filter)", re: /\.(forEach|map|filter|reduce|some|every)\s*\(/ },
  { name: "trailing comma", re: /,\s*[}\]]/ },
  { name: "non-existent Property.canSetValue", re: /(?<!\bout)\.canSetValue\b/ },
  { name: "undefined global AVItem constructor (use AEMCP_STUDIO.isAVItem)", re: /\bAVItem\b/ },
  { name: "unparenthesized chained ternary (ES3 parses left-associatively)", re: /\?[^;{}(),]*:[^;{}(),]*\?/ }
];

test("non-vendor JSX retains historical API/lexical guards (not an ES3 parser)", () => {
  const files = fs.readdirSync(JSX_DIR).filter((f) => f.endsWith(".jsx"));
  assert.ok(files.length >= 5, "Expected at least 5 JSX modules");

  for (const file of files) {
    const raw = fs.readFileSync(path.join(JSX_DIR, file), "utf8");
    const clean = stripCommentsAndStrings(raw);
    for (const rule of FORBIDDEN) {
      const m = clean.match(rule.re);
      assert.equal(m, null, `ES3 violation (${rule.name}) in ${file}: matched '${m?.[0]}'`);
    }
  }
});

test("ES3 lexical negative fixtures reject optional chaining", () => {
  const source = stripCommentsAndStrings("var x = obj?.value; // a?.b\nvar s = 'a?.b';");
  assert.ok(FORBIDDEN.some(rule => rule.re.test(source)));
  assert.equal(FORBIDDEN.some(rule => rule.re.test(stripCommentsAndStrings("var x = obj.value; var s = 'a?.b';"))), false);
});

test("AC-091 full ES3 grammar parser", { skip: "No acorn/esprima/espree/@babel/parser installed; dependency installation is outside WP-00 authorization. Lexical/VM checks do not prove ES3 syntax." }, () => {});
