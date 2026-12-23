import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { pastLogo } from "../scripts/past-logo.mjs";

// A white 100 x 200 picture with one black box on it
const picture = (box) => {
  const rows = [];
  for (let y = 0; y < 200; y++) {
    const row = Buffer.alloc(401, 255);
    row[0] = 0;
    if (y >= box.top && y < box.top + 20) row.fill(0, 1 + 30 * 4, 1 + 70 * 4);
    rows.push(row);
  }
  const part = (type, body) => {
    const size = Buffer.alloc(4);
    size.writeUInt32BE(body.length);
    return Buffer.concat([size, Buffer.from(type), body, Buffer.alloc(4)]);
  };
  const head = Buffer.from([0, 0, 0, 100, 0, 0, 0, 200, 8, 6, 0, 0, 0]);
  return Buffer.concat([Buffer.alloc(8), part("IHDR", head), part("IDAT", deflateSync(Buffer.concat(rows))), part("IEND", Buffer.alloc(0))]);
};

test("a logo in the middle is still the opening screen", () => assert.equal(pastLogo(picture({ top: 90 })), false));
test("a button near the bottom is a real page", () => assert.equal(pastLogo(picture({ top: 160 })), true));
