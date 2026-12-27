# Gleiches Geld, andere Reihenfolge

Zwei Berliner Bezirke wollen 406 öffentliche Gebäude sanieren. Was ändert sich, wenn man mit dem gleichen Geld nur die Reihenfolge tauscht? Interaktive Seite auf Deutsch und Englisch, ohne Bibliotheken, ohne Tracking.

**Ansehen:** `index.html` öffnen. Ein Server ist nicht nötig. Englisch: `index.html?lang=en`. Direkt zu einem Standort: `index.html?ort=ts-53#finder`.

| Datei | Inhalt |
|---|---|
| `data/raw/` | amtliche Dateien, unverändert (umbenannt) |
| `geocode.py` | holt Koordinaten, Schulnamen und Bezirksgrenzen vom Geoportal Berlin (braucht Internet) |
| `build_data.py` | liest `data/raw/`, prüft Kontrollsummen, schreibt `data/data.json`, `data/data.js` und `data/buildings.csv` |
| `model.js` | die ganze Rechnung, ohne Bezug zur Seite |
| `check.py` | rechnet die Hauptzahlen unabhängig nach |
| `texts.js`, `app.js`, `style.css` | Texte und Übersicht der zwölf Bezirke, Bedienung, Gestaltung |

Nachrechnen: `python3 build_data.py && python3 check.py` (nur Python 3, keine Pakete).

## Für einen anderen Bezirk oder eine andere Stadt
**Ohne Programmieren:** `data/vorlage.csv` ausfüllen und auf der Seite unter „Mit eigenen Daten rechnen“ laden. Nötig sind je Gebäude Adresse, Name, Zeitraum, Einsparung und Gesamtkosten. Die Datei bleibt im Browser.

**Dauerhaft auf der Karte:** in `build_data.py` eine Lesefunktion wie `lichtenberg()` ergänzen, dann `geocode.py` und `build_data.py` ausführen.

Die Rechnung lässt sich auch allein nutzen:

```js
const district = PlanModel.fromCSV(text);
const result = PlanModel.run(district, { order: "value", together: true });
```

## Daten
| Datensatz | Herausgeber | Lizenz |
|---|---|---|
| [Energetischer Sanierungsfahrplan bezirklicher Gebäude](https://daten.berlin.de/ckanid/253576d2-cdac-48ac-8414-79d38bb946f3), 31.12.2024 | Bezirksamt Lichtenberg von Berlin | CC BY |
| [Energetischer Sanierungsfahrplan](https://daten.berlin.de/ckanid/5643a44c-36db-45cc-bec7-4a0cb6e86c27), 24.11.2022 | Bezirksamt Tempelhof-Schöneberg von Berlin | CC BY |
| [Energieverbrauchsübersicht der bezirklichen Abnahmestellen 2025](https://daten.berlin.de/ckanid/1aea95f5-954b-4994-8984-4df565ee5b19) | Bezirksamt Lichtenberg von Berlin | [dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0), Daten verändert (zusammengefasst) |
| [Energieverbrauchsbericht 2019 bis 2023](https://daten.berlin.de/ckanid/7326f6aa-e712-4b5f-a0e6-395e1a5506c7) | Bezirksamt Tempelhof-Schöneberg von Berlin | dl-de/zero-2-0 |
| [Schulen](https://daten.berlin.de/ckanid/1a7cca15-39c8-4f74-9c0a-af0efaa7f0c2), [Adressen Berlin](https://daten.berlin.de/ckanid/4d97c581-11b8-4230-9f13-5e58e0667a93), [ALKIS Bezirke](https://daten.berlin.de/ckanid/2859312a-1b3a-4202-b42e-660b5c9d5e35) | Geoportal Berlin | dl-de/zero-2-0 |

## Lizenz
Code: MIT. Texte und Grafiken: CC BY 4.0.
