import { test } from "node:test";
import assert from "node:assert/strict";
import {
  crc8,
  crc16ccitt,
  crc32,
  sum8,
  xor8,
  parity8,
} from "../engine/index.js";

const check = [..."123456789"].map(c => c.charCodeAt(0));

test("CRC 標準檢查值（字串 123456789）", () => {
  assert.equal(crc8(check), 0xf4);
  assert.equal(crc16ccitt(check), 0x29b1);
  assert.equal(crc32(check), 0xcbf43926);
});

test("8 位元加總與 XOR", () => {
  assert.equal(sum8([0xff, 0x02]), 0x01);
  assert.equal(xor8([0xf0, 0x0f, 0xff]), 0x00);
});

test("同位位元（偶同位）", () => {
  assert.equal(parity8(0b0000_0000), 0);
  assert.equal(parity8(0b0000_0111), 1);
  assert.equal(parity8(0xff), 0);
});
