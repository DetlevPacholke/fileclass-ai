# Sicherheitslücken melden

Bitte **kein** öffentliches Issue anlegen. Nutzen Sie auf GitHub den Reiter **Security** und dort **Report a vulnerability**.
Die Meldung ist dann nur für die Betreuer sichtbar.

Hilfreich sind Version, Betriebssystem, Schritte zum Nachstellen und eine **selbst erzeugte** Beispieldatei. Schicken Sie keine echten Dokumente oder Bestandslisten.

## Was als Lücke zählt

- Zugriff ohne Anmeldung oder über die eigene Rolle hinaus
- Zugriff einer fremden Webseite auf den Dienst
- Scannen oder Auflisten außerhalb der mit `FILECLASS_ROOTS` freigegebenen Ordner
- Codeausführung oder Absturz des Dienstes durch eine präparierte Datei
- Übertragung von Dateiinhalten ohne Freigabe, an eine andere als die freigegebene Adresse oder entgegen der Sperre für „Streng vertraulich“
- Offenlegung des API-Schlüssels

Bekannte Grenzen stehen in [docs/TECHNIK.md](docs/TECHNIK.md).

## Unterstützte Versionen

Korrekturen gibt es nur für die neueste Version. Das Projekt wird ohne zugesagte Reaktionszeit betreut.

---

**English:** Please do not open a public issue. Use **Security → Report a vulnerability** on GitHub. Only attach files you created yourself, never real documents.
