# 3-Card Blind

Rundenverwaltung und Regeln für das Magic-Format 3-Card Blind (3CB): Decks geheim versiegeln, gemeinsam aufdecken, Ergebnisse eintragen, Karten bannen.

Die Seite ist eine Datei (`index.html`) plus `peerjs.min.js`, ohne Build-Schritt und ohne eigenen Server. Der Spielstand liegt im Browser.

## Online stellen

Unter **Settings > Pages** den Branch `main` und den Ordner `/ (root)` wählen. Danach läuft die Seite unter `https://<benutzername>.github.io/<repository>/`.

## Online spielen

Eine Person eröffnet einen Raum und verschickt den Link. Alle geben ihr Deck am eigenen Gerät ein. Die Browser verbinden sich per [PeerJS](https://peerjs.com) direkt mit der Person, die den Raum eröffnet hat; ihre Seite muss offen bleiben. Karten gehen erst beim Aufdecken an die anderen.

`peerjs.min.js` ist PeerJS 1.5.4 (MIT-Lizenz), unverändert.

Inoffizielles Fanprojekt, nicht mit Wizards of the Coast verbunden.
