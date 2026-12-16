// Optional independent decoder. This module is not imported into the web UI.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { Dwg_File_Type, LibreDwg } from "@mlightcad/libredwg-web";
const input = fs.readFileSync(process.argv[2]);
const reader = await LibreDwg.create(
  fileURLToPath(
    new URL("./node_modules/@mlightcad/libredwg-web/wasm/", import.meta.url),
  ),
);
const data = reader.dwg_read_data(
  input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength),
  Dwg_File_Type.DWG,
);
const db = reader.convert(data);
fs.writeFileSync(
  process.argv[3],
  JSON.stringify(
    db.entities.map((e) => [
      e.handle,
      e.type,
      e.type === "TEXT" ? e.text : null,
    ]),
  ),
);
