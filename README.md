# FileClassAI

FileClassAI erfasst vorhandene Dateibestände, stuft sie nach festen Regeln ein und lässt zusätzlich eine **selbst gewählte KI** die Inhalte lesen.
Die KI schätzt den Schutzbedarf jeder Datei. Ihr Vorschlag steht immer getrennt und violett gekennzeichnet neben der Klassifizierung und ändert sie nicht von selbst.

*English summary below.*

![Übersicht mit getrenntem Bereich für die KI-Einschätzung](docs/bilder/uebersicht.jpg)

![Einzelheiten einer Datei mit KI-Einschätzung](docs/bilder/einschaetzung.jpg)

*Alle Dateien in den Bildern sind frei erfunden. Die KI-Antworten stammen von einem nachgebauten Testdienst, sie sagen nichts über die Güte eines bestimmten Modells.*

## Was es kann

Alles aus FileClass:

- lokale Ordner, Netzwerkfreigaben und synchronisierte Cloud-Ordner scannen
- nach Vertraulichkeitslabel und einstellbaren Begriffen einstufen
- zu breite Windows-Rechte erkennen, Risikowert berechnen, Verlauf führen
- Anmeldung mit den Rollen Leser, Prüfer und Administrator

Dazu die KI-Einschätzung:

- **Schutzbedarf** normal, hoch oder sehr hoch in Anlehnung an den BSI-Grundschutz, dazu vorgeschlagene Vertraulichkeitsstufe, Begründung, Datenarten und Sicherheit der Aussage
- **Eigene KI** mit eigenem API-Schlüssel: Anthropic oder jeder Dienst mit OpenAI-kompatibler Schnittstelle, auch lokal mit Ollama oder LM Studio
- **Dateitypen:** DOCX, XLSX, PPTX, PDF mit Textebene, Text-, CSV- und Quelltextdateien
- **Berichte** in HTML, PDF und CSV mit eigenem KI-Abschnitt und einer Liste der Abweichungen
- **Übernehmen** eines Vorschlags nur durch Prüfer oder Administratoren, mit Vermerk im Verlauf

## Starten

Voraussetzung ist [Node.js](https://nodejs.org) ab Version 22.13.

Unter Windows genügt ein Doppelklick auf `start.bat`. Sonst:

```powershell
npm ci --ignore-scripts
npm run build
npm start
```

Danach <http://127.0.0.1:8791> öffnen und mit dem angezeigten Einrichtungscode den ersten Administrator anlegen.

Zum Ausprobieren erzeugt dieser Befehl einen erfundenen Bestand:

```powershell
npm run beispiel -- C:\Beispielbestand
```

## KI einrichten

1. Quelle scannen, dann den Bereich **KI-Prüfung** öffnen.
2. Vorlage wählen, Modell eintragen, API-Schlüssel hinterlegen. Eine KI auf dem eigenen Rechner braucht meist keinen Schlüssel.
3. Datenschutz-Einstellungen prüfen und die Übertragung für genau diese Adresse freigeben.
4. Speichern und **Gespeicherte Verbindung testen**. Dabei geht nur ein erfundener Speiseplan hinaus.
5. **Prüfung starten**. Vorher zeigt die Seite Anzahl, Ziel und Modell.

Vorgabe ist `claude-opus-5-6`. Für große Bestände gibt es günstigere Modelle, zum Beispiel `claude-sonnet-5-6` oder `claude-haiku-5-5`. Testen Sie die Güte zuerst an eigenen Beispielen.
Die Kosten entstehen direkt beim Anbieter. „Dateien je Lauf“ und „Zeichen je Datei“ begrenzen sie.

## Datenschutz

- Ohne ausdrückliche Freigabe verlässt kein Inhalt den Rechner.
- Dateien der Stufe „Streng vertraulich“ gehen in der Vorgabe an keinen fremden Anbieter.
- IBAN, E-Mail-Adressen, Kartennummern und erkennbare Zugangsdaten werden vorher ersetzt. **Namen, Anschriften und Freitext bleiben im Text.** Das ist keine Anonymisierung.
- Der Schlüssel wird unter Windows verschlüsselt gespeichert, nie angezeigt und nur an die Adresse gesendet, für die er eingegeben wurde.

Bei personenbezogenen Daten sind Rechtsgrundlage und Vertrag zur Auftragsverarbeitung vorab zu klären. Mehr in [docs/DATENSCHUTZ.md](docs/DATENSCHUTZ.md).

## Grenzen

- Die Einschätzung kann falsch sein. Sie ersetzt keine Schutzbedarfsfeststellung.
- Gescannte Dokumente ohne Textebene und Bilder werden nicht gelesen, es gibt keine Texterkennung.
- Lange Dokumente werden gekürzt übertragen. Das Ergebnis trägt dann einen Hinweis.
- Ein Dokument kann Anweisungen an die KI enthalten. FileClassAI trennt und meldet sie, ausschließen lässt sich eine Beeinflussung nicht.
- Windows-Rechte sind nur unter Windows auswertbar.

Technische Einzelheiten stehen in [docs/TECHNIK.md](docs/TECHNIK.md).

## English summary

FileClassAI inventories file shares, classifies files by configurable rules and sensitivity labels, and lets an AI provider of your choice read the contents and suggest a protection level.
AI output is always shown separately and never overrides the rule-based classification. Bring your own API key (Anthropic or any OpenAI-compatible endpoint, including local Ollama or LM Studio).
Nothing is sent before an administrator approves the target address. Masking covers IBANs, e-mail addresses, card numbers and recognizable credentials, not names or free text. The user interface is in German.

## Lizenz

Apache License 2.0, Copyright 2026 Detlev Pacholke. Siehe [LICENSE](LICENSE) und [NOTICE](NOTICE).
Das Projekt entstand mit Unterstützung von KI-Werkzeugen. Es steht in keiner Verbindung zu den genannten KI-Anbietern.
