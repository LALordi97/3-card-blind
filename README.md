# 3-Card Blind

Rundenverwaltung und Regeln für das Magic-Format 3-Card Blind (3CB): Decks geheim versiegeln, gemeinsam aufdecken, Ergebnisse eintragen, Karten bannen.

Die Seite ist eine Datei (`index.html`) plus `peerjs.min.js` und `solver.js`, ohne Build-Schritt und ohne eigenen Server. Der Spielstand liegt im Browser.

## Online stellen

Unter **Settings > Pages** den Branch `main` und den Ordner `/ (root)` wählen. Danach läuft die Seite unter `https://<benutzername>.github.io/<repository>/`.

## Online spielen

Eine Person eröffnet einen Raum und verschickt den Link. Alle geben ihr Deck am eigenen Gerät ein. Die Browser verbinden sich per [PeerJS](https://peerjs.com) direkt mit der Person, die den Raum eröffnet hat; ihre Seite muss offen bleiben. Karten gehen erst beim Aufdecken an die anderen.

`peerjs.min.js` ist PeerJS 1.5.4 (MIT-Lizenz), unverändert.

## Spiele ausrechnen

`solver.js` übersetzt die Kartentexte von Scryfall in ein Regelmodell, baut alle erreichbaren Spielstände auf und bestimmt rückwärts, wer den Sieg erzwingen kann. Kann es niemand, ist es ein Remis. Karten mit nicht verstandenem Text werden gemeldet und nicht berechnet.

Vereinfachungen: Wer etwas wirkt, gibt danach die Priorität ab. Gleichwertige Zeitpunkte für Spontanzauber sind zusammengefasst. Lebenspunkte sind bei 40 gedeckelt. Pro Spiel gibt es eine Zeitgrenze von 60 Sekunden.

Inoffizielles Fanprojekt, nicht mit Wizards of the Coast verbunden.
