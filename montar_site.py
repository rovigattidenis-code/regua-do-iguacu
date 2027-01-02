"""Monta a versao da HostGator em site-pronto e em reguadoiguacu-hostgator.zip.

  python montar_site.py

A Regua continua tendo uma fonte so: os arquivos desta pasta. A vazao passa a ser lida do GitHub, onde o robo publica.
"""
import re, shutil, zipfile
from pathlib import Path

AQUI = Path(__file__).resolve().parent
SITE, SAIDA = AQUI / "site", AQUI / "site-pronto"
ANTIGO = "rovigattidenis-code.github.io/regua-do-iguacu"
REGUA = """painel.js idiomas.js config.js qrcode.svg sw.js manifest.webmanifest icone.svg icone-32.png icone-180.png icone-192.png
icone-512.png tucano.svg tucano-natal.svg quati-natal.svg og-cataratas.jpg og.png foto-denis.jpg cadastur.jpg cadastur-mini.jpg""".split()


def trocar(texto, de, para, vezes=1):
    assert texto.count(de) == vezes, f"esperava {vezes}x: {de}"
    return texto.replace(de, para)


def menu(raiz, aqui, atracoes, previsao):
    """O mesmo menu nas tres paginas; aqui diz qual item esta aberto."""
    t = (SITE / "menu.html").read_text(encoding="utf-8").strip()
    for chave, valor in (("{{RAIZ}}./", raiz or "./"), ("{{RAIZ}}", raiz), ("{{ATRACOES}}", atracoes), ("{{PREVISAO}}", previsao),
                         ("{{A_INICIO}}", ' aria-current="page"' if aqui == "inicio" else ""),
                         ("{{A_REGUA}}", ' aria-current="page"' if aqui == "regua" else " data-chama")):
        t = t.replace(chave, valor)
    return t


def main():
    original = (AQUI / "index.html").read_text(encoding="utf-8")
    idiomas = re.search(r'<nav class="idiomas".*?</nav>', original, re.S).group(0)
    cabeca = original[original.index("<!-- Contagem anonima"):original.index("<style>")].strip()

    shutil.rmtree(SAIDA, ignore_errors=True)
    (SAIDA / "regua").mkdir(parents=True)
    (SAIDA / "privacidade").mkdir()

    for n in REGUA:
        shutil.copy2(AQUI / n, SAIDA / "regua" / n)
    pagina = re.sub(r"<script>\n  // O endereco antigo.*?</script>\n", "", original, flags=re.S)  # so serve ao GitHub
    assert ANTIGO.split("/")[0] not in pagina
    pagina = trocar(pagina, 'fetch("vazao.json?t="', f'fetch("https://{ANTIGO}/vazao.json?t="')
    pagina = trocar(pagina, '<p data-i18n="privacidade"></p>',
                    '<p><span data-i18n="privacidade"></span> <a href="../privacidade/" data-i18n="link.privacidade">Privacidade</a></p>\n'
                    '    <p><a href="../">reguadoiguacu.com.br</a></p>')
    # O menu so existe no dominio: no GitHub Pages nao ha pagina inicial.
    barra = ('<header class="barra-site"><div>\n  <a class="marca" href="../"><img src="icone.svg" alt="" width="36" height="36">Régua do Iguaçu</a>\n'
             + menu("../", "regua", "#atracoes", "#planejador").replace("data-p-aria=", "data-i18n-aria=").replace("data-p=", "data-i18n=") + "\n</div></header>\n")
    pagina = trocar(pagina, "<body>\n<main>", "<body>\n" + barra + "<main>")
    pagina = trocar(pagina, "</body>", '<script src="../menu.js"></script>\n</body>')
    pagina = trocar(pagina, "</style>\n</head>", '</style>\n<link rel="stylesheet" href="../menu.css">\n</head>')
    # Escopo do site inteiro: no aplicativo instalado, o menu nao abre a barra do navegador.
    manifesto = SAIDA / "regua" / "manifest.webmanifest"
    manifesto.write_text(trocar(manifesto.read_text(encoding="utf-8"), '"scope": "./"', '"scope": "/"'), encoding="utf-8", newline="\n")
    (SAIDA / "regua" / "index.html").write_text(pagina, encoding="utf-8", newline="\n")

    # O link de privacidade so existe na versao com dominio, por isso o texto entra aqui.
    textos = SAIDA / "regua" / "idiomas.js"
    t = textos.read_text(encoding="utf-8")
    nomes = iter(["Privacidade", "Privacy", "Privacidad", "Confidentialité", "Datenschutz", "Privacy",
                  "プライバシー", "Конфиденциальность", "개인정보 보호", "隐私"])
    t, n = re.subn(r'^(\s*)"privacidade": ', lambda m: f'{m[1]}"link.privacidade": "{next(nomes)}",{m[0]}', t, flags=re.M)
    assert n == 10, n
    textos.write_text(t, encoding="utf-8", newline="\n")

    for origem, destino, raiz in (("index.html", "index.html", ""), ("privacidade.html", "privacidade/index.html", "../")):
        rodape = (SITE / "rodape.html").read_text(encoding="utf-8").replace("{{RAIZ}}", raiz).strip()
        h = (SITE / origem).read_text(encoding="utf-8")
        h = h.replace("{{CABECA}}", cabeca).replace("{{IDIOMAS}}", idiomas).replace("{{RODAPE}}", rodape)
        h = h.replace("{{MENU}}", menu(raiz, "" if raiz else "inicio", raiz + "#passarelas", raiz + "#previsao"))
        assert "{{" not in h, origem
        (SAIDA / destino).write_text(h, encoding="utf-8", newline="\n")
    for n in ("menu.css", "menu.js", "site.css", "site.js", "textos-site.js"):
        shutil.copy2(SITE / n, SAIDA / n)
    shutil.copytree(SITE / "fotos", SAIDA / "fotos")
    shutil.copy2(SITE / "htaccess.txt", SAIDA / ".htaccess")
    with zipfile.ZipFile(AQUI / "reguadoiguacu-hostgator.zip", "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(SAIDA.rglob("*")):
            if f.is_file(): z.write(f, f.relative_to(SAIDA).as_posix())
    print(sum(f.is_file() for f in SAIDA.rglob("*")), "arquivos em site-pronto")


if __name__ == "__main__":
    main()
