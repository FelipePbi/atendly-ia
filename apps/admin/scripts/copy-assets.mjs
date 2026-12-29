// Marca, ícones e fontes são os do app: uma cópia só no repositório. A folha de
// estilo pede tudo em /fonts, /icons e /brand, então eles precisam estar no
// `public` daqui.
import { cpSync } from "node:fs";
import { fileURLToPath } from "node:url";

cpSync(
  fileURLToPath(new URL("../../frontend/public", import.meta.url)),
  fileURLToPath(new URL("../public", import.meta.url)),
  { recursive: true },
);
