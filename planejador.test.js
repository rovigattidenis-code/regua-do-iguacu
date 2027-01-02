// Planejador de visita. Rode com: node --test
const test = require("node:test");
const assert = require("node:assert");
const p = require("./painel.js");
const TEXTOS = require("./idiomas.js");

test.afterEach(() => p.definirIdioma("pt"));

const HOJE = "2026-11-20";
const AGORA = Date.parse("2026-11-20T10:30:00-03:00");
const DIAS = ["2026-11-20", "2026-11-21", "2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26"];

// Previsao no formato do Open-Meteo para 7 dias; `ajuste(dia, h)` muda horas especificas.
function previsao(ajuste) {
  const hourly = { time: [], temperature_2m: [], apparent_temperature: [], precipitation_probability: [], weather_code: [], uv_index: [], cloud_cover: [], relative_humidity_2m: [], wind_speed_10m: [], surface_pressure: [], cape: [] };
  DIAS.forEach((dia) => {
    for (let h = 0; h < 24; h++) {
      const x = { temp: 26, sens: 28, chuva: 5, cod: 1, uv: 6, nuvens: 20, ...(ajuste ? ajuste(dia, h) : {}) };
      hourly.time.push(dia + "T" + String(h).padStart(2, "0") + ":00");
      hourly.temperature_2m.push(x.temp);
      hourly.apparent_temperature.push(x.sens);
      hourly.precipitation_probability.push(x.chuva);
      hourly.weather_code.push(x.cod);
      hourly.uv_index.push(x.uv);
      hourly.cloud_cover.push(x.nuvens);
      hourly.relative_humidity_2m.push(x.umid == null ? 70 : x.umid);
      hourly.wind_speed_10m.push(10);
      hourly.surface_pressure.push(1009);
      hourly.cape.push(x.cape == null ? 800 : x.cape);
    }
  });
  return {
    elevation: 162, hourly,
    daily: { time: DIAS, sunrise: DIAS.map((d) => d + "T05:25"), sunset: DIAS.map((d) => d + "T18:52"), precipitation_sum: DIAS.map(() => 0) },
  };
}

const rio = (v, extra) => ({
  vazao_m3s: v, medicao: "2026-11-20T10:00:00-03:00", tendencia: "estavel", variacao_24h_m3s: 0, ...extra,
});

const plano = (d, om, data, relatos) => p.planejarVisita(d, om || previsao(), data || HOJE, HOJE, 10, AGORA, relatos || []);

test("dia bom: rio baixo e tempo firme", () => {
  const r = plano(rio(2000));
  assert.strictEqual(r.lados.BR.nivel, "boa");
  assert.strictEqual(r.lados.BR.rotulo, "Boa hora para ir");
  assert.strictEqual(r.confianca, "medida");
  assert.ok(r.rio[0].texto.startsWith("Agora: 2.000 m³/s"));
  assert.strictEqual(r.rio[0].fonte, "ana");
});

test("Garganta fora de servico deixa o lado argentino so em atencao, nao em consulte", () => {
  const r = plano(rio(2000));
  assert.strictEqual(r.lados.AR.nivel, "atencao");
  const g = r.lados.AR.motivos.find((m) => /Garganta/.test(m.texto));
  assert.strictEqual(g.fonte, "parque");
  assert.ok(r.lados.AR.motivos.some((m) => /Circuito Superior, Circuito Inferior: vazão dentro/.test(m.texto)));
});

test("passarela acima do limite: lado brasileiro pede consulta", () => {
  const r = plano(rio(9000));
  assert.strictEqual(r.lados.BR.nivel, "consulte");
  assert.ok(r.lados.BR.motivos.some((m) => /Passarela principal: vazão acima de 8.000/.test(m.texto) && m.fonte === "estimativa"));
  // Os circuitos argentinos (11.000) ainda estao dentro.
  assert.strictEqual(r.lados.AR.nivel, "atencao");
});

test("todas as atracoes argentinas acima do limite: consulte", () => {
  assert.strictEqual(plano(rio(12000)).lados.AR.nivel, "consulte");
});

test("raios no horario da visita: consulte nos dois lados", () => {
  const om = previsao((dia, h) => (h >= 14 && h <= 16 ? { chuva: 80, cod: 95 } : {}));
  const r = plano(rio(2000), om);
  assert.strictEqual(r.lados.BR.nivel, "consulte");
  assert.strictEqual(r.lados.AR.nivel, "consulte");
  assert.match(r.clima[0].texto, /^Trovoada moderada entre 14h e 17h/);
  assert.strictEqual(r.clima[0].fonte, "previsao");
});

test("trovoada fraca e isolada fica so em atencao", () => {
  const om = previsao((dia, h) => (h === 15 ? { chuva: 30, cod: 95, cape: 600 } : {}));
  const r = plano(rio(2000), om);
  assert.strictEqual(r.clima[0].nivel, "atencao");
  assert.match(r.clima[0].texto, /^Trovoada fraca possível entre 15h e 16h/);
  assert.strictEqual(r.lados.BR.nivel, "atencao");
});

test("tempestade forte pela energia da atmosfera (CAPE) e aviso de granizo", () => {
  const forte = plano(rio(2000), previsao((dia, h) => (h === 14 ? { chuva: 90, cod: 95, cape: 3200 } : {})));
  assert.match(forte.clima[0].texto, /^Tempestade forte entre 14h e 15h/);
  assert.doesNotMatch(forte.clima[0].texto, /granizo/);
  const granizo = plano(rio(2000), previsao((dia, h) => (h === 14 ? { chuva: 60, cod: 96, cape: 1500 } : {})));
  assert.match(granizo.clima[0].texto, /^Tempestade forte .*vento\. Pode ter granizo\. É provável/);
  assert.strictEqual(granizo.lados.AR.nivel, "consulte");
});

test("intensidade dos raios traduzida", () => {
  p.definirIdioma("es");
  const r = plano(rio(2000), previsao((dia, h) => (h === 14 ? { chuva: 90, cod: 99 } : {})));
  assert.match(r.clima[0].texto, /^Tormenta fuerte entre .*viento\. Puede haber granizo\. Es probable/);
});

test("chuva so a tarde: alerta leve e dica para ir cedo", () => {
  const om = previsao((dia, h) => (h >= 14 && h <= 17 ? { chuva: 70, cod: 61 } : { nuvens: 80 }));
  const r = plano(rio(2000), om);
  assert.strictEqual(r.lados.BR.nivel, "boa");
  assert.match(r.clima[0].texto, /Chuva prevista à tarde/);
  assert.match(r.dica, /Vá cedo: a chuva deve começar perto das 14h/);
});

test("amanha usa a tendencia e marca como estimativa", () => {
  const r = plano(rio(7500, { tendencia: "subindo", variacao_24h_m3s: 800 }), null, "2026-11-21");
  assert.strictEqual(r.confianca, "tendencia");
  assert.strictEqual(r.vEst, 8300);
  assert.strictEqual(r.rio[0].fonte, "estimativa");
  assert.strictEqual(r.lados.BR.nivel, "consulte");
});

test("depois de 2 dias a projecao para de crescer e o rio vira incerto", () => {
  const r = plano(rio(5000, { variacao_24h_m3s: 1000 }), null, "2026-11-25");
  assert.strictEqual(r.confianca, "incerta");
  assert.strictEqual(r.vEst, 7000);
  assert.match(r.rio[0].texto, /Mais de 2 dias à frente/);
});

test("chuva rio acima alerta para os proximos dias", () => {
  const r = plano(rio(3000, { montante: { chuva_24h_mm: 35 } }), null, "2026-11-21");
  assert.ok(r.rio.some((m) => m.nivel === "atencao" && /Choveu 35,0 mm rio acima/.test(m.texto)));
});

test("leitura atrasada pede consulta", () => {
  const r = plano(rio(2000, { medicao: "2026-11-20T02:00:00-03:00" }));
  assert.strictEqual(r.lados.BR.nivel, "consulte");
  assert.strictEqual(r.rio[0].fonte, "ana");
});

test("relato de fechamento vale para hoje, mas nao para outro dia", () => {
  const relatos = [{ local: "br-passarela", situacao: "fechado", quando: "2026-11-20T08:00:00-03:00", indefinido: false }];
  assert.strictEqual(plano(rio(2000), null, HOJE, relatos).lados.BR.nivel, "consulte");
  assert.strictEqual(plano(rio(2000), null, "2026-11-21", relatos).lados.BR.nivel, "boa");
});

test("dia sem previsao avisa e nao quebra", () => {
  const r = p.planejarVisita(rio(2000), previsao(), "2026-12-10", HOJE, 10, AGORA, []);
  assert.strictEqual(r.clima[0].texto, "Ainda não há previsão do tempo para este dia.");
  assert.strictEqual(r.dica, null);
});

test("datas oferecidas vao de hoje ao fim da previsao", () => {
  assert.deepStrictEqual(p.datasPlanejador(previsao(), "2026-11-22"), DIAS.slice(2));
});

test("cada lado aponta o site oficial", () => {
  const r = plano(rio(2000));
  assert.strictEqual(r.lados.BR.site.url, "https://cataratasdoiguacu.com.br/");
  assert.strictEqual(r.lados.AR.site.url, "https://iguazuargentina.com/");
});

test("textos do planejador so alertam, nunca proibem, em todos os idiomas", () => {
  for (const lang of ["pt", "en", "es", "fr", "de", "it", "ja", "ru", "ko", "zh"]) {
    for (const [k, v] of Object.entries(TEXTOS[lang])) {
      if (!k.startsWith("plan.")) continue;
      assert.doesNotMatch(v, /evite|proibid|não vá|nao va|don't go|avoid|forbidden|prohibid|no vaya|n'allez pas|évitez|interdit|verboten|vermeiden|vietat|eviti|non vada/i, lang + " " + k);
    }
  }
});

test("planejador traduzido", () => {
  p.definirIdioma("en");
  const r = plano(rio(9000));
  assert.strictEqual(r.lados.BR.rotulo, "Check before you leave");
  assert.ok(r.lados.BR.motivos.some((m) => /Main walkway: flow above 8,000/.test(m.texto)));
});

test("UV maximo e umidade no horario da visita", () => {
  const om = previsao((dia, h) => ({ uv: h === 12 ? 9.4 : 3, umid: h === 9 ? 85 : h === 15 ? 55 : 70 }));
  const m = plano(rio(2000), om).metricas;
  assert.strictEqual(m.uvMax, 9.4);
  assert.strictEqual(m.uvNivel, "Muito alto");
  assert.strictEqual(m.umidMin, 55);
  assert.strictEqual(m.umidMax, 85);
});

test("sem previsao para o dia nao ha UV nem umidade", () => {
  assert.strictEqual(p.planejarVisita(rio(2000), previsao(), "2026-12-10", HOJE, 10, AGORA, []).metricas, null);
});

test("depois das 17h a lista comeca em amanha", () => {
  assert.strictEqual(p.datasPlanejador(previsao(), HOJE, 16)[0], HOJE);
  assert.strictEqual(p.datasPlanejador(previsao(), HOJE, 17)[0], "2026-11-21");
});

test("rio subindo agora e caindo em 24 h: amanha nao promete queda", () => {
  const d = rio(2381, { tendencia: "subindo", taxa_m3s_por_hora: 147, variacao_24h_m3s: -229 });
  const r = plano(d, null, "2026-11-21");
  assert.strictEqual(r.vEst, 2381);
  assert.match(r.rio[0].texto, /mudou de direção/);
});

test("hoje, o que ja passou nao vira conselho", () => {
  const om = previsao((d, h) => (d === HOJE && h >= 9 && h <= 11 ? { chuva: 90, cod: 96, uv: 9 } : {}));
  const r = p.resumoClima(om, HOJE, 14);
  assert.match(p.sugestaoDia(r, 2000), /raios/);
  assert.doesNotMatch(p.sugestaoDia(r, 2000, 14), /raios|sol forte/);
  const tarde = p.planejarVisita(rio(2000), om, HOJE, HOJE, 14, AGORA, []);
  assert.ok(tarde.clima.every((m) => m.nivel === "boa"));
  assert.strictEqual(tarde.dica, null);
});

test("destaca o dia com menos chance de chuva", () => {
  assert.strictEqual(p.diaMenosChuva([{ chuva: 70 }, { chuva: 51, raio: true }, { chuva: 51, raio: false }]), 2);
  assert.strictEqual(p.diaMenosChuva([{ chuva: 10 }, { chuva: 10 }]), -1);
});
