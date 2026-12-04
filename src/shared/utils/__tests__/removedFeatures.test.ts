// The mobile project has no Node typings; declare only what this source-scan guard needs.
declare const require: (id: string) => any;
declare const __dirname: string;
const fs = require("fs");
const path = require("path");

/**
 * Products, samples and gifts are not part of Mediate MR. This guard fails if any of them is reintroduced in the
 * mobile source (the generated API types only keep the read-only historical response model).
 */
const SRC = path.resolve(__dirname, "../../..");
const FORBIDDEN = /product_details|sample_quantity|gift_quantity|samples_count|\bproductName\b|\bsampleQuantity\b|\bgiftQuantity\b|\bProductDetailDto\b|\b(?:Samples|Gifts?) (?:Given|Distributed)\b|Promoted Products/;

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }) as any[]) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules") continue;
      walk(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name) && entry.name !== "schema.d.ts") {
      out.push(full);
    }
  }
  return out;
}

describe("removed features stay removed", () => {
  it("no product / sample / gift entry code exists in the mobile source", () => {
    const offenders = walk(SRC).filter((f: string) => FORBIDDEN.test(fs.readFileSync(f, "utf8")));
    expect(offenders.map((f: string) => path.relative(SRC, f))).toEqual([]);
  });
});
