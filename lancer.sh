#!/bin/bash
# Lance la carte Karellis (serveur local + navigateur). Utilisé par le raccourci du bureau Windows.
cd "$(dirname "$0")" || exit 1
URL=http://localhost:8140
ouvrir() { /mnt/c/Windows/explorer.exe "$URL" >/dev/null 2>&1; }

if curl -s -o /dev/null --max-time 2 "$URL"; then ouvrir; exit 0; fi     # déjà lancé : on ouvre seulement le navigateur

(for i in $(seq 1 50); do curl -s -o /dev/null "$URL" && break; sleep 0.2; done; ouvrir) &
echo "Carte Karellis en service sur $URL — fermer cette fenêtre arrête l'application."
# le serveur sort avec le code 75 après une mise à jour : on le relance
while true; do node serveur.js; [ $? -eq 75 ] || break; done
