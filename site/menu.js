// Acende no menu a parte da pagina que esta na tela.
(function () {
  const menu = document.querySelector(".menu");
  const aberta = menu && menu.querySelector("[aria-current]");
  if (!aberta || !window.IntersectionObserver) return;
  const partes = new Map();
  menu.querySelectorAll("a").forEach((a) => {
    const alvo = a.hash && a.pathname === location.pathname && document.getElementById(a.hash.slice(1));
    if (alvo) partes.set(alvo, a);
  });
  const naTela = new Set();
  // So conta o que cruza o meio da tela.
  const olho = new IntersectionObserver((lista) => {
    lista.forEach((e) => (e.isIntersecting ? naTela.add(e.target) : naTela.delete(e.target)));
    const item = partes.get([...naTela][0]) || aberta;
    menu.querySelectorAll("[aria-current]").forEach((a) => a.removeAttribute("aria-current"));
    item.setAttribute("aria-current", item === aberta ? "page" : "location");
  }, { rootMargin: "-45% 0px -50% 0px" });
  partes.forEach((a, alvo) => olho.observe(alvo));
})();
