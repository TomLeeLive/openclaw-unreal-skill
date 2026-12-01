// OpenClaw refuses to register a tool that the plugin manifest does not declare
// in contracts.tools ("plugin must declare contracts.tools before registering
// agent tools"). The manifest is a separate file from the code that registers
// the tools, so the two drift silently — this test ties them together.
//
//   node --test --test-force-exit tests/*.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");

const manifest = JSON.parse(read("../extension/openclaw.plugin.json"));

function registeredTools(code) {
  const names = [];
  const pattern = /registerTool\(\s*\{\s*name:\s*["']([^"']+)["']/g;
  for (const match of code.matchAll(pattern)) names.push(match[1]);
  return names.sort();
}

test("the manifest declares contracts.tools", () => {
  assert.ok(Array.isArray(manifest.contracts?.tools), "contracts.tools is missing");
  assert.ok(manifest.contracts.tools.length > 0, "contracts.tools is empty");
});

for (const file of ["../extension/index.ts", "../extension/dist/index.js"]) {
  test(`contracts.tools matches the tools registered in ${file}`, () => {
    const registered = registeredTools(read(file));
    assert.ok(registered.length > 0, `found no registerTool calls in ${file}`);
    assert.deepEqual([...manifest.contracts.tools].sort(), registered);
  });
}
