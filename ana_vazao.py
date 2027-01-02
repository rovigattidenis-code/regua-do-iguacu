#!/usr/bin/env python3
"""Busca a vazao da estacao Hotel Cataratas (ANA 65992502) e grava vazao.json.

Uso:
    1. Copie .env.example para .env e preencha ANA_IDENTIFICADOR e ANA_SENHA.
    2. python3 ana_vazao.py

Rode a cada 30 minutos (cron ou Agendador de Tarefas). So usa a biblioteca padrao.
O token da ANA vale cerca de 60 minutos. O script guarda o token num arquivo e
so pede outro perto de vencer, porque a ANA pode bloquear o IP de quem
autentica com muita frequencia.

Suposicoes que ainda nao foram confirmadas com a ANA:
  - Data_Hora_Medicao vem no horario de Brasilia.
  - Os valores de RANGES alem de HORA_2 (que funcionou) existem na API.
"""
import html
import http.cookiejar
import json
import os
import re
import socket
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
BRT = timezone(timedelta(hours=-3))  # o Brasil nao tem horario de verao desde 2019
UA = "regua-do-iguacu/1.0"


def carregar_env():
    arq = HERE / ".env"
    if not arq.exists():
        return
    for linha in arq.read_text(encoding="utf-8").splitlines():
        linha = linha.strip()
        if not linha or linha.startswith("#") or "=" not in linha:
            continue
        k, v = linha.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


carregar_env()

BASE = os.environ.get("ANA_BASE", "https://www.ana.gov.br/hidrowebservice").rstrip("/")
ESTACAO = os.environ.get("ESTACAO", "65992502")
NOME = os.environ.get("NOME_ESTACAO", "Hotel Cataratas")
SAIDA = Path(os.environ.get("SAIDA", str(HERE / "vazao.json")))
# Janelas tentadas em ordem. A primeira que devolver dados e usada.
RANGES = [r.strip() for r in os.environ.get("RANGES", "DIAS_30,DIAS_14,DIAS_7,DIAS_2,HORA_24,HORA_2").split(",") if r.strip()]
TOKEN_TTL_MIN = int(os.environ.get("TOKEN_TTL_MIN", "50"))
# Estacao rio acima: a chuva e a vazao de la ajudam a antecipar o que chega nas Cataratas.
ESTACAO_MONTANTE = os.environ.get("ESTACAO_MONTANTE", "65987000")
NOME_MONTANTE = os.environ.get("NOME_MONTANTE", "Porto Capanema")
# Mais rio acima ainda: com elas a previsao chega a 24 h. Se faltarem, o resto segue normal.
MAIS_ACIMA = {"65973501": "Salto Caxias", "65960001": "Águas do Verê"}
# Servico publico da propria ANA, sem senha. So e usado quando o principal esta fora do ar.
BASE_RESERVA = os.environ.get("ANA_BASE_RESERVA", "https://telemetriaws1.ana.gov.br/ServiceANA.asmx/DadosHidrometeorologicos")
# Ultimo recurso: a mesma estacao na pagina publica de monitoramento da Copel.
URL_COPEL = os.environ.get("URL_COPEL", "https://www.copel.com/mhbweb/paginas/bacia-iguacu.jsf")
CACHE = HERE / ".token_cache.json"
LOG = HERE / "erro.log"

# A ANA (e a Copel) tambem anunciam endereco IPv6, mas as maquinas do GitHub nao tem IPv6:
# a tentativa falha na hora e o erro mostrado vira "Network is unreachable", escondendo o que
# aconteceu no IPv4. Por isso as conexoes usam so IPv4 quando ele existe.
_getaddrinfo_original = socket.getaddrinfo


def _somente_ipv4(*args, **kwargs):
    res = _getaddrinfo_original(*args, **kwargs)
    v4 = [r for r in res if r[0] == socket.AF_INET]
    return v4 or res


socket.getaddrinfo = _somente_ipv4


def http_get(url, headers):
    h = {"accept": "*/*", "User-Agent": UA}
    h.update(headers)
    req = urllib.request.Request(url, headers=h, method="GET")
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


def obter_token(forcar=False):
    agora = datetime.now().timestamp()
    if not forcar and CACHE.exists():
        try:
            c = json.loads(CACHE.read_text())
            if agora - c["obtido_em"] < TOKEN_TTL_MIN * 60 and c.get("token"):
                return c["token"]
        except (ValueError, KeyError, OSError):
            pass
    ident = os.environ.get("ANA_IDENTIFICADOR")
    senha = os.environ.get("ANA_SENHA")
    if not ident or not senha:
        raise SystemExit("Defina ANA_IDENTIFICADOR e ANA_SENHA no arquivo .env")
    dados = http_get(BASE + "/EstacoesTelemetricas/OAUth/v1", {"Identificador": ident, "Senha": senha})
    token = (dados.get("items") or {}).get("tokenautenticacao")
    if not token:
        raise RuntimeError("A ANA nao devolveu tokenautenticacao: %s" % dados.get("message"))
    CACHE.write_text(json.dumps({"token": token, "obtido_em": agora}))
    try:
        os.chmod(CACHE, 0o600)
    except OSError:
        pass
    return token


def buscar_itens(token, rng, data_busca, estacao=None):
    params = {
        "Código da Estação": estacao or ESTACAO,
        "Tipo Filtro Data": "DATA_LEITURA",
        "Data de Busca (yyyy-MM-dd)": data_busca,
        "Range Intervalo de busca": rng,
    }
    url = BASE + "/EstacoesTelemetricas/HidroinfoanaSerieTelemetricaAdotada/v1?" + urllib.parse.urlencode(
        params, quote_via=urllib.parse.quote
    )
    dados = http_get(url, {"Authorization": "Bearer " + token})
    return dados.get("items") or []


def buscar_com_fallback(data_busca):
    token = obter_token()
    renovou = False
    ultimo_erro = None
    for rng in RANGES:
        while True:
            try:
                itens = buscar_itens(token, rng, data_busca)
                break
            except urllib.error.HTTPError as e:
                if e.code in (401, 403) and not renovou:
                    token = obter_token(forcar=True)
                    renovou = True
                    continue
                ultimo_erro = "HTTP %s com range %s" % (e.code, rng)
                itens = []
                break
        if itens:
            return itens, rng
    raise RuntimeError("Sem dados da estacao %s (%s)" % (ESTACAO, ultimo_erro or "resposta vazia"))


def ler_xml_reserva(xml):
    """Converte o XML do servico publico para o mesmo formato da fonte principal.

    Ele nao informa a qualidade da leitura, entao o status fica vazio.
    """
    itens = []
    for el in ET.fromstring(xml).iter():
        if el.tag.split("}")[-1] != "DadosHidrometereologicos":
            continue
        d = {f.tag.split("}")[-1]: (f.text or "").strip() or None for f in el}
        itens.append({
            "Data_Hora_Medicao": d.get("DataHora"), "Vazao_Adotada": d.get("Vazao"),
            "Cota_Adotada": d.get("Nivel"), "Chuva_Adotada": d.get("Chuva"), "Vazao_Adotada_Status": "",
        })
    return itens


def buscar_reserva(estacao, agora):
    # Dois dias antes ate hoje: cobre a variacao de 24 h mesmo logo depois da meia-noite.
    params = {
        "codEstacao": estacao,
        "dataInicio": (agora - timedelta(days=2)).strftime("%d/%m/%Y"),
        "dataFim": agora.strftime("%d/%m/%Y"),
    }
    req = urllib.request.Request(BASE_RESERVA + "?" + urllib.parse.urlencode(params), headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return ler_xml_reserva(r.read())


def _num_br(x):
    """'6.990' -> 6990.0 e '3,272' -> 3.272; 's/l' (sem leitura) -> None."""
    try:
        return float(x.replace(".", "").replace(",", "."))
    except (AttributeError, ValueError):
        return None


def ler_tabela_copel(texto):
    """Linhas 'dd/mm/aa HHh | regua (m) | vazao (m3/s)' da janela da estacao, no formato da ANA.

    A Copel arredonda a vazao (de 10 em 10) e nao informa a qualidade da leitura.
    A regua vem em metros; a cota da ANA e a mesma medida em centimetros.
    """
    plano = re.sub(r"(\|\s*)+", "|", re.sub(r"<[^>]+>", "|", html.unescape(texto)))
    itens = []
    for dh, regua, vazao in re.findall(r"(\d\d/\d\d/\d\d \d\dh)\s*\|\s*([\d.,/sl*]+)\s*\|\s*([\d.,/sl*]+)", plano):
        t = datetime.strptime(dh, "%d/%m/%y %Hh")
        cota = _num_br(regua)
        itens.append({
            "Data_Hora_Medicao": t.strftime("%Y-%m-%d %H:%M:%S"), "Vazao_Adotada": _num_br(vazao),
            "Cota_Adotada": None if cota is None else round(cota * 100, 1), "Vazao_Adotada_Status": "",
        })
    return itens


def buscar_copel():
    """Tabela do Hotel Cataratas na pagina de monitoramento da Copel (ultimos 3 dias).

    A pagina e JSF: primeiro abre, depois "clica" na estacao e pede o conteudo da janela,
    como o navegador faz.
    """
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    opener.addheaders = [("User-Agent", UA)]
    ajax = {"Faces-Request": "partial/ajax", "X-Requested-With": "XMLHttpRequest"}

    def post(dados):
        req = urllib.request.Request(URL_COPEL, urllib.parse.urlencode(dados).encode(), ajax)
        with opener.open(req, timeout=60) as r:
            return r.read().decode("utf-8", "replace")

    with opener.open(URL_COPEL, timeout=60) as r:
        pagina = r.read().decode("utf-8", "replace")
    estacao = html.unescape(re.search(r'id="([^"]+)"[^>]*>\s*Hotel Cataratas', pagina).group(1))
    estado = html.unescape(re.search(r'name="javax.faces.ViewState"[^>]*value="([^"]+)"', pagina).group(1))
    r1 = post({"javax.faces.partial.ajax": "true", "javax.faces.source": estacao, "javax.faces.partial.execute": estacao,
               estacao: estacao, "form": "form", "javax.faces.ViewState": estado})
    m = re.search(r"ViewState[^>]*><!\[CDATA\[([^\]]+)", r1)
    estado = m.group(1) if m else estado
    form = re.search(r'id="([^"]+):janela_title"[^>]*>Hotel Cataratas', pagina).group(1)
    janela = form + ":janela"
    r2 = post({"javax.faces.partial.ajax": "true", "javax.faces.source": janela, "javax.faces.partial.execute": janela,
               "javax.faces.partial.render": janela, janela: janela, janela + "_contentLoad": "true", form: form,
               "javax.faces.ViewState": estado})
    itens = ler_tabela_copel(r2)
    if not itens:
        raise RuntimeError("A pagina da Copel nao trouxe a tabela do Hotel Cataratas")
    return itens


def buscar_vazao(agora):
    """Fonte principal; se falhar, o servico publico da ANA; se tambem falhar, a pagina da Copel."""
    try:
        return buscar_com_fallback(agora.strftime("%Y-%m-%d"))
    except Exception as e:
        print("Fonte principal fora (%s: %s); usando a reserva." % (type(e).__name__, e), file=sys.stderr)
    try:
        return buscar_reserva(ESTACAO, agora), "RESERVA"
    except Exception as e:
        print("Reserva da ANA fora (%s: %s); usando a Copel." % (type(e).__name__, e), file=sys.stderr)
    return buscar_copel(), "COPEL"


def numero(x):
    try:
        return None if x is None else float(x)
    except (TypeError, ValueError):
        return None


def ler_serie(itens):
    pontos = {}
    for it in itens:
        v = numero(it.get("Vazao_Adotada"))
        bruto = it.get("Data_Hora_Medicao")
        if v is None or not bruto:
            continue
        t = datetime.strptime(bruto[:19], "%Y-%m-%d %H:%M:%S").replace(tzinfo=BRT)
        pontos[t] = {
            "t": t, "v": v, "status": str(it.get("Vazao_Adotada_Status", "")),
            "cota": numero(it.get("Cota_Adotada")), "atualizado": it.get("Data_Atualizacao"),
        }
    return [pontos[k] for k in sorted(pontos)]


def calcular(serie):
    ult = serie[-1]
    boas = [p for p in serie if p["status"] == "0"] or serie

    var24 = None
    alvo = ult["t"] - timedelta(hours=24)
    cand = min(boas, key=lambda p: abs((p["t"] - alvo).total_seconds()))
    if abs((cand["t"] - alvo).total_seconds()) <= 90 * 60:
        var24 = ult["v"] - cand["v"]

    taxa, janela_h = None, None
    recentes = [p for p in boas if (ult["t"] - p["t"]) <= timedelta(hours=6) and p["t"] < ult["t"]]
    if recentes:
        ref = recentes[0]
        janela_h = (ult["t"] - ref["t"]).total_seconds() / 3600
        if janela_h >= 1:
            taxa = (ult["v"] - ref["v"]) / janela_h

    # A direcao vem das ultimas horas: depois de um pico, o rio pode estar descendo ha horas
    # e ainda estar bem acima de 24 h atras. A variacao em 24 h so decide quando falta a recente.
    equiv24 = taxa * 24 if taxa is not None else var24
    if equiv24 is None:
        tend = None
    elif equiv24 > 150:
        tend = "subindo"
    elif equiv24 < -150:
        tend = "descendo"
    else:
        tend = "estavel"

    qual = {"0": "ok", "1": "suspeita", "2": "ruim"}.get(ult["status"], "desconhecida")
    return ult, var24, taxa, janela_h, tend, qual


HISTORICO_HORAS = 720  # 30 dias de leituras no grafico
MONTANTE_HORAS = 48  # leituras guardadas da estacao rio acima


def resumir_montante(itens, estacao=None, nome=None):
    """Chuva das ultimas 24 h, ultima vazao e vazoes recentes da estacao rio acima.

    A agua de Porto Capanema leva cerca de 12 h ate as Cataratas: a serie permite prever
    todas essas horas, e nao so a da ultima leitura.
    """
    pontos = []
    for it in itens:
        bruto = it.get("Data_Hora_Medicao")
        if not bruto:
            continue
        t = datetime.strptime(bruto[:19], "%Y-%m-%d %H:%M:%S").replace(tzinfo=BRT)
        pontos.append((t, numero(it.get("Chuva_Adotada")), numero(it.get("Vazao_Adotada"))))
    if not pontos:
        return None
    pontos.sort(key=lambda p: p[0])
    ult = pontos[-1][0]
    chuva = sum(c for t, c, _ in pontos if c is not None and t > ult - timedelta(hours=24))
    serie = mesclar_serie([], [{"t": t.isoformat(), "v": v} for t, _, v in pontos if v is not None], MONTANTE_HORAS)
    return {
        "estacao": estacao or ESTACAO_MONTANTE,
        "nome": nome or NOME_MONTANTE,
        "chuva_24h_mm": round(chuva, 1),
        "vazao_m3s": serie[-1]["v"] if serie else None,
        # Horario da vazao acima: a ultima linha da ANA pode vir so com a chuva.
        "medicao": serie[-1]["t"] if serie else ult.isoformat(),
        "serie": serie,
    }


def buscar_montante(agora, rng, estacao=None, nome=None):
    estacao, nome = estacao or ESTACAO_MONTANTE, nome or NOME_MONTANTE
    # Se a estacao rio acima falhar, o painel so fica sem esse dado; a vazao das Cataratas segue normal.
    try:
        if rng in ("RESERVA", "COPEL"):
            return resumir_montante(buscar_reserva(estacao, agora), estacao, nome)
        return resumir_montante(buscar_itens(obter_token(), "DIAS_2", agora.strftime("%Y-%m-%d"), estacao), estacao, nome)
    except Exception as e:
        print("Sem dados de %s: %s" % (nome, e), file=sys.stderr)
        return None


def buscar_mais_acima(agora, rng):
    achadas = [buscar_montante(agora, rng, e, n) for e, n in MAIS_ACIMA.items()]
    return [m for m in achadas if m]


def mesclar_serie(antiga, nova, horas=HISTORICO_HORAS):
    """Junta o historico ja publicado com as leituras novas.

    Quando a ANA demora e o script recua para 2 ou 7 dias, o grafico nao perde o
    resto dos 30 dias. Leitura nova do mesmo horario substitui a antiga.
    """
    pontos = {}
    for p in list(antiga) + list(nova):
        try:
            pontos[datetime.fromisoformat(p["t"])] = p["v"]
        except (KeyError, TypeError, ValueError):
            continue
    if not pontos:
        return []
    corte = max(pontos) - timedelta(hours=horas)
    return [{"t": t.isoformat(), "v": pontos[t]} for t in sorted(pontos) if t >= corte]


def serie_publicada():
    try:
        return json.loads(SAIDA.read_text(encoding="utf-8")).get("serie") or []
    except (OSError, ValueError, AttributeError):
        return []


def main():
    agora = datetime.now(BRT)
    itens, rng = buscar_vazao(agora)
    serie = ler_serie(itens)
    if not serie:
        raise RuntimeError("A resposta nao trouxe nenhuma vazao valida")
    manual = lancamento_manual_mais_novo(serie[-1]["t"])
    if manual:
        print("Mantido o lancamento manual de %s: a fonte ainda nao tem leitura desse horario." % manual)
        return
    gravar(serie, rng, agora, buscar_montante(agora, rng), acima=buscar_mais_acima(agora, rng))


def lancamento_manual_mais_novo(ultima_da_fonte):
    """Horario do lancamento manual publicado, se for mais novo que a leitura que a fonte trouxe."""
    try:
        d = json.loads(SAIDA.read_text(encoding="utf-8"))
        t = datetime.fromisoformat(d["medicao"])
    except (OSError, ValueError, KeyError, TypeError):
        return None
    if d.get("range_usado") == "MANUAL" and t > ultima_da_fonte:
        return t.strftime("%d/%m %H:%M")
    return None


def lancar_manual(vazao, quando=None, agora=None):
    """Grava uma leitura informada a mao pelo administrador.

    Usa o historico ja publicado para calcular a variacao em 24 h e a tendencia.
    Quando o robo voltar a buscar a ANA, a leitura oficial do mesmo horario substitui esta.
    """
    agora = agora or datetime.now(BRT)
    if not 50 <= vazao <= 60000:
        raise SystemExit("Vazao fora do esperado (%s m3/s). Confira o numero." % vazao)
    if quando:
        t = datetime.strptime(quando.strip(), "%d/%m/%Y %H:%M" if ":" in quando else "%d/%m/%Y %H").replace(tzinfo=BRT)
    else:
        t = agora.replace(minute=0, second=0, microsecond=0)
    if t > agora + timedelta(minutes=10):
        raise SystemExit("A data e hora informada (%s) esta no futuro." % t.strftime("%d/%m/%Y %H:%M"))
    try:
        anterior = json.loads(SAIDA.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        anterior = {}
    pontos = {}
    for p in anterior.get("serie") or []:
        try:
            pt = datetime.fromisoformat(p["t"])
        except (KeyError, TypeError, ValueError):
            continue
        pontos[pt] = {"t": pt, "v": p["v"], "status": "", "cota": None, "atualizado": None}
    if pontos and max(pontos) > t:
        raise SystemExit("Ja existe leitura mais nova publicada (%s). Informe uma hora igual ou posterior."
                         % max(pontos).strftime("%d/%m/%Y %H:%M"))
    pontos[t] = {"t": t, "v": float(vazao), "status": "", "cota": None, "atualizado": None}
    serie = [pontos[k] for k in sorted(pontos) if k <= t]
    gravar(serie, "MANUAL", agora, anterior.get("montante"), qualidade="manual", acima=anterior.get("rio_acima"))


def ler_vazao_digitada(texto):
    """Aceita '6990', '6.990', '6990,5', '6.990,5' e '6990.5'."""
    m = re.search(r"\d[\d.,]*", texto or "")
    s = m.group(0).rstrip(".,") if m else ""
    if "," in s:
        s = s.replace(".", "").replace(",", ".")
    elif re.fullmatch(r"\d{1,3}(\.\d{3})+", s):
        s = s.replace(".", "")
    try:
        return float(s)
    except ValueError:
        raise SystemExit("Vazao invalida: %r. Digite so o numero, por exemplo 6990." % texto)


def gravar(serie, rng, agora, montante, qualidade=None, acima=None):
    ult, var24, taxa, janela_h, tend, qual = calcular(serie)
    qual = qualidade or qual
    saida = {
        "estacao": ESTACAO,
        "nome": NOME,
        "fonte": "ANA / Copel",
        "vazao_m3s": ult["v"],
        "cota": ult["cota"],
        "medicao": ult["t"].isoformat(),
        "atualizado_ana": ult["atualizado"],
        "qualidade": qual,
        "variacao_24h_m3s": None if var24 is None else round(var24, 1),
        "taxa_m3s_por_hora": None if taxa is None else round(taxa, 1),
        "janela_taxa_horas": None if janela_h is None else round(janela_h, 2),
        "tendencia": tend,
        "range_usado": rng,
        "gerado_em": agora.isoformat(timespec="seconds"),
        "atraso_min": int((agora - ult["t"]).total_seconds() // 60),
        "montante": montante,
        "rio_acima": acima or [],
        "serie": mesclar_serie(serie_publicada(), [{"t": p["t"].isoformat(), "v": p["v"]} for p in serie]),
    }
    tmp = SAIDA.with_suffix(SAIDA.suffix + ".tmp")
    tmp.write_text(json.dumps(saida, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, SAIDA)
    print("%s m3/s as %s | tendencia: %s | var24h: %s | qualidade: %s | janela: %s | atraso: %s min" % (
        round(ult["v"]), ult["t"].strftime("%d/%m %H:%M"), tend, saida["variacao_24h_m3s"], qual, rng, saida["atraso_min"]))
    if saida["atraso_min"] > 180:
        print("AVISO: a ultima leitura tem mais de 3 horas.", file=sys.stderr)


if __name__ == "__main__":
    # python ana_vazao.py --manual 6990 ["20/12/2026 21"]  -> leitura informada pelo administrador
    if len(sys.argv) > 1 and sys.argv[1] == "--manual":
        if len(sys.argv) < 3:
            raise SystemExit('Uso: python ana_vazao.py --manual VAZAO ["dd/mm/aaaa HH"]')
        lancar_manual(ler_vazao_digitada(sys.argv[2]), sys.argv[3] if len(sys.argv) > 3 and sys.argv[3].strip() else None)
        sys.exit(0)
    try:
        main()
    except SystemExit:
        raise
    except Exception as e:  # mantem o vazao.json anterior e registra o erro
        msg = "%s %s: %s" % (datetime.now(BRT).isoformat(timespec="seconds"), type(e).__name__, e)
        print(msg, file=sys.stderr)
        try:
            with open(LOG, "a", encoding="utf-8") as f:
                f.write(msg + "\n")
        except OSError:
            pass
        sys.exit(1)
