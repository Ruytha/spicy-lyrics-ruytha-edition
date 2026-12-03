/// <reference types="bun" />
// Builds the custom edit player (src/components/Utils/CustomEdit/CustomEditPlayer.ts) as a
// plain browser module for the web editor, which has no build step of its own.
//   bun scripts/build-edit-player.ts <output file>
const out = process.argv[2];
if (!out) {
  console.error("Usage: bun scripts/build-edit-player.ts <output file>");
  process.exit(1);
}
const result = await Bun.build({
  entrypoints: [Bun.fileURLToPath(new URL("../src/components/Utils/CustomEdit/CustomEditPlayer.ts", import.meta.url))],
  format: "esm",
  target: "browser",
  minify: false,
});
if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
const code = await result.outputs[0].text();
await Bun.write(out, `// Generated from Spicy Lyrics (CustomEditPlayer.ts) by scripts/build-edit-player.ts. Don't edit by hand.\n${code}`);
console.log(`Wrote ${out} (${code.length} bytes)`);
