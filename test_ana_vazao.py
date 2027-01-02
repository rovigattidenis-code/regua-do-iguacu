"""Testes do script da ANA. Rode com: python -m unittest test_ana_vazao"""
import unittest
from datetime import datetime, timedelta
from unittest import mock

import ana_vazao as a


def ponto(hora, v):
    t = datetime(2026, 11, 13, 0, tzinfo=a.BRT) + timedelta(hours=hora)
    return {"t": t.isoformat(), "v": v}


class MesclarSerie(unittest.TestCase):
    def test_mantem_o_historico_quando_a_ana_manda_menos_dias(self):
        antiga = [ponto(h, 100) for h in range(0, 48)]
        nova = [ponto(h, 200) for h in range(46, 50)]
        r = a.mesclar_serie(antiga, nova, horas=720)
        self.assertEqual(len(r), 50)
        self.assertEqual(r[0]["v"], 100)

    def test_leitura_nova_substitui_a_antiga_do_mesmo_horario(self):
        r = a.mesclar_serie([ponto(5, 100)], [ponto(5, 150)], horas=720)
        self.assertEqual(r, [ponto(5, 150)])

    def test_guarda_so_a_janela_pedida(self):
        antiga = [ponto(h, 1) for h in range(0, 800)]
        r = a.mesclar_serie(antiga, [ponto(800, 2)], horas=720)
        self.assertEqual(r[-1]["v"], 2)
        self.assertEqual(r[0]["t"], ponto(80, 1)["t"])

    def test_ordena_por_horario(self):
        r = a.mesclar_serie([ponto(3, 1), ponto(1, 1)], [ponto(2, 1)], horas=720)
        self.assertEqual([p["t"] for p in r], [ponto(1, 1)["t"], ponto(2, 1)["t"], ponto(3, 1)["t"]])

    def test_sem_arquivo_antigo_usa_so_a_nova(self):
        self.assertEqual(a.mesclar_serie([], [ponto(1, 5)], horas=720), [ponto(1, 5)])


def item(hora, chuva, vazao=5000.0):
    t = datetime(2026, 11, 20, 0) + timedelta(hours=hora)
    return {"Data_Hora_Medicao": t.strftime("%Y-%m-%d %H:%M:%S.0"), "Chuva_Adotada": str(chuva),
            "Vazao_Adotada": str(vazao), "Vazao_Adotada_Status": "0"}


class ResumoMontante(unittest.TestCase):
    def test_soma_a_chuva_das_ultimas_24_horas(self):
        itens = [item(h, 2.0) for h in range(0, 30)]
        r = a.resumir_montante(itens)
        self.assertEqual(r["chuva_24h_mm"], 48.0)
        self.assertEqual(r["medicao"], "2026-11-21T05:00:00-03:00")

    def test_traz_a_ultima_vazao(self):
        itens = [item(1, 0, 4000.0), item(2, 0, 4100.0)]
        self.assertEqual(a.resumir_montante(itens)["vazao_m3s"], 4100.0)

    def test_sem_itens_devolve_nada(self):
        self.assertIsNone(a.resumir_montante([]))

    def test_guarda_as_vazoes_das_ultimas_48_horas_em_ordem(self):
        r = a.resumir_montante([item(h, 0, 4000.0 + h) for h in reversed(range(0, 60))])
        self.assertEqual(len(r["serie"]), 49)
        self.assertEqual(r["serie"][0], {"t": "2026-11-20T11:00:00-03:00", "v": 4011.0})
        self.assertEqual(r["serie"][-1], {"t": "2026-11-22T11:00:00-03:00", "v": 4059.0})

    def test_horario_e_o_da_vazao_e_nao_o_da_ultima_linha_sem_vazao(self):
        vazia = dict(item(3, 1.0), Vazao_Adotada=None)
        r = a.resumir_montante([item(1, 0, 4000.0), item(2, 0, 4100.0), vazia])
        self.assertEqual((r["vazao_m3s"], r["medicao"]), (4100.0, "2026-11-20T02:00:00-03:00"))
        self.assertEqual(r["chuva_24h_mm"], 1.0)
        self.assertEqual(len(r["serie"]), 2)

    def test_so_chuva_mantem_o_horario_e_deixa_a_serie_vazia(self):
        r = a.resumir_montante([dict(item(3, 1.0), Vazao_Adotada=None)])
        self.assertEqual((r["vazao_m3s"], r["medicao"], r["serie"]), (None, "2026-11-20T03:00:00-03:00", []))


class MaisAcima(unittest.TestCase):
    AGORA = datetime(2026, 11, 20, 5, tzinfo=a.BRT)

    def test_busca_as_duas_estacoes_com_o_nome_de_cada_uma(self):
        with mock.patch.object(a, "obter_token", return_value="x"), \
             mock.patch.object(a, "buscar_itens", return_value=[item(1, 0, 900.0)]) as b:
            r = a.buscar_mais_acima(self.AGORA, "DIAS_30")
        self.assertEqual([(m["estacao"], m["nome"]) for m in r], [("65973501", "Salto Caxias"), ("65960001", "Águas do Verê")])
        self.assertEqual([c.args[3] for c in b.call_args_list], ["65973501", "65960001"])

    def test_uma_fora_do_ar_nao_derruba_a_outra(self):
        with mock.patch.object(a, "buscar_reserva", side_effect=[OSError("fora"), [item(1, 0, 900.0)]]), mock.patch("sys.stderr"):
            r = a.buscar_mais_acima(self.AGORA, "RESERVA")
        self.assertEqual([m["nome"] for m in r], ["Águas do Verê"])


XML_RESERVA = b"""<?xml version="1.0" encoding="utf-8"?>
<DataTable xmlns="http://MRCS/"><d:diffgram xmlns:d="urn:schemas-microsoft-com:xml-diffgram-v1"><DocumentElement xmlns="">
<DadosHidrometereologicos><CodEstacao>65992502</CodEstacao><DataHora>2026-12-16 18:00:00 </DataHora><Vazao>5044.40</Vazao><Nivel>274.10</Nivel><Chuva /></DadosHidrometereologicos>
<DadosHidrometereologicos><CodEstacao>65992502</CodEstacao><DataHora>2026-12-16 17:00:00 </DataHora><Vazao /><Nivel>273.70</Nivel><Chuva>0.40</Chuva></DadosHidrometereologicos>
<DadosHidrometereologicos><CodEstacao>65992502</CodEstacao><DataHora>2026-12-15 18:00:00 </DataHora><Vazao>3000.00</Vazao><Nivel>210.00</Nivel><Chuva>1.00</Chuva></DadosHidrometereologicos>
</DocumentElement></d:diffgram></DataTable>"""


class FonteReserva(unittest.TestCase):
    def test_le_o_xml_no_mesmo_formato_da_fonte_principal(self):
        serie = a.ler_serie(a.ler_xml_reserva(XML_RESERVA))
        self.assertEqual([p["v"] for p in serie], [3000.0, 5044.4])
        self.assertEqual(serie[-1]["t"].isoformat(), "2026-12-16T18:00:00-03:00")
        self.assertEqual(serie[-1]["cota"], 274.1)

    def test_calcula_24h_e_nao_inventa_a_qualidade(self):
        ult, var24, _, _, tend, qual = a.calcular(a.ler_serie(a.ler_xml_reserva(XML_RESERVA)))
        self.assertAlmostEqual(var24, 2044.4)
        self.assertEqual((tend, qual), ("subindo", "desconhecida"))

    def test_chuva_da_estacao_rio_acima(self):
        self.assertEqual(a.resumir_montante(a.ler_xml_reserva(XML_RESERVA))["chuva_24h_mm"], 0.4)

    def _com(self, principal, reserva, copel=AssertionError("nao devia chamar a Copel")):
        with mock.patch.object(a, "buscar_com_fallback", side_effect=principal), \
             mock.patch.object(a, "buscar_reserva", side_effect=reserva), \
             mock.patch.object(a, "buscar_copel", side_effect=copel), mock.patch("sys.stderr"):
            return a.buscar_vazao(datetime(2026, 12, 16, 18, tzinfo=a.BRT))

    def test_principal_no_ar_nao_usa_a_reserva(self):
        self.assertEqual(self._com(lambda d: (["x"], "DIAS_30"), AssertionError("nao devia chamar")), (["x"], "DIAS_30"))

    def test_principal_fora_usa_a_reserva(self):
        self.assertEqual(self._com(OSError("503"), lambda e, d: ["y"]), (["y"], "RESERVA"))

    def test_as_duas_da_ana_fora_usa_a_copel(self):
        self.assertEqual(self._com(OSError("503"), OSError("fora"), lambda: ["z"]), (["z"], "COPEL"))

    def test_as_tres_fora_da_erro(self):
        with self.assertRaises(Exception):
            self._com(OSError("503"), OSError("fora"), OSError("copel fora"))


class Tendencia(unittest.TestCase):
    """20/12/2026: pico as 16h e queda depois, ainda bem acima do dia anterior."""

    def serie(self, valores_por_hora, ontem=4400.0):
        base = datetime(2026, 12, 20, 0, tzinfo=a.BRT)
        pts = [{"t": base + timedelta(hours=-24 + h), "v": ontem, "status": "0", "cota": None, "atualizado": None}
               for h in range(24)]
        pts += [{"t": base + timedelta(hours=h), "v": v, "status": "0", "cota": None, "atualizado": None}
                for h, v in valores_por_hora]
        return pts

    def test_depois_do_pico_e_descendo_mesmo_acima_de_ontem(self):
        s = self.serie([(17, 7436), (18, 7367), (19, 7271), (20, 7128), (21, 6991), (22, 6823), (23, 6646)])
        _, var24, taxa, _, tend, _ = a.calcular(s)
        self.assertGreater(var24, 2000)
        self.assertLess(taxa, 0)
        self.assertEqual(tend, "descendo")

    def test_subindo_nas_ultimas_horas(self):
        s = self.serie([(10, 6000), (11, 6200), (12, 6400), (13, 6600)])
        self.assertEqual(a.calcular(s)[4], "subindo")

    def test_variacao_pequena_nas_ultimas_horas_e_estavel(self):
        s = self.serie([(10, 6000), (11, 6004), (12, 5998), (13, 6005)])
        self.assertEqual(a.calcular(s)[4], "estavel")


# Trecho real da janela do Hotel Cataratas na pagina da Copel (20/12/2026), com uma linha sem leitura.
TABELA_COPEL = """<tr><td>20/12/26 21h</td><td>3,272</td><td>6.990</td></tr>
<tr><td>20/12/26 20h</td><td>3,307</td><td>7.130</td></tr>
<tr><td>20/12/26 19h</td><td>s/l</td><td>s/l</td></tr>
<tr><td>19/12/26 21h</td><td>2,600</td><td>4.390</td></tr>"""


class FonteCopel(unittest.TestCase):
    def test_le_a_tabela_no_formato_da_ana(self):
        itens = a.ler_tabela_copel(TABELA_COPEL)
        self.assertEqual(itens[0]["Data_Hora_Medicao"], "2026-12-20 21:00:00")
        self.assertEqual((itens[0]["Vazao_Adotada"], itens[0]["Cota_Adotada"]), (6990.0, 327.2))

    def test_linha_sem_leitura_fica_fora_da_serie(self):
        serie = a.ler_serie(a.ler_tabela_copel(TABELA_COPEL))
        self.assertEqual([p["v"] for p in serie], [4390.0, 7130.0, 6990.0])

    def test_calcula_24h_e_nao_inventa_a_qualidade(self):
        ult, var24, _, _, tend, qual = a.calcular(a.ler_serie(a.ler_tabela_copel(TABELA_COPEL)))
        # 2.600 acima de 24 h atras, mas caindo 140 m3/s na ultima hora: descendo.
        self.assertEqual((ult["v"], var24, tend, qual), (6990.0, 2600.0, "descendo", "desconhecida"))


class LancamentoManual(unittest.TestCase):
    AGORA = datetime(2026, 12, 20, 21, 20, tzinfo=a.BRT)

    def setUp(self):
        import json, tempfile
        from pathlib import Path
        self.dir = tempfile.TemporaryDirectory()
        self.saida = Path(self.dir.name) / "vazao.json"
        self.saida.write_text(json.dumps({
            "medicao": "2026-12-20T18:00:00-03:00", "range_usado": "DIAS_30", "montante": {"nome": "Porto Capanema"},
            "serie": [{"t": "2026-12-19T21:00:00-03:00", "v": 4400.0}, {"t": "2026-12-20T18:00:00-03:00", "v": 7367.0}],
        }), encoding="utf-8")
        self.p = mock.patch.object(a, "SAIDA", self.saida); self.p.start()

    def tearDown(self):
        self.p.stop(); self.dir.cleanup()

    def lido(self):
        import json
        return json.loads(self.saida.read_text(encoding="utf-8"))

    def test_grava_com_tendencia_e_marca_como_manual(self):
        with mock.patch("sys.stdout"):
            a.lancar_manual(6990, "20/12/2026 21", agora=self.AGORA)
        d = self.lido()
        self.assertEqual((d["vazao_m3s"], d["medicao"], d["qualidade"], d["range_usado"]),
                         (6990.0, "2026-12-20T21:00:00-03:00", "manual", "MANUAL"))
        self.assertEqual(d["variacao_24h_m3s"], 2590.0)
        self.assertEqual(d["montante"], {"nome": "Porto Capanema"})
        self.assertEqual(len(d["serie"]), 3)

    def test_sem_hora_usa_a_hora_cheia_atual(self):
        with mock.patch("sys.stdout"):
            a.lancar_manual(6990, None, agora=self.AGORA)
        self.assertEqual(self.lido()["medicao"], "2026-12-20T21:00:00-03:00")

    def test_recusa_hora_anterior_a_ultima_publicada(self):
        with self.assertRaises(SystemExit):
            a.lancar_manual(6990, "20/12/2026 17", agora=self.AGORA)

    def test_recusa_valor_absurdo_e_hora_no_futuro(self):
        with self.assertRaises(SystemExit):
            a.lancar_manual(69900000, None, agora=self.AGORA)
        with self.assertRaises(SystemExit):
            a.lancar_manual(6990, "21/12/2026 09", agora=self.AGORA)

    def test_entende_o_numero_como_a_pessoa_digita(self):
        for txt, v in [("6990", 6990), ("6.990", 6990), ("6990,5", 6990.5), ("6.990,5", 6990.5),
                       ("6990.5", 6990.5), (" 12.300 m3/s", 12300)]:
            self.assertEqual(a.ler_vazao_digitada(txt), v, txt)
        with self.assertRaises(SystemExit):
            a.ler_vazao_digitada("abc")

    def test_robo_nao_troca_o_manual_por_leitura_mais_antiga(self):
        with mock.patch("sys.stdout"):
            a.lancar_manual(6990, "20/12/2026 21", agora=self.AGORA)
        self.assertEqual(a.lancamento_manual_mais_novo(datetime(2026, 12, 20, 20, tzinfo=a.BRT)), "20/12 21:00")
        self.assertIsNone(a.lancamento_manual_mais_novo(datetime(2026, 12, 20, 21, tzinfo=a.BRT)))


if __name__ == "__main__":
    unittest.main()
