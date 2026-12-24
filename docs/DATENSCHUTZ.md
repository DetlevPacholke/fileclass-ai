# Datenschutz

## Was gespeichert wird

Name, Pfad, Größe, Zeitangaben, Eigentümer, Autor, Vertraulichkeitslabel, breite Rechte, Einstufung, auf Wunsch eine Prüfsumme, dazu Verlauf, Verwaltungsprotokoll und Benutzerkonten mit verschlüsselt abgelegtem Passwort (scrypt-Hash).
Dateinamen, Autoren und Eigentümer können personenbezogen sein. Der Datenordner ist deshalb wie die vertraulichsten erfassten Dateien zu schützen. Er ist nicht zusätzlich verschlüsselt.

Zu geprüften Dateien kommen Schutzbedarf, vorgeschlagene Stufe, Begründung, Datenarten, Hinweise, Modell und Tokenzahl hinzu. Die Begründung kann trotz gegenteiliger Anweisung an die KI Einzelheiten aus dem Dokument nennen.

Dateiinhalte werden nicht gespeichert. Bei Office-Dateien liest FileClassAI beim Scan nur Eigenschaften und Label, bei eingeschalteter Prüfsumme wird die Datei zum Berechnen gelesen.

## Was den Rechner verlässt

In der Vorgabe nichts. Es gibt keine Nutzungsstatistik und keine Suche nach Updates.
Nur wenn Azure AI Search eingerichtet ist und ein Administrator den Abgleich startet, gehen Name, Pfad, Dateityp, Einstufung, Autor, Risikowert und Änderungszeit an diesen Dienst.

## KI-Prüfung

Startet ein Administrator eine Prüfung, gehen **Dateiname und ausgelesener Text** an die freigegebene Adresse, bis zur eingestellten Zeichenzahl. Pfad, Eigentümer und Autorenangabe gehören nicht dazu.

- Die Freigabe gilt für genau eine Adresse und wird mit Name und Zeitpunkt festgehalten. Eine neue Adresse braucht eine neue Freigabe.
- Die Maskierung ersetzt IBAN, E-Mail-Adressen, Kartennummern und erkennbare Zugangsdaten. Namen, Anschriften, Gesundheitsangaben und Geschäftsgeheimnisse im Freitext bleiben lesbar. Auch die Maskierung kann etwas übersehen.
- „Streng vertraulich“ eingestufte Dateien gehen in der Vorgabe nur an eine KI auf dem eigenen Rechner. Das greift nur, wenn die Einstufung schon stimmt. Unklassifizierte Dateien werden übertragen.
- Als „eigener Rechner“ zählt die Adresse localhost. Ob ein dort laufendes Programm die Daten weiterreicht, kann FileClassAI nicht erkennen.

Wie lange der Anbieter Daten aufbewahrt und ob er sie weiter nutzt, regeln seine Bedingungen. Einzelne Modelle setzen eine Aufbewahrung voraus: Claude Opus 5.6 verlangt beim Anbieter 30 Tage (Stand Dezember 2026). Bitte vor dem Einsatz die aktuellen Bedingungen lesen.

Für personenbezogene Daten sind vorab mindestens Rechtsgrundlage, Vertrag zur Auftragsverarbeitung, Übermittlung in Drittländer, Beteiligung der Beschäftigtenvertretung und eine mögliche Datenschutz-Folgenabschätzung zu klären. Diese Hinweise sind keine Rechtsberatung.

## Berichte

Berichte enthalten vollständige Pfade und Namen. Bitte vor der Weitergabe prüfen.

## Aufbewahrung

Es gibt keine automatische Löschung. Der Verlauf zeigt 90 Tage, gespeichert bleibt er länger. Vollständig gelöscht wird durch Entfernen des Datenordners.
