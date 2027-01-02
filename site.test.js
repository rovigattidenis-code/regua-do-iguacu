// Textos da pagina inicial. Rode com: node --test
const test = require("node:test");
const assert = require("node:assert");
global.window = {};
require("./site/textos-site.js");
const T = global.window.TextosSite;

test("todo texto da pagina inicial existe em todos os idiomas", () => {
  const vars = (s) => (JSON.stringify(s).match(/\{\w+\}/g) || []).sort();
  for (const l of ["en", "es", "fr", "de", "it", "ja", "ru", "ko", "zh"]) {
    assert.deepStrictEqual(Object.keys(T[l]).sort(), Object.keys(T.pt).sort(), l);
    for (const k of Object.keys(T.pt)) assert.deepStrictEqual(vars(T[l][k]), vars(T.pt[k]), l + " " + k);
    assert.strictEqual(T[l].faq.length, T.pt.faq.length, l);
    assert.strictEqual(T[l].politica.length, T.pt.politica.length, l);
  }
});
