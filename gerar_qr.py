"""Gera qrcode.svg (QR versao 5, correcao M, ate 84 letras).

  python gerar_qr.py
"""
import re
from pathlib import Path

AQUI = Path(__file__).resolve().parent
URL = "https://reguadoiguacu.com.br/regua/?ref=qrcode"
N, DADOS, ECC = 37, 43, 24  # modulos; bytes de dados e de correcao em cada um dos 2 blocos
MASCARAS = [lambda y, x: (y + x) % 2, lambda y, x: y % 2, lambda y, x: x % 3, lambda y, x: (y + x) % 3,
            lambda y, x: (y // 2 + x // 3) % 2, lambda y, x: y * x % 2 + y * x % 3,
            lambda y, x: (y * x % 2 + y * x % 3) % 2, lambda y, x: ((y + x) % 2 + y * x % 3) % 2]


def mult(a, b):
    r = 0
    while b:
        if b & 1: r ^= a
        a = (a << 1) ^ (0x11D if a & 128 else 0)
        b >>= 1
    return r


def correcao(bloco):
    g, raiz = [1], 1
    for _ in range(ECC):
        g = [a ^ mult(b, raiz) for a, b in zip(g + [0], [0] + g)]
        raiz = mult(raiz, 2)
    resto = list(bloco) + [0] * ECC
    for i in range(len(bloco)):
        f = resto[i]
        for j, c in enumerate(g): resto[i + j] ^= mult(c, f)
    return resto[-ECC:]


def matriz(texto, mascara):
    b = texto.encode()
    assert len(b) <= 84
    bits = "0100" + f"{len(b):08b}" + "".join(f"{c:08b}" for c in b) + "0000"
    bits += "0" * (-len(bits) % 8)
    d = [int(bits[i:i + 8], 2) for i in range(0, len(bits), 8)]
    d += [0xEC, 0x11] * 86
    blocos = [d[:DADOS], d[DADOS:2 * DADOS]]
    fluxo = [x for par in zip(*blocos) for x in par] + [x for par in zip(*map(correcao, blocos)) for x in par]
    fluxo = "".join(f"{x:08b}" for x in fluxo) + "0" * 7

    m = [[None] * N for _ in range(N)]
    for cy, cx in ((3, 3), (3, N - 4), (N - 4, 3)):
        for y in range(max(0, cy - 4), min(N, cy + 5)):
            for x in range(max(0, cx - 4), min(N, cx + 5)):
                m[y][x] = int(max(abs(y - cy), abs(x - cx)) in (0, 1, 3))
    for y in range(28, 33):
        for x in range(28, 33): m[y][x] = int(max(abs(y - 30), abs(x - 30)) != 1)
    for i in range(8, N - 8): m[6][i] = m[i][6] = (i + 1) % 2
    # Formato: correcao M (00) e a mascara, com BCH.
    r = mascara
    for _ in range(10): r = (r << 1) ^ (0x537 if r >> 9 & 1 else 0)
    f = ((mascara << 10) | r) ^ 0x5412
    bit = lambda i: f >> i & 1
    for i in range(6): m[i][8] = bit(i)
    m[7][8], m[8][8], m[8][7] = bit(6), bit(7), bit(8)
    for i in range(9, 15): m[8][14 - i] = bit(i)
    for i in range(8): m[8][N - 1 - i] = bit(i)
    for i in range(8, 15): m[N - 15 + i][8] = bit(i)
    m[N - 8][8] = 1

    k, subindo, x = 0, True, N - 1
    while x > 0:
        if x == 6: x -= 1
        for y in (range(N - 1, -1, -1) if subindo else range(N)):
            for c in (x, x - 1):
                if m[y][c] is None:
                    m[y][c] = int(fluxo[k]) ^ (not MASCARAS[mascara](y, c)); k += 1
        subindo, x = not subindo, x - 2
    assert k == len(fluxo), (k, len(fluxo))
    return [[int(v) for v in l] for l in m]


def penalidade(m):
    linhas = ["".join(map(str, l)) for l in m] + ["".join(map(str, c)) for c in zip(*m)]
    p = sum(len(s[0]) - 2 for l in linhas for s in re.finditer(r"0{5,}|1{5,}", l))
    p += 3 * sum(m[y][x] == m[y][x + 1] == m[y + 1][x] == m[y + 1][x + 1] for y in range(N - 1) for x in range(N - 1))
    p += 40 * sum(l[i:i + 11] in ("10111010000", "00001011101") for l in linhas for i in range(N - 10))
    return p + 10 * int(abs(sum(map(sum, m)) * 100 / N / N - 50) // 5)


if __name__ == "__main__":
    m = min((matriz(URL, k) for k in range(8)), key=penalidade)
    t = N + 4
    d = "".join(f"M{x + 2} {y + 2}h1v1h-1z" for y in range(N) for x in range(N) if m[y][x])
    (AQUI / "qrcode.svg").write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {t} {t}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h{t}v{t}H0z"/><path fill="#13362d" d="{d}"/></svg>\n', encoding="utf-8")
    print("QR gravado:", URL)
