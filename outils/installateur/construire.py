#!/usr/bin/env python3
"""Construit l'installateur Windows dans dist/ (à lancer depuis WSL, sur une copie git propre et poussée) :
     dist/CarteKarellis-Setup.exe      programme + node.exe + lanceur
     dist/CarteKarellis-donnees.zip    photo en tuiles, relief, pistes et chemins (option --donnees)
   Utilise le compilateur C# de Windows (csc.exe du .NET Framework) et le node.exe installé sous Windows."""
import json, os, struct, subprocess, sys, zipfile, zlib

ICI = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.normpath(os.path.join(ICI, '..', '..'))
DIST = os.path.join(RACINE, 'dist')
CSC = '/mnt/c/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe'
NODE = '/mnt/c/Program Files/nodejs/node.exe'
git = lambda *a: subprocess.check_output(['git', '-C', RACINE] + list(a), text=True).strip()
win = lambda p: subprocess.check_output(['wslpath', '-w', p], text=True).strip()

def icone(chemin):
    """Petite icône (montagne enneigée sur fond bleu), écrite sans bibliothèque : un PNG 64x64 dans un .ico."""
    n, lignes = 64, []
    for y in range(n):
        ligne = bytearray([0])
        for x in range(n):
            coin = min(x, n - 1 - x) + min(y, n - 1 - y) < 6          # coins arrondis (approchés)
            r, g, b, a = 28, 110, 190, 0 if coin else 255
            for cx, sommet, demi in ((24, 14, 22), (43, 26, 16)):      # deux sommets
                if y >= sommet and abs(x - cx) <= (y - sommet) * demi / (54 - sommet) and y < 54:
                    neige = y < sommet + 9 + (abs(x - cx) % 5)
                    r, g, b = (245, 248, 252) if neige else (70, 84, 100)
            if y >= 54 and not coin: r, g, b = 47, 158, 68
            ligne += bytes((r, g, b, a))
        lignes.append(bytes(ligne))
    bloc = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    png = b'\x89PNG\r\n\x1a\n' + bloc(b'IHDR', struct.pack('>IIBBBBB', n, n, 8, 6, 0, 0, 0)) + bloc(b'IDAT', zlib.compress(b''.join(lignes), 9)) + bloc(b'IEND', b'')
    with open(chemin, 'wb') as f:
        f.write(struct.pack('<HHH', 0, 1, 1) + struct.pack('<BBBBHHII', n, n, 0, 0, 1, 32, len(png), 22) + png)

def csc(sortie, source, *plus):
    subprocess.check_call([CSC, '/nologo', '/target:winexe', '/platform:anycpu', '/optimize+', '/win32icon:' + win(os.path.join(DIST, 'carte.ico')),
        '/out:' + win(sortie), '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', '/r:Microsoft.CSharp.dll',
        '/r:System.IO.Compression.dll', '/r:System.IO.Compression.FileSystem.dll', *plus, win(source)])

def main():
    os.makedirs(DIST, exist_ok=True)
    if git('status', '--porcelain'): sys.exit('Des modifications ne sont pas validées : faire le commit (et le push) avant de construire.')
    sha = git('rev-parse', 'HEAD')
    if subprocess.run(['git', '-C', RACINE, 'branch', '-r', '--contains', sha], capture_output=True, text=True).stdout.strip() == '':
        print('Attention : ce commit n\'est pas poussé sur GitHub ; la version installée ne correspondra à aucune version en ligne.')
    fichiers = git('ls-files').split('\n')
    version = {'sha': sha, 'date': git('log', '-1', '--format=%cI'), 'message': git('log', '-1', '--format=%s'), 'fichiers': fichiers}
    icone(os.path.join(DIST, 'carte.ico'))
    lanceur = os.path.join(DIST, 'CarteKarellis.exe')
    csc(lanceur, os.path.join(ICI, 'Lanceur.cs'))
    appzip = os.path.join(DIST, 'app.zip')
    with zipfile.ZipFile(appzip, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        z.write(lanceur, 'CarteKarellis.exe'); z.write(NODE, 'node.exe')
        for f in fichiers: z.write(os.path.join(RACINE, f), 'app/' + f)
        z.writestr('app/version.json', json.dumps(version))
    setup = os.path.join(DIST, 'CarteKarellis-Setup.exe')
    csc(setup, os.path.join(ICI, 'Setup.cs'), '/resource:' + win(appzip) + ',app.zip')
    os.remove(appzip)
    print('%s : %.1f Mo (version %s)' % (setup, os.path.getsize(setup) / 1e6, sha[:7]))

    if '--donnees' in sys.argv:
        src = os.path.join(RACINE, 'donnees'); cible = os.path.join(DIST, 'CarteKarellis-donnees.zip'); n = 0
        with zipfile.ZipFile(cible, 'w', zipfile.ZIP_STORED) as z:          # les tuiles JPEG sont déjà compressées
            for nom in ('mnt.json', 'mnt.bin', 'pistes.json', 'chemins.json', 'batiments.json', 'batiments-lidar.bin', 'ponts.json'):
                if os.path.exists(os.path.join(src, nom)): z.write(os.path.join(src, nom), nom, zipfile.ZIP_DEFLATED)
            for d, _, fs in os.walk(os.path.join(src, 'tuiles')):
                for f in fs: p = os.path.join(d, f); z.write(p, os.path.relpath(p, src).replace(os.sep, '/')); n += 1
        print('%s : %.0f Mo (%d tuiles)' % (cible, os.path.getsize(cible) / 1e6, n))

main()
