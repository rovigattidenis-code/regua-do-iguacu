// Pagina inicial e privacidade. As regras da vazao vem de regua/painel.js, para as paginas nunca divergirem.
(function () {
  const P = window.Painel;
  const T = window.TextosSite;
  const DADOS = "https://rovigattidenis-code.github.io/regua-do-iguacu/vazao.json";
  const HTML_LANG = { pt: "pt-BR", en: "en", es: "es", fr: "fr", de: "de", it: "it", ja: "ja", ru: "ru", ko: "ko", zh: "zh-CN" };
  const $ = (id) => document.getElementById(id);
  const s = (k) => T[P.idioma()][k] || T.pt[k];
  let dados = null;
  let falhou = false;
  let simulada = null;
  let clima = null;
  let falhouClima = false;

  const guardado = () => { try { return localStorage.getItem("regua.idioma"); } catch (e) { return null; } };
  const guardar = (l) => { try { localStorage.setItem("regua.idioma", l); } catch (e) {} };

  function el(tag, classe, texto) {
    const n = document.createElement(tag);
    if (classe) n.className = classe;
    if (texto != null) n.textContent = texto;
    return n;
  }

  // A escala da regua e fixa durante a simulacao; so uma cheia real maior que 18.000 a estica.
  const escala = () => P.reguaMax(dados ? dados.vazao_m3s : 0);
  const SINAL = { dentro: "●", atencao: "▲", acima: "■", fechado: "■" };
  const DIREITA = ["pico", "circuitos", "garganta"]; // Argentina a direita, Brasil a esquerda.

  function desenharRio() {
    const max = escala();
    const lamina = $("lamina");
    lamina.textContent = "";
    for (let k = 0; k <= max; k += 1000) {
      const i = el("i", k % 5000 ? "" : "cinco");
      i.style.setProperty("--p", k / max);
      lamina.append(i);
      if (k && k % 5000 === 0) {
        const n = el("b", null, k / 1000);
        n.style.setProperty("--p", k / max);
        lamina.append(n);
      }
    }
    const placas = $("placas");
    placas.textContent = "";
    for (const { id, v, nome } of P.marcasRegua().filter((m) => m.id !== "cenico")) {
      const limite = id !== "pico" && id !== "media";
      const r = el("div", "placa" + (limite ? " limite" : "") + (DIREITA.includes(id) ? " direita" : ""));
      r.dataset.v = v;
      r.style.setProperty("--p", v / max);
      r.append(nome, el("b", null, P.num(v)));
      placas.append(r);
    }
    if (dados) {
      const min = P.atrasoMin(dados.medicao, Date.now());
      $("manchete").textContent = P.manchete(dados.vazao_m3s);
      $("medida").textContent = P.dadoAtrasado(min)
        ? P.t("atrasado", { t: P.formatarHora(dados.medicao) })
        : P.t("medida", { v: P.formatarVazao(dados.vazao_m3s, "m3"), hora: P.hora(dados.medicao), dia: P.dia(dados.medicao), atraso: P.textoAtraso(min) });
    } else {
      $("manchete").textContent = s(falhou ? "erro" : "carregando");
      $("medida").textContent = falhou ? s("erro.d") : "";
    }
    // "Posso ir?": o estado de cada lado logo na primeira tela.
    const lados = $("agora-lados");
    lados.textContent = "";
    P.situacaoLados(dados, [], Date.now()).forEach((l) => {
      const li = el("li");
      li.append(el("b", null, l.titulo));
      l.grupos.forEach((g) => li.append(el("span", g.chave, SINAL[g.chave] + " " + (l.grupos.length > 1 ? g.nomes.join(", ") + ": " : "") + g.rotulo)));
      lados.append(li);
    });
    desenharNivel();
  }

  // Agua, boia, placas e a fala do tucano: muda a cada movimento da simulacao.
  function desenharNivel() {
    const boia = $("boia");
    boia.hidden = $("fala").hidden = !dados;
    if (!dados) return;
    const v = simulada == null ? dados.vazao_m3s : simulada;
    const max = escala();
    const agua = $("agua");
    $("cena").classList.toggle("simulando", simulada != null);
    $("cena").classList.toggle("critica", P.aguaCritica(v));
    agua.style.setProperty("--p", v / max);
    agua.style.setProperty("--cor", P.aguaCritica(v)
      ? "#b3261e"
      : "color-mix(in srgb, #3f6b35, #8b4a26 " + Math.round(P.misturaAgua(v) * 100) + "%)");
    boia.style.setProperty("--p", v / max);
    boia.innerHTML = '<svg width="10" height="20" viewBox="0 0 10 20" aria-hidden="true"><path d="M5 1l4 6H1zM5 19l4-6H1z" fill="currentColor"/></svg>';
    boia.append(P.num(v));
    boia.setAttribute("aria-label", s("sim.aria"));
    boia.setAttribute("aria-valuemin", MINIMO);
    boia.setAttribute("aria-valuemax", max);
    boia.setAttribute("aria-valuenow", Math.round(v));
    boia.setAttribute("aria-valuetext", P.formatarVazao(v, "m3"));
    document.querySelectorAll("#placas .limite").forEach((p) => p.classList.toggle("coberta", v >= Number(p.dataset.v)));
    const acima = P.ATRACOES.filter((a) => v >= a.limite && !a.foraDeServico).map((a) => P.nomeAtracao(a).nome);
    $("fala-texto").textContent = simulada == null ? s("sim.dica")
      : s(acima.length ? "sim.acima" : "sim.ok").replace("{v}", P.formatarVazao(v, "m3")).replace("{n}", acima.join(", "));
    $("voltar").hidden = simulada == null;
  }

  const MINIMO = 350;
  function simular(v) {
    simulada = Math.min(escala(), Math.max(MINIMO, Math.round(v / 50) * 50));
    desenharNivel();
  }

  function ligarSimulacao() {
    const boia = $("boia");
    const naAltura = (y) => {
      const r = $("cena").getBoundingClientRect();
      const alt = Number(getComputedStyle($("cena")).getPropertyValue("--alt")) / 100;
      return ((r.bottom - y) / (r.height * alt)) * escala();
    };
    let folga = null;
    boia.addEventListener("pointerdown", (e) => {
      const r = boia.getBoundingClientRect();
      folga = e.clientY - (r.top + r.height / 2);
      boia.setPointerCapture(e.pointerId);
    });
    boia.addEventListener("pointermove", (e) => { if (folga != null) simular(naAltura(e.clientY - folga)); });
    ["pointerup", "pointercancel"].forEach((n) => boia.addEventListener(n, () => { folga = null; }));
    boia.addEventListener("keydown", (e) => {
      const passo = { ArrowUp: 250, ArrowRight: 250, ArrowDown: -250, ArrowLeft: -250, PageUp: 1000, PageDown: -1000 }[e.key];
      if (e.key === "Escape") { simulada = null; desenharNivel(); return; }
      if (!passo && e.key !== "Home" && e.key !== "End") return;
      e.preventDefault();
      simular(e.key === "Home" ? MINIMO : e.key === "End" ? escala() : (simulada == null ? dados.vazao_m3s : simulada) + passo);
    });
    $("lamina").addEventListener("click", (e) => { if (dados) simular(naAltura(e.clientY)); });
    $("voltar").addEventListener("click", () => { simulada = null; desenharNivel(); boia.focus({ preventScroll: true }); });
  }

  // Vazao dos ultimos 7 dias: uma area so, com a media tracejada e a leitura sob o dedo ou o mouse.
  function desenharSemana() {
    const cx = $("grafico");
    cx.textContent = "";
    $("f-agora").textContent = dados ? P.formatarVazao(dados.vazao_m3s, "m3") : "–";
    $("f-tend").textContent = dados ? P.fraseTendencia(dados) : "–";
    $("f-cima").textContent = dados ? P.textoMontante(dados.montante) : "–";
    const serie = dados ? P.recorteSerie(dados.serie || [], 168) : [];
    if (serie.length < 2) { cx.textContent = dados ? P.t("graf.poucos") : s(falhou ? "erro" : "carregando"); return; }
    const t0 = Date.parse(serie[0].t);
    const t1 = Date.parse(serie[serie.length - 1].t);
    const vs = serie.map((p) => p.v);
    const topo = Math.max(...vs, P.VAZAO_MEDIA) * 1.12;
    const x = (t) => ((Date.parse(t) - t0) / (t1 - t0)) * 100;
    const y = (v) => 100 - (v / topo) * 100;
    const linha = serie.map((p, i) => (i ? "L" : "M") + x(p.t).toFixed(2) + " " + y(p.v).toFixed(2)).join("");
    const m = y(P.VAZAO_MEDIA);
    cx.innerHTML = '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="area" d="' + linha +
      'L100 100L0 100Z"/><path class="linha" d="' + linha + '"/><path class="media" d="M0 ' + m + 'H100"/></svg>';
    cx.setAttribute("aria-label", s("graf.aria").replace("{min}", P.num(Math.min(...vs))).replace("{max}", P.num(Math.max(...vs))));
    const altura = () => cx.clientHeight - 28;
    const media = el("span", "rotulo", P.t("graf.media", { v: P.num(P.VAZAO_MEDIA) }));
    media.style.cssText = "left:0;top:" + ((m / 100) * altura() + 4) + "px";
    cx.append(media);
    // Um rotulo por dia, ao meio-dia; os das pontas somem se nao couberem.
    serie.filter((p) => P.horaLocal(p.t) === 12).forEach((p) => {
      if (x(p.t) < 5 || x(p.t) > 95) return;
      const d = el("span", "dia-g", P.dia(p.t));
      d.style.left = x(p.t) + "%";
      cx.append(d);
    });
    const cursor = el("div", "cursor");
    const leitura = el("span", "leitura");
    cursor.hidden = leitura.hidden = true;
    cx.append(cursor, leitura);
    cx.onpointermove = cx.onpointerdown = (e) => {
      const r = cx.getBoundingClientRect();
      const alvo = t0 + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (t1 - t0);
      const p = serie.reduce((a, b) => (Math.abs(Date.parse(b.t) - alvo) < Math.abs(Date.parse(a.t) - alvo) ? b : a));
      cursor.hidden = leitura.hidden = false;
      cursor.style.left = x(p.t) + "%";
      leitura.textContent = P.formatarVazao(p.v, "m3") + ", " + P.formatarHora(p.t);
      leitura.style.left = Math.max(0, Math.min(r.width - leitura.offsetWidth, (x(p.t) / 100) * r.width - leitura.offsetWidth / 2)) + "px";
    };
    cx.onpointerleave = () => { cursor.hidden = leitura.hidden = true; };
  }

  function desenharAtracoes() {
    ["BR", "AR"].forEach((lado) => {
      const ul = $("lado-" + lado);
      ul.textContent = "";
      P.ATRACOES.filter((a) => a.lado === lado).forEach((a) => {
        const nomes = P.nomeAtracao(a);
        const li = el("li");
        const topo = el("div", "passa");
        topo.append(el("b", null, nomes.nome));
        li.append(topo);
        if (dados) {
          const v = dados.vazao_m3s;
          // Leitura velha nao vira situacao: melhor dizer que esta atrasada.
          if (!P.dadoAtrasado(P.atrasoMin(dados.medicao, Date.now())) || a.foraDeServico) {
            const e = P.estadoAtracao(a, v, P.ritmoAlerta(dados), [], Date.now());
            topo.append(el("span", "situacao " + e.chave, SINAL[e.chave] + " " + e.rotulo));
          }
          if (a.foraDeServico) { li.append(el("p", "miudo", nomes.fora)); ul.append(li); return; }
          const med = el("div", "medidor");
          med.setAttribute("role", "img");
          med.setAttribute("aria-label", P.t("atr.medidor", { p: Math.round((v / a.limite) * 100) }));
          const i = el("i");
          i.style.width = Math.min(100, (v / a.limite) * 100) + "%";
          med.append(i);
          li.append(med);
        }
        li.append(el("p", "miudo", nomes.fora || P.t("atr.limite", { v: P.formatarVazao(a.limite, "m3") })));
        ul.append(li);
      });
    });
  }

  const NUVEM = '<path d="M7 15h10a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 7 7.5 3.75 3.75 0 0 0 7 15z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>';
  const ICONES = {
    raio: NUVEM + '<path d="M12 16l-2 4h3l-2 3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    chuva: NUVEM + '<path d="M9 18l-1 3m4-3l-1 3m4-3l-1 3" stroke="#378add" stroke-width="1.7" stroke-linecap="round"/>',
    nuvem: NUVEM,
    sol: '<circle cx="12" cy="12" r="4.2" fill="none" stroke="#e0a100" stroke-width="1.8"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M5.3 18.7l1.5-1.5M17.2 6.8l1.5-1.5" stroke="#e0a100" stroke-width="1.8" stroke-linecap="round"/>',
  };

  function desenharDias() {
    const ul = $("dias");
    ul.textContent = "";
    $("dias-aviso").textContent = clima ? "" : s(falhouClima ? "prev.erro" : "prev.carregando");
    if (!clima) return;
    const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const amanha = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() + 864e5));
    const dias = [];
    P.datasPlanejador(clima, hoje, P.horaLocal(new Date().toISOString())).forEach((data) => {
      const visita = P.resumoClima(clima, data, -99).todas.filter((h) => h.h >= 8 && h.h <= 17);
      if (!visita.length) return;
      const chuva = Math.max(...visita.map((h) => h.chuva));
      const nuvens = visita.reduce((a, h) => a + h.nuvens, 0) / visita.length;
      const icone = visita.some((h) => h.cod >= 95) ? "raio" : chuva >= 50 ? "chuva" : nuvens >= 60 ? "nuvem" : "sol";
      const nome = data === hoje || data === amanha ? P.t(data === hoje ? "plan.hoje" : "plan.amanha")
        : new Intl.DateTimeFormat(HTML_LANG[P.idioma()], { weekday: "short", day: "numeric", timeZone: "UTC" }).format(new Date(data + "T12:00:00Z"));
      const li = el("li");
      const ic = el("span");
      ic.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONES[icone] + "</svg>";
      const temps = visita.map((h) => h.temp);
      const temp = el("span", "temp", Math.round(Math.max(...temps)) + "° ");
      temp.append(el("small", null, Math.round(Math.min(...temps)) + "°"));
      li.append(el("span", "dia-n", nome), ic, temp, el("span", "chove", s("prev.chuva").replace("{n}", chuva)));
      ul.append(li);
      dias.push({ li, chuva, raio: icone === "raio" });
    });
    const melhor = dias[P.diaMenosChuva(dias)];
    if (melhor) {
      melhor.li.className = "melhor";
      melhor.li.append(el("span", "selo", s("prev.melhor")));
    }
  }

  function desenharPerguntas() {
    const cx = $("faq");
    const abertas = [...cx.children].map((d) => d.open);
    cx.textContent = "";
    s("faq").forEach(([q, r], i) => {
      const d = el("details");
      d.open = !!abertas[i];
      d.append(el("summary", null, q), el("p", null, r));
      cx.append(d);
    });
  }

  function desenharInicio() {
    if (!$("rio")) return;
    desenharRio();
    desenharSemana();
    desenharAtracoes();
  }

  function desenharPolitica() {
    const raiz = $("politica");
    if (!raiz) return;
    raiz.textContent = "";
    for (const [tag, conteudo] of s("politica")) {
      if (tag === "ul") {
        const ul = el("ul");
        conteudo.forEach((i) => ul.append(el("li", null, i)));
        raiz.append(ul);
      } else if (tag === "resumo") raiz.append(el("p", "resumo", conteudo));
      else raiz.append(el(tag, null, conteudo));
    }
    const p = el("p");
    const a = el("a", null, "WhatsApp +55 45 99841-1964");
    a.href = "https://wa.me/5545998411964";
    a.target = "_blank";
    a.rel = "noopener";
    p.append(a);
    raiz.append(p);
  }

  function aplicar() {
    document.documentElement.lang = HTML_LANG[P.idioma()];
    document.title = s($("politica") ? "titulo.priv" : "titulo");
    document.querySelectorAll("[data-s]").forEach((n) => { n.textContent = s(n.dataset.s); });
    document.querySelectorAll("[data-p]").forEach((n) => { n.textContent = P.t(n.dataset.p, { e: "65992502" }); });
    document.querySelectorAll("[data-s-alt]").forEach((n) => { n.alt = P.t(n.dataset.sAlt); });
    document.querySelectorAll("[data-s-foto]").forEach((n) => { n.alt = s(n.dataset.sFoto); });
    document.querySelectorAll("[data-p-aria]").forEach((n) => n.setAttribute("aria-label", P.t(n.dataset.pAria)));
    $("idioma").setAttribute("aria-label", P.t("idioma.aria"));
    $("idioma").value = P.idioma();
    if ($("whats")) $("whats").href = "https://wa.me/5545998411964?text=" + encodeURIComponent(s("pro.msg"));
    if ($("rio")) {
      $("novidades").href = "https://wa.me/5545998411964?text=" + encodeURIComponent(P.t("inscr.mensagem"));
      desenharPerguntas();
      desenharDias();
    }
    desenharInicio();
    desenharPolitica();
  }

  async function carregar() {
    try {
      const r = await fetch(DADOS + "?t=" + Date.now(), { cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      dados = await r.json();
      falhou = false;
    } catch (e) {
      falhou = true;
    }
    desenharInicio();
  }

  async function carregarClima() {
    try {
      const r = await fetch(P.URL_CLIMA, { cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      clima = await r.json();
      falhouClima = false;
    } catch (e) {
      falhouClima = true;
    }
    desenharDias();
  }

  $("idioma").addEventListener("change", (e) => {
    guardar(e.target.value);
    P.definirIdioma(e.target.value);
    aplicar();
  });
  P.definirIdioma(guardado() || P.detectarIdioma(navigator.languages || [navigator.language]));
  aplicar();
  if ($("rio")) {
    ligarSimulacao();
    carregar();
    carregarClima();
    setInterval(carregar, 10 * 60 * 1000);
    setInterval(carregarClima, 60 * 60 * 1000);
  }
})();
