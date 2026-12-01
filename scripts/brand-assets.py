#!/usr/bin/env python3
"""Gera os ativos da marca do Valkyris a partir dos arquivos oficiais.

Fontes (identidade aprovada):
  - scripts/brand/valkyris-logo.png   -> símbolo (câmera com asa), transparente;
  - scripts/brand/valkyris-icone.png  -> ícone com fundo escuro.

Daqui saem os PNGs da landing e do painel, o favicon, o apple-touch-icon, o
splash e os ícones do Android (adaptativo, monocromático e notificação).

Uso (precisa de Pillow):

    python3 scripts/brand-assets.py

Cores da identidade: violeta #B040F0, roxo fundo #401080, fundo do ícone
#090610 e lavanda #F7F2FC.
"""
import pathlib

from PIL import Image, ImageDraw

ROOT = pathlib.Path(__file__).resolve().parent.parent
LOGO = ROOT / 'scripts/brand/valkyris-logo.png'
ICON = ROOT / 'scripts/brand/valkyris-icone.png'

INK = '#090610'


def load(path):
    """Abre o PNG e corta a transparência em volta (a marca ocupa o miolo)."""
    image = Image.open(path).convert('RGBA')
    box = image.getbbox()
    return image.crop(box) if box else image


def fitted(image, width, height, scale):
    """Copia a marca centrada numa tela, preservando a proporção."""
    target_w = width * scale
    target_h = image.height * target_w / image.width
    if target_h > height * scale:
        target_h = height * scale
        target_w = image.width * target_h / image.height
    resized = image.resize((max(1, round(target_w)), max(1, round(target_h))), Image.LANCZOS)
    canvas = Image.new('RGBA', (width, height), (0, 0, 0, 0))
    canvas.alpha_composite(resized, ((width - resized.width) // 2, (height - resized.height) // 2))
    return canvas


def silhouette(image):
    """Versão branca chapada: o Android colore os ícones de notificação."""
    white = Image.new('RGBA', image.size, (255, 255, 255, 255))
    white.putalpha(image.getchannel('A'))
    return white


def save(image, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, optimize=True)


def main():
    logo = load(LOGO)
    icon = load(ICON)

    # Landing, painel e README usam o símbolo solto, transparente.
    big = fitted(logo, logo.width, logo.height, 1.0)
    save(big, ROOT / 'web/public/valky-mark.png')
    save(big, ROOT / 'web/viewer-public/valky-mark.png')

    # Favicon e Apple usam o ícone oficial (fundo escuro + câmera).
    save(fitted(icon, 512, 512, 1.0), ROOT / 'web/public/favicon.png')
    save(fitted(icon, 180, 180, 1.0), ROOT / 'web/public/apple-touch-icon.png')

    res = ROOT / 'mobile/app/src/main/res'

    # Símbolo dentro do app: transparente e na cor original.
    save(fitted(logo, 384, 384, 1.0), res / 'drawable-nodpi/valky_symbol.png')

    # Ícone adaptativo: fundo escuro oficial + câmera na área segura.
    save(fitted(logo, 432, 432, 0.64), res / 'drawable-nodpi/valky_launcher_foreground.png')
    save(fitted(silhouette(logo), 432, 432, 0.62), res / 'drawable-nodpi/valky_launcher_monochrome.png')
    (res / 'drawable/valky_launcher_background.xml').write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">\n'
        f'    <solid android:color="{INK}" />\n'
        '</shape>\n')

    # Notificação: silhueta branca, com folga pequena para a barra de status.
    save(fitted(silhouette(logo), 96, 96, 0.88), res / 'drawable-nodpi/ic_notification.png')

    # Splash: a marca precisa caber no círculo que o Android 12 desenha.
    save(fitted(logo, 512, 512, 0.66), res / 'drawable-nodpi/valky_mark.png')

    # Marcador do mapa: a câmera dentro de um círculo branco.
    marker = Image.new('RGBA', (324, 324), (0, 0, 0, 0))
    draw = ImageDraw.Draw(marker)
    draw.ellipse((12, 12, 312, 312), fill=(255, 255, 255, 255))
    logo_small = fitted(logo, 324, 324, 0.56)
    marker.alpha_composite(logo_small)
    save(marker, res / 'drawable-nodpi/valky_map_marker.png')

    for legacy in (
        'drawable/valky_symbol.xml',
        'drawable/valky_launcher_foreground.xml',
        'drawable/valky_launcher_monochrome.xml',
        'drawable/ic_notification.xml',
        'drawable/valky_map_marker.xml',
    ):
        (res / legacy).unlink(missing_ok=True)

    print('ativos da marca gerados')


if __name__ == '__main__':
    main()
