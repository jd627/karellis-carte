# Carte Karellis

Application locale : orthophoto 10 cm des Karellis (21/10/2016, Lambert 93), coordonnées et altitude au clic,
mesures de distances et de surfaces.

## Lancer

```bash
node serveur.js
```

Puis ouvrir http://localhost:8140 (le serveur n'écoute que sur la machine locale). Aucune dépendance à installer.

## Installation sous Windows

`CarteKarellis-Setup.exe` installe l'application pour l'utilisateur courant (dossier `%LOCALAPPDATA%\CarteKarellis`, sans droits
d'administrateur) avec son propre `node.exe`, un raccourci dans le menu Démarrer et sur le bureau, et une entrée de désinstallation.
Les données (photo en tuiles, relief, pistes et chemins) viennent du fichier `CarteKarellis-donnees.zip` posé dans le même dossier que l'installateur.
L'application tourne ensuite dans la zone de notification (clic droit : Ouvrir la carte / Quitter).

Construire l'installateur (depuis WSL, copie git validée et poussée) :

```bash
python3 outils/installateur/construire.py --donnees
```

## Mise à jour

Bouton **Mise à jour** en bas à droite : compare la version installée à la dernière version du dépôt GitHub `jd627/karellis-carte`
(qui doit être public), la télécharge et relance l'application. Seul le programme est remplacé : les données, les mesures, notes,
dessins et calques sont conservés. Une copie de développement (dépôt git) se met à jour par `git pull`.

## Utilisation

- **Coordonnées** (touche C) : un clic affiche X/Y Lambert 93, latitude/longitude WGS84 et l'altitude IGN69.
- **Distance** (touche D) : cliquer les points, double-clic ou Entrée pour terminer.
- **Surface** (touche S) : cliquer les sommets, double-clic ou Entrée pour fermer le contour.
- Échap annule le tracé en cours, Retour arrière retire le dernier point.
- **Profil en long** (bouton sur chaque distance) : courbe altitude / distance le long du tracé ; le survol du
  graphique donne distance, altitude et pente locale, et montre le point correspondant sur la carte.
- **Plan des altitudes** (bouton sur chaque surface) : tranches d'altitude colorées et courbes de niveau cotées,
  posées sur la carte, avec la surface de chaque tranche ; équidistance et opacité réglables.
- **Rotation de la carte** : clic droit + glisser, boutons ⟲ ⟳ sous le zoom, deux doigts sur écran tactile ; la boussole
  (ou la touche N) remet le nord en haut. Extension `leaflet-rotate` (licence GPL-3.0) dans `public/vendor/`.
- **Ombres** (touche O) : ombres portées par le relief pour une date et une heure (heure légale française), sur la
  carte et dans la vue 3D ; « ▶ Journée » fait défiler la journée. Calcul sur le MNT seul (pas d'arbres ni de
  bâtiments, pas de montagnes hors du domaine).
- Les outils Coordonnées, Distance et Surface s'utilisent aussi dans la vue 3D (un clic sans glisser) ; les mesures
  sont communes à la carte et à la 3D, où elles sont dessinées sur le relief.
- **Vue 3D** (touche V) : relief de la zone visible à l'écran, habillé de l'ortho. Glisser pour déplacer, clic droit (ou
  Ctrl + glisser) pour pivoter et incliner, molette pour zoomer sur le pointeur, double-clic pour recentrer ; boussole
  et boutons à droite, flèches / Q E / + − au clavier ; curseur « Relief × » pour accentuer les pentes. Zoomer sur la carte avant
  d'ouvrir la vue donne un relief plus détaillé.
  En approchant du bord, la zone voisine est chargée automatiquement (même taille, vue conservée) : on parcourt tout le
  domaine sans revenir à la carte. Dézoomer la carte avant d'ouvrir la vue donne une zone plus grande.
  Rendu : relief jusqu'à 1 000 points de côté (maille de 1 m quand la zone fait moins d'1 km), ciel et brume légère,
  socle sous le bord de la zone, et « Ombrage du relief » (case à cocher) qui éclaircit les versants tournés vers la
  lumière — vers le soleil choisi quand les ombres sont affichées. Plus la zone ouverte est petite, plus l'image est nette.
  Les immeubles et les maisons sont dessinés en volume (case « Bâtiments ») avec leur forme réelle : contour, hauteurs,
  gradins et pentes de toit viennent du relevé LiDAR HD de l'IGN (mailles de 50 cm, Licence Ouverte Etalab), téléchargé une
  fois puis gardé dans `donnees/batiments-lidar.bin` (supprimer ce fichier pour le retélécharger). Toits habillés de la photo
  aérienne, façades en bardage bois avec fenêtres (texture dessinée, la même pour tous les bâtiments). Les bâtiments
  portent leur ombre sur le terrain dans le panneau « Ombres », sur la carte comme en 3D.
  Un bâtiment peut avoir sa propre façade (liste `STYLES` de `public/vue3d.js` : le Kocoon est en bois blond avec attique gris, Arc-en-Ciel en panneaux gris clair, le Forum en bardage rouge à larges baies, le bâtiment des remontées mécaniques vitré).
  Les aménagements plus récents que la photo sont dessinés par-dessus, sur la carte comme en 3D (`public/amenagements.js` :
  la piscine Aquarellis, en chantier sur l'orthophoto de 2025, avec sa plage et ses deux bassins, positions approchées).
  Les toits sont lissés sans effacer les décrochements, davantage sur le toit en vague du Forum (zone `TOITS_COURBES` de
  `public/vue3d.js`). Les ponts et passerelles viennent d'OpenStreetMap (`donnees/ponts.json`, téléchargé une fois) : tablier
  tendu entre les deux appuis, garde-corps, et toit pour les passerelles piétonnes. Sans ce relevé, blocs à hauteur unique d'après la BD TOPO (`donnees/batiments.json`).

Les distances et surfaces « horizontales » sont calculées en plan dans le Lambert 93 (comme sur un plan de géomètre).
Les valeurs « suivant le terrain » tiennent compte du relief grâce au MNT 1 m.

### Mesures enregistrées, notes et exports

- Les mesures, les notes et les calques importés sont enregistrés automatiquement dans `donnees/projet.json` et reviennent à l'ouverture.
- ✎ sur une fiche renomme la mesure. L'outil **Note** pose une étiquette de texte sur la carte.
- En bas de l'onglet « Mesures » : export **CSV** (tableur), **KML** (Google Earth), **DXF** (AutoCAD, Lambert 93 avec altitudes) et **GeoJSON** (QGIS).

### Onglet « Calques »

- **Analyse du relief**, recalculée pour la zone affichée et reprise dans la vue 3D :
  pentes par classes, courbes de niveau (équidistance adaptée au zoom), durée d'ensoleillement sur une journée,
  énergie solaire (chaque instant pondéré par le cosinus de l'angle entre les rayons et le terrain, en « heures équivalentes plein soleil »),
  puissance solaire instantanée (coefficient 0 à 1 à l'heure du panneau « Ombres »), visibilité depuis un point (outil **Visibilité**, hauteur d'observateur réglable).
  La date vient du panneau « Ombres ». Calculs sur le relief seul : ni arbres, ni bâtiments, ni montagnes hors du MNT.
- **Calques métier** : import de fichiers SHP (avec .prj/.dbf), DXF, KML, GPX, GeoJSON ; Lambert 93, CC45, CC46 ou WGS84 reconnus automatiquement.
  Chaque calque peut être masqué, recentré ou supprimé, et il est drapé sur le relief dans la vue 3D.

### Terrassement : volumes de déblai et de remblai

- Sur un tracé **Distance** : bouton « Projet de piste : déblai / remblai ». Le tracé est l'axe de la piste ; on règle la largeur,
  les talus (mètres horizontaux pour 1 m de hauteur), le foisonnement et l'altitude du projet à chaque sommet (pente régulière entre deux sommets).
- Sur un tracé **Surface** : bouton « Plateforme : déblai / remblai » (plateforme horizontale à l'altitude choisie).
- « Équilibrer » monte ou descend tout le projet pour que les déblais foisonnés compensent les remblais.
- Résultats : déblai en place et foisonné, remblai, excédent ou déficit, hauteurs maximales, emprise avec talus.
  La carte montre les déblais en rouge et les remblais en bleu, aussi dans la vue 3D.
- Calcul par mailles de 1 m sur le MNT 2024 (`/api/terrassement`). Estimation d'avant-projet : pas de dévers, pas de décapage, talus limités à 80 m.

### Dessin et carte IGN

- Outil **Dessin** : ligne, polygone ou main levée, couleur et épaisseur au choix. Les dessins sont enregistrés et exportés (KML, DXF, GeoJSON).
- Onglet « Calques » → **Carte IGN** : Plan IGN et/ou parcelles cadastrales par-dessus la photo, avec réglage d'opacité.
  Seule fonction qui demande internet (service WMS `data.geopf.fr`, données ouvertes IGN).

### Plan des pistes

Onglet « Calques » → **Plan des pistes** : pistes (couleur de leur difficulté) et remontées mécaniques, avec leurs noms, en 2D et en 3D.
Tracés issus d'OpenStreetMap (© les contributeurs d'OpenStreetMap, licence ODbL), enregistrés dans `donnees/pistes.json` : ce n'est pas le plan officiel.
Le bloc **Routes et chemins** fonctionne de la même façon (routes, voies de desserte, pistes carrossables, sentiers ; fichier `donnees/chemins.json`).
Mise à jour : `node outils/pistes-osm.js` (demande internet).

### SIG : couches d'objets avec fiches

Onglet **SIG** : des couches de points, lignes ou surfaces dont on choisit le symbole, la couleur et les champs de la fiche
(texte, nombre, date, liste de choix, oui/non, texte long). Trois couches sont proposées au départ : Enneigeurs, Réseau neige, Lampadaires.

- « ＋ Ajouter » puis clic sur la carte (double-clic pour finir une ligne ou une surface) ; la fiche s'ouvre pour la saisie.
- En mode « Coordonnées », un clic sur un objet ouvre sa fiche, en 2D comme en vue 3D. « Déplacer » repositionne un point.
- « Modifier le tracé » (lignes et surfaces, carte 2D) : glisser les points, cliquer le milieu d'un segment pour ajouter un sommet, clic droit pour en supprimer un.
- Couleur selon la valeur d'un champ à liste (par exemple l'état), étiquette sur la carte, légende reprise à l'impression.
- **Photos géolocalisées** : glisser des photos sur la carte (ou « Ajouter des photos… ») ; la position GPS enregistrée par le téléphone
  place le point, dans la couche « Photos ». Sans position, la photo est posée au centre de la carte, à déplacer.
- Chaque fiche accepte des photos, des documents et des liens (page web, ou fichier/dossier du poste ou du réseau, ouvert par Windows).
- Recherche dans toutes les fiches, tableau triable et filtrable par couche, export CSV et GeoJSON, import GeoJSON.
- Données : `donnees/sig.json` et `donnees/sig-fichiers/` (à inclure dans les sauvegardes ; jamais touchées par une mise à jour).

### Impression

**Imprimer** ouvre une mise en page A4/A3 à l'échelle choisie (1:250 à 1:25 000) avec cartouche : titre, échelle, flèche nord, légende de l'analyse active.
Dans la fenêtre d'impression du navigateur, choisir marges « Aucune » et échelle 100 % ; « Enregistrer au format PDF » donne un PDF.

## Données (dossier `donnees/`, régénérable)

Source : le dossier des orthophotos et du MNT de la station (non diffusé)

- `donnees/tuiles/{z}/{x}/{y}.jpg` : pyramide de tuiles de l'ECW (zoom 8 = 10 cm/pixel, origine en haut à gauche
  X = 964 874, Y = 6 464 872). Produite par `outils/EcwTiler.cs`, compilé sous Windows avec le `csc.exe` du
  .NET Framework (`/platform:x86 /r:System.Drawing.dll`) et exécuté à côté des DLL `NCSEcw*.dll` du greffon ECW
  d'IrfanView (`Plugins\Plugins32\Ecw`).
- Mise à jour 2025 : l'ortho drone de la « Petite_Zone » (village, X 966 525 à 967 172, Y 6 464 337 à 6 464 651) est
  incrustée dans la pyramide par `outils/EcwPatch.cs` (même compilation). Les tuiles 2016 remplacées sont conservées
  dans `donnees/tuiles-2016-zone-remplacee/`. Après toute régénération de tuiles, changer `ORTHO.version` dans
  `public/app.js` pour que le navigateur ne ressorte pas les anciennes de son cache.
- `donnees/mnt.bin` + `mnt.json` : MNT 1 m 2024 (ORTHO24/01_MNT-1m/1-ASC) assemblé par `node outils/construire-mnt.js`.

## Licences des bibliothèques embarquées

`public/vendor/` : Leaflet (BSD-2), Proj4js et Proj4Leaflet (MIT/BSD), three.js (MIT), leaflet-rotate (GPL-3.0).
