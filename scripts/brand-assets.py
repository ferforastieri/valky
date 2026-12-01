#!/usr/bin/env python3
"""Gera os ativos da marca do Valkyris a partir do símbolo oficial.

O símbolo (pena em voo) é um vetor único, fechado em
scripts/brand/valkyris-simbolo.svg. Daqui ele sai como:
  - SVG   -> landing, painel e README;
  - PNG   -> favicon, apple-touch-icon, splash e imagem de compartilhamento;
  - vetor -> ícone adaptativo do Android, monocromático, notificação, marcador
             do mapa e símbolo usado dentro do app.

Uso (precisa de rsvg-convert):

    python3 scripts/brand-assets.py

Cores da identidade: roxo #7A0BC0, fundo do ícone #7107B0, ameixa #3D075A,
lavanda #F5EDFD.
"""
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'scripts/brand/valkyris-simbolo.svg'

MAIN = '#7A0BC0'
BADGE = '#7107B0'
WHITE = '#FFFFFF'


def read_symbol():
    """Lê o viewBox e o caminho do vetor aprovado (fonte única da forma)."""
    raw = SOURCE.read_text()
    box = re.search(r'viewBox="([^"]+)"', raw)
    path = re.search(r'\sd="([^"]+)"', raw)
    if not box or not path:
        sys.exit(f'símbolo inválido: {SOURCE}')
    view = [float(n) for n in box.group(1).replace(',', ' ').split()]
    return view[0], view[1], view[2], view[3], path.group(1)


VX, VY, VW, VH, PATH = read_symbol()


def path_tag(fill, transform=''):
    move = f' transform="{transform}"' if transform else ''
    return f'<path d="{PATH}" fill="{fill}" fill-rule="evenodd"{move}/>'


def artboard(width, height, body, background=None):
    """SVG que embrulha o símbolo numa composição."""
    backdrop = f'<rect width="{width}" height="{height}" fill="{background}"/>' if background else ''
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" '
            f'width="{width}" height="{height}">\n{backdrop}{body}\n</svg>\n')


def fit(width, height, pad=0.0):
    """Escala e deslocamento para centrar o símbolo numa caixa."""
    usable_w = width * (1 - pad)
    usable_h = height * (1 - pad)
    scale = min(usable_w / VW, usable_h / VH)
    dx = (width - VW * scale) / 2 - VX * scale
    dy = (height - VH * scale) / 2 - VY * scale
    return f'translate({dx:.2f} {dy:.2f}) scale({scale:.5f})'


def drawable(path, size, body, width=None, height=None, viewport=None):
    """VectorDrawable com o símbolo já posicionado no viewport."""
    width = width or size
    height = height or size
    viewport = viewport or (width, height)
    out = ['<?xml version="1.0" encoding="utf-8"?>',
           '<vector xmlns:android="http://schemas.android.com/apk/res/android"',
           f'    android:width="{width:g}dp" android:height="{height:g}dp"',
           f'    android:viewportWidth="{viewport[0]:g}" android:viewportHeight="{viewport[1]:g}">']
    out += body
    out.append('</vector>')
    path.write_text('\n'.join(out) + '\n')


def feather_group(size, pad, fill):
    """Grupo <group> que põe a pena centrada numa área de `size` dp."""
    usable = size * (1 - pad)
    scale = min(usable / VW, usable / VH)
    dx = (size - VW * scale) / 2 - VX * scale
    dy = (size - VH * scale) / 2 - VY * scale
    return [f'    <group android:translateX="{dx:.2f}" android:translateY="{dy:.2f}"'
            f' android:scaleX="{scale:.5f}" android:scaleY="{scale:.5f}">',
            f'        <path android:fillColor="{fill}" android:fillType="evenOdd" android:pathData="{PATH}" />',
            '    </group>']


def rsvg(src, dest, width):
    if not shutil.which('rsvg-convert'):
        sys.exit('rsvg-convert não encontrado (instale librsvg2-bin).')
    subprocess.run(['rsvg-convert', '-w', str(width), '-o', str(dest), str(src)], check=True)


def main():
    out = pathlib.Path(tempfile.mkdtemp(prefix='valkyris-brand-'))
    res = ROOT / 'mobile/app/src/main/res/drawable'

    mark = artboard(VW, VH, path_tag(MAIN))
    (ROOT / 'web/public/valky-mark.svg').write_text(mark)
    (ROOT / 'web/viewer-public/valky-mark.svg').write_text(mark)
    # Versão branca para fundo escuro (compartilhamento e telas de login).
    (ROOT / 'web/public/valky-mark-white.svg').write_text(artboard(VW, VH, path_tag(WHITE)))

    tmp = out / 'mark.svg'
    tmp.write_text(mark)
    rsvg(tmp, ROOT / 'web/public/valky-mark.png', 1024)

    # Favicon: o símbolo sozinho, transparente, com uma folga pequena.
    favicon = out / 'favicon.svg'
    favicon.write_text(artboard(512, 512, path_tag(MAIN, fit(512, 512, 0.10))))
    rsvg(favicon, ROOT / 'web/public/favicon.png', 512)

    # Apple: o iOS arredonda sozinho; o fundo cheio mantém o símbolo legível.
    apple = out / 'apple.svg'
    apple.write_text(artboard(180, 180, path_tag(WHITE, fit(180, 180, 0.34)), BADGE))
    rsvg(apple, ROOT / 'web/public/apple-touch-icon.png', 180)

    # Ícone adaptativo (Android 8+): fundo roxo cheio e a pena branca na área
    # segura. Sem ícone legado: o app não roda abaixo do Android 8.
    (res / 'valky_launcher_background.xml').write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">\n'
        f'    <solid android:color="{BADGE}" />\n'
        '</shape>\n')
    drawable(res / 'valky_launcher_foreground.xml', 108, feather_group(108, 0.38, WHITE))
    drawable(res / 'valky_launcher_monochrome.xml', 108, feather_group(108, 0.38, WHITE))

    # Notificação: 24dp na barra de status, com pouca margem.
    drawable(res / 'ic_notification.xml', 24, feather_group(24, 0.12, WHITE))

    # Símbolo solto dentro do app: a proporção real do desenho evita a pena
    # achatada quando o Compose encaixa no espaço.
    drawable(res / 'valky_symbol.xml', 96,
             [f'    <path android:fillColor="{MAIN}" android:fillType="evenOdd" android:pathData="{PATH}" />'],
             width=96, height=96 * VH / VW, viewport=(VW, VH))

    # Marcador do mapa: a pena dentro de um círculo branco, como um alfinete.
    drawable(res / 'valky_map_marker.xml', 108,
             [f'    <path android:fillColor="{WHITE}" android:pathData="M54,2a52,52 0 1,1 0,104a52,52 0 1,1 0,-104Z" />']
             + feather_group(108, 0.44, MAIN))

    # Splash do Android 12: o sistema desenha o ícone dentro de um círculo
    # (240dp sobre 288dp), então a pena precisa caber inteira nele.
    splash = out / 'splash.svg'
    splash.write_text(artboard(512, 512, path_tag(MAIN, fit(512, 512, 0.36))))
    rsvg(splash, ROOT / 'mobile/app/src/main/res/drawable-nodpi/valky_mark.png', 512)

    shutil.rmtree(out, ignore_errors=True)
    print('ativos da marca gerados')


if __name__ == '__main__':
    main()
