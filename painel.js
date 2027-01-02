// Regras de leitura do dashboard. Nao toca na pagina, para poder ser testado com node --test.
(function (raiz, fabrica) {
  if (typeof module !== "undefined" && module.exports) module.exports = fabrica(require("./idiomas.js"));
  else raiz.Painel = fabrica(raiz.ReguaIdiomas);
})(typeof self !== "undefined" ? self : this, function (TEXTOS) {
  // Referencias vindas da imprensa, do Parque e das concessionarias, nao sao limites oficiais da ANA.
  // Unico lugar dos limites: a pagina inicial, a Regua, a tela dos hoteis e a das agencias leem daqui.
  const VAZAO_MEDIA = 1500;
  const VAZAO_PASSARELA = 8000;
  const VAZAO_REABERTURA = 6800;
  const VAZAO_GARGANTA = 7000;
  const VAZAO_CIRCUITOS = 11000;
  const VAZAO_CENICA = 350;
  const VAZAO_PICO = 17700;
  const ATRASO_MAX_MIN = 180;
  const M3_POR_PISCINA = 2500;
  const VALIDADE_RELATO_H = 12;
  const FUSO = "America/Sao_Paulo";

  const IDIOMAS = ["pt", "en", "es", "fr", "de", "it", "ja", "ru", "ko", "zh"];
  const LOCALE = { pt: "pt-BR", en: "en-US", es: "es-AR", fr: "fr-FR", de: "de-DE", it: "it-IT", ja: "ja-JP", ru: "ru-RU", ko: "ko-KR", zh: "zh-CN" };
  let lang = "pt";

  function definirIdioma(l) {
    if (IDIOMAS.includes(l)) lang = l;
    return lang;
  }
  const idioma = () => lang;

  // O primeiro idioma do aparelho que a pagina conhece; sem nenhum, ingles para o turista estrangeiro.
  function detectarIdioma(lista) {
    for (const l of lista || []) {
      const base = String(l).toLowerCase().slice(0, 2);
      if (IDIOMAS.includes(base)) return base;
    }
    return "en";
  }

  function t(chave, vars) {
    const texto = (TEXTOS[lang] && TEXTOS[lang][chave]) || TEXTOS.pt[chave] || chave;
    return texto.replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? vars[k] : m));
  }

  // Para informar que uma atracao voltou a funcionar, apague o campo foraDeServico.
  // Nomes e descricoes ficam em idiomas.js (atr.<id>.nome e atr.<id>.sub).
  const ATRACOES = [
    { id: "br-passarela", lado: "BR", limite: VAZAO_PASSARELA, reabertura: VAZAO_REABERTURA, fonte: "Urbia+Cataratas e ICMBio" },
    { id: "ar-garganta", lado: "AR", limite: VAZAO_GARGANTA, reabertura: null, fonte: "Iguazú Argentina S.A.", foraDeServico: true },
    { id: "ar-superior", lado: "AR", limite: VAZAO_CIRCUITOS, reabertura: null, fonte: "Parque Nacional Iguazú" },
    { id: "ar-inferior", lado: "AR", limite: VAZAO_CIRCUITOS, reabertura: null, fonte: "Parque Nacional Iguazú" },
  ];

  // Nomes e notas ficam em idiomas.js (ref.<id>.nome e ref.<id>.nota).
  const REFERENCIAS = [
    { id: "cenico", v: VAZAO_CENICA, limite: false },
    { id: "media", v: VAZAO_MEDIA, limite: false },
    { id: "reabre", v: VAZAO_REABERTURA, limite: false },
    { id: "garganta", v: VAZAO_GARGANTA, limite: true },
    { id: "fecha", v: VAZAO_PASSARELA, limite: true },
    { id: "circuitos", v: VAZAO_CIRCUITOS, limite: true },
    { id: "leitura1310", v: 13488, limite: false },
    { id: "pico", v: VAZAO_PICO, limite: false },
  ];

  const nomeAtracao = (a) => ({
    nome: t("atr." + a.id + ".nome"),
    sub: t("atr." + a.id + ".sub"),
    fora: a.foraDeServico ? t("atr." + a.id + ".fora") : null,
  });
  const nomeReferencia = (r) => ({ nome: t("ref." + r.id + ".nome"), nota: t("ref." + r.id + ".nota") });

  // Os nomes precisam ser iguais aos do formulario (criar-formulario.gs).
  const LOCAIS = [
    { id: "br-passarela", lado: "BR", nome: "Passarela principal (Brasil)" },
    { id: "br-trilha", lado: "BR", nome: "Trilha das Cataratas (Brasil)" },
    { id: "br-macuco", lado: "BR", nome: "Macuco Safari (Brasil)" },
    { id: "br-barco", lado: "BR", nome: "Passeio de barco (Brasil)" },
    { id: "ar-garganta", lado: "AR", nome: "Garganta del Diablo (Argentina)" },
    { id: "ar-superior", lado: "AR", nome: "Circuito Superior (Argentina)" },
    { id: "ar-inferior", lado: "AR", nome: "Circuito Inferior (Argentina)" },
    { id: "ar-macuco", lado: "AR", nome: "Sendero Macuco (Argentina)" },
    { id: "ar-verde", lado: "AR", nome: "Sendero Verde (Argentina)" },
    { id: "ar-trem", lado: "AR", nome: "Tren Ecológico (Argentina)" },
  ];
  const SITUACOES = { Fechado: "fechado", Restrito: "restrito", Reaberto: "aberto" };
  const rotuloSituacao = (s) => t("sit." + s);

  const num = (v, casas = 0) =>
    new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: casas, minimumFractionDigits: casas, useGrouping: "always" }).format(v);
  const comSinal = (v) =>
    new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: 0, signDisplay: "always", useGrouping: "always" }).format(v);

  function nivel(v) {
    const vezes = v / VAZAO_MEDIA;
    const chave = vezes < 0.8 ? "abaixo" : vezes <= 1.2 ? "normal" : "acima";
    return { chave, vezes };
  }

  function manchete(v) {
    const n = nivel(v);
    if (n.chave !== "acima") return t("manchete." + n.chave);
    return t(n.vezes < 2 ? "manchete.acima1" : "manchete.acima", { x: num(n.vezes, 1) });
  }

  function fraseTendencia(d) {
    if (!["subindo", "descendo", "estavel"].includes(d.tendencia)) return t("tend.indisp");
    const r = t("tend." + d.tendencia);
    // A direcao vem das ultimas horas; a variacao em 24 h entra depois, como contexto.
    if (d.taxa_m3s_por_hora != null && d.variacao_24h_m3s != null)
      return t("tend.ambos", { r, h: comSinal(d.taxa_m3s_por_hora), d: comSinal(d.variacao_24h_m3s) });
    if (d.variacao_24h_m3s != null) return t("tend.24h", { r, v: comSinal(d.variacao_24h_m3s) });
    if (d.taxa_m3s_por_hora != null) return t("tend.hora", { r, v: comSinal(d.taxa_m3s_por_hora) });
    return r;
  }

  const atrasoMin = (medicaoIso, agoraMs) => Math.floor((agoraMs - Date.parse(medicaoIso)) / 60000);
  const dadoAtrasado = (min) => min > ATRASO_MAX_MIN;

  function alertaPassarela(v, tendencia) {
    if (v < VAZAO_PASSARELA) return null;
    return t(tendencia === "subindo" ? "alerta.subindo" : "alerta.acima", { lim: num(VAZAO_PASSARELA) });
  }

  // O grafico vai pelo menos ate 12.000, para a linha dos circuitos (11.000) sempre aparecer.
  function eixoMax(valores) {
    const pico = Math.max(...valores, 0);
    return Math.max(12000, Math.ceil((pico * 1.1) / 1000) * 1000);
  }

  // Regua: a agua vai do verde (0) ao barrento (1) entre o minimo cenico e 8.000; a partir dai fica vermelha.
  // Curva cubica: a agua continua verde na maior parte da escala e escurece perto de 8.000.
  const misturaAgua = (v) => Math.min(1, Math.max(0, (v - VAZAO_CENICA) / (VAZAO_PASSARELA - VAZAO_CENICA))) ** 3;
  const aguaCritica = (v) => v >= VAZAO_PASSARELA;
  const reguaMax = (v) => Math.max(18000, Math.ceil((v * 1.1) / 1000) * 1000);
  const MARCAS_REGUA = [
    { id: "pico", v: VAZAO_PICO }, { id: "circuitos", v: VAZAO_CIRCUITOS }, { id: "passarela", v: VAZAO_PASSARELA },
    { id: "garganta", v: VAZAO_GARGANTA }, { id: "media", v: VAZAO_MEDIA }, { id: "cenico", v: VAZAO_CENICA },
  ];
  const marcasRegua = () => MARCAS_REGUA.map((m) => ({ ...m, nome: t("regua." + m.id) }));

  // Linhas tracejadas do grafico: a media e o limite de cada atracao.
  const LINHAS_GRAFICO = [
    { id: "media", v: VAZAO_MEDIA, limite: false },
    { id: "garganta", v: VAZAO_GARGANTA, limite: true, abaixo: true },
    { id: "passarela", v: VAZAO_PASSARELA, limite: true },
    { id: "circuitos", v: VAZAO_CIRCUITOS, limite: true },
  ];
  const linhasGrafico = () => LINHAS_GRAFICO.map((l) => ({ ...l, rotulo: t("graf." + l.id, { v: num(l.v) }) }));

  const PERIODOS = [24, 48, 168, 360, 720];
  const nomePeriodo = (h) => (h === 24 ? t("periodo.dia") : t("periodo.dias", { n: h / 24 }));
  const tituloPeriodo = (h) => (h === 24 ? t("graf.titulo24") : t("graf.tituloDias", { n: h / 24 }));

  const dia = (iso) =>
    new Intl.DateTimeFormat(LOCALE[lang], { timeZone: FUSO, day: "2-digit", month: "2-digit" }).format(new Date(iso));
  const hora = (iso) =>
    new Intl.DateTimeFormat(LOCALE[lang], { timeZone: FUSO, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
  const formatarHora = (iso) => dia(iso) + ", " + hora(iso);

  // Mensagem de Natal: aparece sozinha de 24 a 26 de dezembro, no horario de Foz, todos os anos.
  function ehNatal(ms) {
    const d = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(new Date(ms)).slice(5);
    return d >= "12-24" && d <= "12-26";
  }

  function horaLocal(iso) {
    return Number(new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", hourCycle: "h23" }).format(new Date(iso)));
  }

  function textoAtraso(min) {
    if (min < 60) return t("atraso.min", { n: Math.max(min, 0) });
    if (min < 2880) {
      const h = Math.floor(min / 60);
      return h === 1 ? t("atraso.hora") : t("atraso.horas", { n: h });
    }
    return t("atraso.dias", { n: Math.floor(min / 1440) });
  }

  const qualidade = (q) => t("qual." + (["ok", "suspeita", "ruim", "manual"].includes(q) ? q : "desconhecida"));

  const piscinas = (v) => v / M3_POR_PISCINA;

  const formatarVazao = (v, unidade) =>
    unidade === "ml" ? num(v / 1000, 1) + " " + t("un.ml") : num(v) + " m³/s";

  function ritmo24h(d) {
    if (d.variacao_24h_m3s != null) return d.variacao_24h_m3s;
    if (d.taxa_m3s_por_hora != null) return d.taxa_m3s_por_hora * 24;
    return null;
  }

  // Ritmo das ultimas horas, em m3/s por dia: o mesmo sentido que a frase do topo mostra.
  function ritmoRecente(d) {
    if (d.taxa_m3s_por_hora == null || !["subindo", "descendo", "estavel"].includes(d.tendencia)) return null;
    return d.tendencia === "estavel" ? 0 : d.taxa_m3s_por_hora * 24;
  }
  // Para o aviso de atencao vale o ritmo mais alto: uma cheia que comeca agora ainda nao aparece nas 24 h.
  function ritmoAlerta(d) {
    const r = ritmoRecente(d), dia = ritmo24h(d);
    return r == null ? dia : dia == null ? r : Math.max(r, dia);
  }

  // Depois das 17h o parque ja esta fechando: os conselhos passam a ser para amanha.
  const FIM_VISITA_H = 17;

  // Mensagem pronta para o WhatsApp, no idioma da pagina.
  function textoCompartilhar(d, url) {
    if (!d) return t("compartilhar.sem", { url });
    return t("compartilhar.texto", { manchete: manchete(d.vazao_m3s), v: formatarVazao(d.vazao_m3s, "m3"), url });
  }
  // Texto gravado nos prints do grafico: de onde veio e de quando e a leitura.
  const textoMarca = (d, url) => t("marca.texto", { url, t: formatarHora(d.medicao) });
  // ---------- Painel do dia: clima de Foz e sugestao ----------
  const URL_CLIMA = "https://api.open-meteo.com/v1/forecast?latitude=-25.6953&longitude=-54.4367" +
    "&hourly=temperature_2m,apparent_temperature,precipitation_probability,weather_code,uv_index,cloud_cover,relative_humidity_2m,wind_speed_10m,surface_pressure,cape" +
    "&daily=sunrise,sunset,precipitation_sum&timezone=America%2FSao_Paulo&forecast_days=7";
  const ehRaio = (x) => x.cod >= 95;
  const ehChuvoso = (x) => x.chuva >= 50 || x.cod >= 61;

  // Intensidade da trovoada numa hora. Usa o codigo do tempo (96/99 = com granizo), a energia
  // disponivel para tempestades (CAPE, J/kg) e a chance de chuva.
  const FORCAS_RAIO = ["fraca", "moderada", "forte"];
  function forcaRaio(x) {
    if (x.cod >= 96) return "forte";
    if (x.cape != null && x.cape >= 2500 && x.chuva >= 70) return "forte";
    if (x.chuva < 50 && (x.cape == null || x.cape < 1000)) return "fraca";
    return "moderada";
  }
  // A pior intensidade entre as horas com raios, e se ha previsao de granizo.
  function intensidadeRaios(horas) {
    const comRaio = horas.filter(ehRaio);
    if (!comRaio.length) return null;
    const nivel = comRaio.map(forcaRaio).reduce((a, b) => (FORCAS_RAIO.indexOf(b) > FORCAS_RAIO.indexOf(a) ? b : a));
    return { nivel, granizo: comRaio.some((x) => x.cod >= 96) };
  }
  function textoRaios(prefixo, horas) {
    const j = janela(horas, ehRaio);
    if (!j) return null;
    const f = intensidadeRaios(horas);
    const texto = t(prefixo + f.nivel, { ini: hh(j.ini), fim: hh(j.fim), g: f.granizo ? " " + t("raios.granizo") : "" });
    return { ...f, texto };
  }

  // Primeira e ultima hora (exclusiva) em que a condicao vale, entre as horas dadas.
  function janela(horas, cond) {
    const sim = horas.filter(cond);
    return sim.length ? { ini: sim[0].h, fim: sim[sim.length - 1].h + 1 } : null;
  }

  function resumoClima(om, hoje, horaAtual) {
    const H = om.hourly;
    const todas = H.time
      .map((t, i) => ({
        dia: t.slice(0, 10), h: Number(t.slice(11, 13)),
        temp: H.temperature_2m[i], sens: H.apparent_temperature[i], chuva: H.precipitation_probability[i],
        cod: H.weather_code[i], uv: H.uv_index[i], nuvens: H.cloud_cover[i],
        umidade: H.relative_humidity_2m[i], vento: H.wind_speed_10m[i], pressao: H.surface_pressure[i],
        cape: H.cape ? H.cape[i] : null,
      }))
      .filter((x) => x.dia === hoje);
    const entre = (a, b) => todas.filter((x) => x.h >= a && x.h <= b);
    const iDia = (om.daily.time || []).indexOf(hoje);
    // Arco-iris: estimativa simples para o lado brasileiro, manha de sol no horario do parque.
    const arcoIris = janela(entre(9, 11), (x) => x.chuva < 30 && x.nuvens < 60 && x.cod < 51);
    const atual = todas.reduce((m, x) => (!m || Math.abs(x.h - horaAtual) < Math.abs(m.h - horaAtual) ? x : m), null);
    return {
      todas,
      // Hora a hora das 6h as 18h; a coluna da hora atual fica marcada como "agora".
      horas: [6, 8, 10, 12, 14, 16, 18].map((h) => todas.find((x) => x.h === h)).filter(Boolean)
        .map((x) => ({
          ...x,
          raio: ehRaio(x),
          arco: !!arcoIris && x.h >= arcoIris.ini && x.h < arcoIris.fim,
          agora: horaAtual >= x.h && horaAtual < x.h + 2,
        })),
      raios: janela(entre(6, 21), ehRaio),
      raiosForca: intensidadeRaios(entre(6, 21)),
      chuva: janela(entre(6, 21), (x) => x.chuva >= 60 || x.cod >= 61),
      arcoIris,
      sensMax: Math.max(...entre(9, 17).map((x) => x.sens)),
      tempMax: Math.max(...entre(9, 17).map((x) => x.temp)),
      uvMax: Math.max(...todas.map((x) => x.uv)),
      atual,
      altitude: om.elevation,
      nascer: iDia >= 0 ? om.daily.sunrise[iDia].slice(11, 16) : null,
      por: iDia >= 0 ? om.daily.sunset[iDia].slice(11, 16) : null,
      chuvaDia: iDia >= 0 && om.daily.precipitation_sum ? om.daily.precipitation_sum[iDia] : null,
    };
  }

  const hh = (h) => t("eixo.hora", { h });

  // O que ainda vai acontecer no dia, a partir da hora `desde`.
  function janelasDesde(r, desde) {
    const resto = r.todas.filter((x) => x.h >= Math.max(6, desde) && x.h <= 21);
    return { raios: janela(resto, ehRaio), chuva: janela(resto, (x) => x.chuva >= 60 || x.cod >= 61) };
  }

  // desde: hora atual quando o dia e hoje; o que ja passou nao vira conselho.
  function sugestaoDia(r, vazao, desde = 0) {
    const partes = [];
    const resto = r.todas.filter((x) => x.h >= desde);
    const raios = textoRaios("sug.raios.", resto.filter((x) => x.h >= 6 && x.h <= 21));
    if (raios) partes.push(raios.texto);
    const manha = resto.some((x) => x.h >= 9 && x.h <= 12 && ehChuvoso(x));
    const tarde = resto.some((x) => x.h >= 13 && x.h <= 18 && ehChuvoso(x));
    partes.push(t(manha && tarde ? "sug.chuvaDia" : manha ? "sug.tarde" : tarde ? "sug.cedo" : "sug.firme"));
    if (vazao >= VAZAO_PASSARELA) partes.push(t("sug.vazaoAlta"));
    if (resto.some((x) => x.h >= 9 && x.h <= 17 && x.sens >= 32)) partes.push(t("sug.calor"));
    if (resto.some((x) => x.uv >= 8)) partes.push(t("sug.uv"));
    return partes.join(" ");
  }

  function nivelUV(v) {
    const k = v < 3 ? "baixo" : v < 6 ? "moderado" : v < 8 ? "alto" : v < 11 ? "muitoAlto" : "extremo";
    return t("uv." + k);
  }

  const FASES = ["nova", "crescente", "quartoCrescente", "gibosaCrescente", "cheia", "gibosaMinguante", "quartoMinguante", "minguante"];
  function faseLua(data) {
    const sinodico = 29.530588853;
    const idade = (((data.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 864e5) % sinodico + sinodico) % sinodico;
    return FASES[Math.round((idade / sinodico) * 8) % 8];
  }

  function textoMontante(m) {
    if (!m || m.chuva_24h_mm == null) return t("mont.sem");
    return t(m.chuva_24h_mm >= 20 ? "mont.sobe" : "mont.normal", { v: num(m.chuva_24h_mm, 1) });
  }

  // Previsao em poucas palavras, para a mensagem e o card dos turistas.
  function previsaoCurta(r) {
    const j = r.raios || r.chuva;
    if (!j) return t("prev.seca");
    return t(r.raios ? "prev.raios" : "prev.chuva", { ini: hh(j.ini), fim: hh(j.fim) });
  }

  // Texto que acompanha o card: os dados ja estao na imagem, aqui vai so o convite para o site.
  function mensagemTuristas(d, r, diaTexto, url) {
    return [t("tur.site", { url })];
  }

  // Inscricao nas novidades: a pessoa manda a mensagem pronta para o WhatsApp do Denis.
  const WHATSAPP_DENIS = "5545998411964";
  const linkInscricao = () => "https://wa.me/" + WHATSAPP_DENIS + "?text=" + encodeURIComponent(t("inscr.mensagem"));
  const linkWhatsApp = (texto) => "https://wa.me/?text=" + encodeURIComponent(texto);

  // Leituras das ultimas `horas` horas, contadas a partir da leitura mais recente.
  function recorteSerie(serie, horas) {
    if (!serie.length) return [];
    const fim = Date.parse(serie[serie.length - 1].t);
    return serie.filter((p) => Date.parse(p.t) >= fim - horas * 3600e3);
  }

  function ultimoRelato(id, relatos) {
    return relatos
      .filter((r) => r.local === id)
      .reduce((m, r) => (!m || Date.parse(r.quando) > Date.parse(m.quando) ? r : m), null);
  }

  function estadoPelaVazao(a, v, ritmo) {
    if (v >= a.limite) return { chave: "acima", rotulo: t("estado.acima") };
    if (v >= a.limite * 0.85 || (ritmo > 150 && v >= a.limite * 0.7)) return { chave: "atencao", rotulo: t("estado.atencao") };
    return { chave: "dentro", rotulo: t("estado.dentro") };
  }

  // A pagina calcula pela vazao e nao sabe o que o parque decidiu: "Fechado" so aparece com relato.
  function estadoAtracao(a, v, ritmo, relatos, agoraMs) {
    const ultimo = ultimoRelato(a.id, relatos);
    const base = { relatado: false, ultimo };
    if (ultimo) {
      const horas = (agoraMs - Date.parse(ultimo.quando)) / 36e5;
      if (ultimo.situacao === "fechado" && (ultimo.indefinido || horas < VALIDADE_RELATO_H))
        return { ...base, chave: "fechado", rotulo: t("estado.fechadoRel"), relatado: true };
      if (ultimo.situacao === "restrito" && horas < VALIDADE_RELATO_H)
        return { ...base, chave: "atencao", rotulo: t("estado.restritoRel"), relatado: true };
    }
    if (a.foraDeServico && !(ultimo && ultimo.situacao === "aberto"))
      return { ...base, chave: "fechado", rotulo: t("estado.fora") };
    return { ...base, ...estadoPelaVazao(a, v, ritmo) };
  }

  function tempoAte(horas) {
    return horas < 48 ? t("tempo.h", { n: Math.max(1, Math.round(horas)) }) : t("tempo.dias", { n: num(horas / 24, 1) });
  }

  // recente: ritmo das ultimas horas (ritmoRecente). Sem ele, vale o de 24 h.
  function projecao(a, v, ritmo, recente) {
    const falta = a.limite - v;
    if (recente != null) {
      if (falta > 0 && recente > 0) {
        const horas = (falta / recente) * 24;
        return horas > 24 ? t("proj.subindoLonge") : t("proj.subindo", { t: tempoAte(horas) });
      }
      ritmo = recente;
    }
    if (ritmo == null) return t("proj.semRitmo");
    if (falta <= 0) {
      if (ritmo >= 0) return t("proj.acimaSemQueda");
      return a.reabertura ? t("proj.acimaDescendoReab", { v: num(a.reabertura) }) : t("proj.acimaDescendo");
    }
    if (ritmo > 0) return t("proj.chega", { t: tempoAte((falta / ritmo) * 24) });
    return t("proj.estavel");
  }

  // ---------- Planejador de visita ----------
  // Junta rio, previsao e atracoes numa recomendacao por lado do parque, sempre dizendo de onde vem cada motivo.
  // Fontes: "ana" (medicao), "previsao" (Open-Meteo), "estimativa" (calculo pela vazao), "parque" (informacao
  // registrada manualmente) e "relato" (ocorrencia enviada por guias).
  const NIVEIS = ["boa", "atencao", "consulte"];
  const HORIZONTE_RIO_DIAS = 2;
  const SITES_OFICIAIS = {
    BR: { nome: "cataratasdoiguacu.com.br", url: "https://cataratasdoiguacu.com.br/" },
    AR: { nome: "iguazuargentina.com", url: "https://iguazuargentina.com/" },
  };
  const pior = (a, b) => (NIVEIS.indexOf(a) >= NIVEIS.indexOf(b) ? a : b);
  const diasEntre = (de, ate) => Math.round((Date.parse(ate + "T12:00:00Z") - Date.parse(de + "T12:00:00Z")) / 864e5);

  // Dias que o planejador oferece: de hoje ate o fim da previsao.
  // Com a hora atual, "hoje" sai da lista quando o parque ja esta fechando.
  function datasPlanejador(om, hoje, horaAtual = 0) {
    const datas = ((om && om.daily && om.daily.time) || []).filter((d) => d >= hoje);
    return horaAtual >= FIM_VISITA_H && datas[0] === hoje && datas.length > 1 ? datas.slice(1) : datas;
  }

  // Dia com a menor chance de chuva; no empate, sem raios. Nada a destacar quando sao todos iguais.
  function diaMenosChuva(dias) {
    if (dias.length < 2 || dias.every((d) => d.chuva === dias[0].chuva)) return -1;
    let m = 0;
    dias.forEach((d, i) => {
      if (d.chuva < dias[m].chuva || (d.chuva === dias[m].chuva && dias[m].raio && !d.raio)) m = i;
    });
    return m;
  }

  function climaDoDia(r, desde = 0) {
    if (!r || !r.todas.length) return [{ nivel: "boa", fonte: "previsao", texto: t("plan.climaSem") }];
    const motivos = [];
    const naVisita = r.todas.filter((x) => x.h >= Math.max(8, desde) && x.h <= 17);
    if (!naVisita.length) return motivos;
    const raios = textoRaios("plan.raios.", naVisita);
    // Trovoada fraca e isolada pede atencao; moderada ou forte, consultar o parque antes de sair.
    if (raios) motivos.push({ nivel: raios.nivel === "fraca" ? "atencao" : "consulte", fonte: "previsao", texto: raios.texto });
    const manha = naVisita.some((x) => x.h <= 12 && ehChuvoso(x));
    const tarde = naVisita.some((x) => x.h >= 13 && ehChuvoso(x));
    if ((manha && tarde) || (r.chuvaDia != null && r.chuvaDia >= 20))
      motivos.push({ nivel: "atencao", fonte: "previsao", texto: t("plan.chuvaForte") });
    else if (manha || tarde) motivos.push({ nivel: "boa", fonte: "previsao", texto: t(manha ? "plan.chuvaManha" : "plan.chuvaTarde") });
    else if (!raios) motivos.push({ nivel: "boa", fonte: "previsao", texto: t("plan.firme") });
    if (r.sensMax >= 32) motivos.push({ nivel: "boa", fonte: "previsao", texto: t("plan.calor", { v: Math.round(r.sensMax) + " °C" }) });
    return motivos;
  }

  // Indice UV e umidade no horario da visita (9h as 17h).
  function metricasVisita(r) {
    const visita = r ? r.todas.filter((x) => x.h >= 9 && x.h <= 17) : [];
    if (!visita.length) return null;
    const uvMax = Math.max(...visita.map((x) => x.uv));
    const umid = visita.map((x) => x.umidade).filter((x) => x != null);
    return {
      uvMax,
      uvNivel: nivelUV(uvMax),
      umidMin: umid.length ? Math.round(Math.min(...umid)) : null,
      umidMax: umid.length ? Math.round(Math.max(...umid)) : null,
    };
  }

  // Melhor horario do dia, pela previsao.
  function dicaHorario(r, desde = 0) {
    if (!r || !r.todas.length) return null;
    if (r.arcoIris && r.arcoIris.fim > desde) return t("plan.dicaArco", { ini: hh(r.arcoIris.ini), fim: hh(r.arcoIris.fim) });
    const resto = janelasDesde(r, desde);
    const j = resto.raios || resto.chuva;
    if (j && j.ini >= 12 && j.ini > desde + 1) return t("plan.dicaCedo", { h: hh(j.ini) });
    if (j && j.fim <= 13) return t("plan.dicaTarde", { h: hh(j.fim) });
    return null;
  }

  function atracoesDoLado(lado, v, ritmo, relatos, agoraMs, fonteRio) {
    const lista = ATRACOES.filter((a) => a.lado === lado);
    const motivos = [];
    let fora = 0;
    const ok = [];
    lista.forEach((a) => {
      const e = estadoAtracao(a, v, ritmo, relatos, agoraMs);
      const nome = t("atr." + a.id + ".nome");
      if (e.chave === "fechado") {
        fora++;
        motivos.push({ nivel: "atencao", fonte: e.relatado ? "relato" : "parque", texto: t("plan.atrFechada", { nome }) });
      } else if (e.chave === "acima") {
        fora++;
        motivos.push({ nivel: "atencao", fonte: fonteRio, texto: t("plan.atrAcima", { nome, lim: num(a.limite) }) });
      } else if (e.chave === "atencao") {
        motivos.push({ nivel: "atencao", fonte: e.relatado ? "relato" : fonteRio, texto: t("plan.atrPerto", { nome, lim: num(a.limite) }) });
      } else ok.push(nome);
    });
    if (ok.length) motivos.push({ nivel: "boa", fonte: fonteRio, texto: t("plan.atrOk", { nomes: ok.join(", ") }) });
    // Tudo fechado ou acima do limite neste lado: vale confirmar antes de sair.
    if (lista.length && fora === lista.length) motivos.unshift({ nivel: "consulte", fonte: fonteRio, texto: t("plan.ladoTodo") });
    return motivos;
  }

  // Resumo para o topo das paginas: cada lado do parque e o estado das suas passarelas, juntando as iguais.
  // Leitura atrasada nao vira situacao.
  function situacaoLados(d, relatos, agoraMs) {
    if (!d || dadoAtrasado(atrasoMin(d.medicao, agoraMs))) return [];
    return ["BR", "AR"].map((lado) => {
      const grupos = [];
      ATRACOES.filter((a) => a.lado === lado).forEach((a) => {
        const e = estadoAtracao(a, d.vazao_m3s, ritmoAlerta(d), relatos, agoraMs);
        const g = grupos.find((x) => x.rotulo === e.rotulo);
        if (g) g.nomes.push(nomeAtracao(a).nome);
        else grupos.push({ chave: e.chave, rotulo: e.rotulo, nomes: [nomeAtracao(a).nome] });
      });
      return { lado, titulo: t("plan.lado" + lado), grupos };
    });
  }

  // d: vazao.json; om: resposta do Open-Meteo; data e hoje: "AAAA-MM-DD"; horaAtual: hora local de agora.
  function planejarVisita(d, om, data, hoje, horaAtual, agoraMs, relatos) {
    const n = diasEntre(hoje, data);
    const ritmo = ritmo24h(d);
    const recente = ritmoRecente(d);
    // Horas subindo e 24 h caindo (ou o contrario): projetar qualquer um dos dois enganaria.
    const virou = recente != null && ritmo != null && recente * ritmo < 0;
    const atrasado = dadoAtrasado(atrasoMin(d.medicao, agoraMs));
    const confianca = n === 0 ? "medida" : n <= HORIZONTE_RIO_DIAS ? "tendencia" : "incerta";
    const vEst = n === 0 ? d.vazao_m3s : Math.max(0, Math.round(d.vazao_m3s + (virou ? 0 : ritmo || 0) * Math.min(n, HORIZONTE_RIO_DIAS)));
    // A situacao das atracoes e sempre calculada pela vazao, nunca informada pelo parque.
    const fonteRio = "estimativa";

    const rio = [];
    if (atrasado) rio.push({ nivel: "consulte", fonte: "ana", texto: t("plan.atrasado") });
    if (n === 0) rio.push({ nivel: "boa", fonte: "ana", texto: t("plan.rioAgora", { v: num(d.vazao_m3s), tend: fraseTendencia(d) }) });
    else if (confianca === "tendencia") rio.push({ nivel: "boa", fonte: "estimativa", texto: t(virou ? "plan.rioVirou" : "plan.rioTend", { v: num(vEst) }) });
    else rio.push({ nivel: "boa", fonte: "estimativa", texto: t("plan.rioIncerto", { v: num(d.vazao_m3s) }) });
    const chuvaAcima = d.montante && d.montante.chuva_24h_mm;
    if (n >= 1 && chuvaAcima != null && chuvaAcima >= 20)
      rio.push({ nivel: "atencao", fonte: "estimativa", texto: t("plan.montante", { v: num(chuvaAcima, 1) }) });

    const temClima = om && om.hourly && (om.daily.time || []).includes(data);
    const r = temClima ? resumoClima(om, data, n === 0 ? horaAtual : -99) : null;
    const desde = n === 0 ? horaAtual : 0;
    const clima = climaDoDia(r, desde);
    // Relatos valem por poucas horas: so entram no plano de hoje.
    const relatosDia = n === 0 ? relatos || [] : [];

    const lados = {};
    ["BR", "AR"].forEach((lado) => {
      const motivos = atracoesDoLado(lado, vEst, ritmoAlerta(d), relatosDia, agoraMs, fonteRio);
      const nivel = [...rio, ...clima, ...motivos].reduce((m, x) => pior(m, x.nivel), "boa");
      lados[lado] = { nivel, rotulo: t("plan.nivel." + nivel), motivos, site: SITES_OFICIAIS[lado] };
    });
    return { data, n, confianca, vEst, rio, clima, dica: dicaHorario(r, desde), metricas: metricasVisita(r), lados };
  }

  function lerCSV(texto) {
    const linhas = [];
    let linha = [], campo = "", aspas = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (aspas) {
        if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
        else if (c === '"') aspas = false;
        else campo += c;
      } else if (c === '"') aspas = true;
      else if (c === ",") { linha.push(campo); campo = ""; }
      else if (c === "\n") { linha.push(campo); linhas.push(linha); linha = []; campo = ""; }
      else if (c !== "\r") campo += c;
    }
    if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
    return linhas;
  }

  function dataBR(s) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec((s || "").trim());
    if (!m) return null;
    return m[3] + "-" + m[2] + "-" + m[1] + "T" + m[4].padStart(2, "0") + ":" + m[5] + ":" + (m[6] || "00") + "-03:00";
  }

  function vazaoDoRelato(s) {
    const txt = (s || "").trim().replace(/\./g, "").replace(",", ".");
    if (!txt) return null;
    const n = Number(txt);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }

  // Colunas da aba Publico: carimbo, local, situacao, motivo, quando, vazao, quem relatou, sem previsao, observacao.
  function lerRelatos(csv) {
    return lerCSV(csv)
      .slice(1)
      .map((c) => {
        const situacao = SITUACOES[(c[2] || "").trim()];
        const quando = dataBR(c[4]);
        if (!situacao || !quando) return null;
        const nome = (c[1] || "").trim();
        const achado = LOCAIS.find((l) => l.nome === nome);
        return {
          local: achado ? achado.id : "outro",
          lado: achado ? achado.lado : /argentina/i.test(nome) ? "AR" : "BR",
          nome: nome || "Local não informado",
          situacao,
          motivo: (c[3] || "").trim(),
          quando,
          vazao: vazaoDoRelato(c[5]),
          fonte: (c[6] || "").trim(),
          indefinido: situacao === "fechado" && (c[7] || "").trim().toLowerCase() === "sim",
          obs: (c[8] || "").trim(),
        };
      })
      .filter(Boolean)
      .sort((a, b) => Date.parse(b.quando) - Date.parse(a.quando));
  }

  return {
    VAZAO_MEDIA, VAZAO_PASSARELA, ATRACOES, REFERENCIAS, LOCAIS, IDIOMAS,
    t, definirIdioma, idioma, detectarIdioma, nomeAtracao, nomeReferencia, rotuloSituacao,
    num, comSinal, nivel, manchete, fraseTendencia, atrasoMin, dadoAtrasado, alertaPassarela, eixoMax,
    dia, hora, formatarHora, horaLocal, textoAtraso, qualidade, piscinas, formatarVazao, ritmo24h, recorteSerie,
    estadoAtracao, projecao, lerCSV, lerRelatos, textoCompartilhar, linkWhatsApp, textoMarca, linkInscricao,
    ritmoRecente, ritmoAlerta, situacaoLados, janelasDesde, diaMenosChuva, FIM_VISITA_H,
    URL_CLIMA, resumoClima, sugestaoDia, nivelUV, faseLua, textoMontante, previsaoCurta, mensagemTuristas,
    ehNatal, misturaAgua, aguaCritica, reguaMax, marcasRegua, linhasGrafico, PERIODOS, nomePeriodo, tituloPeriodo,
    planejarVisita, datasPlanejador, SITES_OFICIAIS,
  };
});
