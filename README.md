# Lernkarten

Karteikarten-App im Stil von Anki als einzelne HTML-Datei, gedacht fürs iPad.
Wiederholungen werden mit FSRS geplant. Bilder werden unterstützt, Karten lassen sich als CSV oder ZIP importieren, und die App funktioniert offline.

Karten und Lernstand liegen lokal auf dem Gerät. In diesem Repository liegt nur die App.

**Mehrere Geräte (optional):** Unter Einstellungen → Geräte-Abgleich lässt sich ein eigenes privates GitHub-Repository verbinden.
Nötig ist ein Fine-grained Token nur für dieses Repository mit „Contents: Read and write“. Er wird nur auf dem Gerät gespeichert.
Pro Karte zählt die letzte Bewertung, die Tagesstatistik der Geräte wird addiert.

**Tests:** `node --test tests/*.test.mjs`

**Installation auf dem iPad:** Seite in Safari öffnen → Teilen → „Zum Home-Bildschirm“.
