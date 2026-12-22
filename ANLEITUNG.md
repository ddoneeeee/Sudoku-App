# Sudoku-Check aufs iPhone bringen

Die App ist eine Web-App. Sie muss einmal ins Internet (gratis über GitHub Pages),
danach legst du sie auf den Home-Bildschirm. Ab dann startet sie wie eine normale App,
läuft offline und verfällt nie.

## 1. Online stellen (einmalig, ca. 5 Minuten, am MacBook)

1. Auf https://github.com ein kostenloses Konto anlegen (falls noch keins da ist).
2. Rechts oben auf **+** → **New repository**.
   Name: `sudoku-check`, auf **Public** lassen, **Create repository**.
3. Auf der neuen Seite auf **uploading an existing file** klicken.
4. Den entpackten Ordner öffnen, **alle Dateien darin** markieren (nicht den Ordner selbst)
   und ins Browserfenster ziehen. Unten auf **Commit changes**.
5. Oben auf **Settings** → links **Pages**.
   Bei *Branch* `main` und `/ (root)` wählen → **Save**.
6. Nach 1–2 Minuten steht oben die Adresse, z. B.
   `https://DEINNAME.github.io/sudoku-check/`

## 2. Aufs iPhone (einmalig)

1. Die Adresse am iPhone in **Safari** öffnen.
2. Unten auf **Teilen** (Quadrat mit Pfeil) → **Zum Home-Bildschirm** → **Hinzufügen**.
3. Fertig: Das Icon mit dem Raster und dem grünen Haken liegt jetzt am Home-Bildschirm.

Öffne die App einmal mit Internet, damit alles für offline gespeichert wird.

## Benutzen

- **Foto aufnehmen** öffnet die Kamera. Ein oder zwei Sudokus aufs Foto, alle vier Ecken sichtbar.
- Gedruckte Zahlen erscheinen schwarz, deine blau. Falsche Zahlen werden rot.
- Gelb umrandet = unsicher gelesen. Antippen und richtige Zahl eintippen:
  Die App merkt sich das und liest deine Handschrift beim nächsten Mal besser.
- Wurde eine gedruckte Zahl als Handschrift erkannt (oder umgekehrt):
  **„Vorgaben falsch erkannt?“** antippen, dann die betroffenen Felder antippen.

## Updates

Wenn du später eine neue Version bekommst: die geänderten Dateien wieder bei GitHub
hochladen (gleiche Namen überschreiben). Die App holt sich das Update beim nächsten
Öffnen mit Internet.
