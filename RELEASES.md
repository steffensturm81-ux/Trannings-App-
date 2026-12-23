# Release checklist

For every release, update the version in index.html (header and Setup), add the newest entry to the collapsible version history, update release-notes.json with the latest version and changes, and use a new CACHE name in sw.js. Keep the storage key rb-plan-v1 and exercise IDs stable. Verify deployment and test the update on iPhone/Android. The online release notes show the currently published release, which may be newer than a waiting worker.

Keep training features visible independently of release notices. Put new optional modules in Setup → Zusatzmodule and provide a persistent discovery entry on Home where appropriate. Categorize release history into Training & Funktionen or Technik, Design & Datenschutz; keep technical/legal user-facing notes concise.

## V6.19 – Stability & Data Protection
- BUG-001: persistent Cardio draft; save date and inputs across reloads.
- BUG-002/003: validate backup shape, protect unreadable local data, escape imported report values, transactional storage replacement.
- BUG-004/009: consistent repetition-based volume; bounded strength input values.
- BUG-005: explicit day reset includes reports and durations.
- BUG-006/007: Cardio wake lock and stage announcements (foreground; browser limits apply).
- BUG-008/010: no calorie estimate without logged strength sets and individual mass; historical mass retained.
- Storage key and data.js unchanged. Device and offline deployment tests remain necessary.

## V6.22 – Technical protection
- Proprietary rights notice limited to actual rights; third-party and statutory rights remain intact.
- HTML noindex/nofollow and TDM reservation signal (TDMRep community report, not a crawler block or legal guarantee); no project-path robots.txt. OG metadata and manifest unchanged.
- Ignore local secrets, private backups, dependency caches and test output. Ignore rules are not retroactive. Keep confidential material out of all public branches and history.
- No changes to training logic, storage, exercise IDs or build process. Review rights provenance before wider distribution.

## V6.23 – Trainingsplanoptimierung (Kandidat, nicht veröffentlicht)
- Sportlich freigegeben am 21.12.2026 in Chat 02 – Trainingsplan & Übungen: Reihenfolge, Satzpausen, Oberkörper-Warm-up und Schnellkraft-Hinweise.
- Separate Anzeigeindizes; die Reihenfolge der ursprünglichen Arrays, Satz-/Wiederholungszahlen, Übungsauswahl und v2-Kennzeichnungen bleiben unverändert. `rb-plan-v1` bleibt unverändert; keine Migration.
- Unterkörper-Warm-up unverändert, keine PRO-Positionspläne.
- Regression: 30 Übungsidentitäten, 97 Arbeitssätze und 20 Warm-up-Einträge je Normalwoche, V6.22-Backup und PWA-Update, Statistiken/Historie/YAZIO, Deload, neue Satzpausen, Saison und Cardio prüfen. Keine Veröffentlichung ohne erfolgreiche Tests und ausdrückliche Freigabe.

## V7.0 – Season Performance System (Kandidat, nicht veröffentlicht)
- Freigegebenes Konzept: Off-Season unverändert 4 Einheiten/97 Arbeitssätze; Pre-Season 3/52; In-Season bis zu 2/28. Spielfreie, erholte Wochen können ausdrücklich 2 Hip-Thrust-Sätze ergänzen.
- Pro Woche Spieltag (offen, spielfrei, Samstag, Sonntag) und Mannschaftstraining speichern. Empfehlungen vermeiden Spiel-/Teamkonflikte im Pre-/In-Season-Profil; bei zu wenig freien Tagen Einheiten flexibel/optional. Off-Season bleibt der originale Split.
- Stabile Übungs- und Satzschlüssel inkl. v2-IDs; neue Session-/Warm-up-Namespaces nur für Pre-/In-Season. Alte begonnene Wochen behalten das Originalprofil. Begonnene neue Wochen behalten ihr Profil; Spielplanung kann in der aktuellen Woche angepasst werden, ohne Einträge zu löschen. Frühere Wochen nicht nachträglich umplanen.
- Vergleichbare Gewichtsvorschläge bei neuen Wiederholungszielen; bei abweichenden alten Leistungen wird der letzte Wert als Referenz angezeigt, nicht ungeprüft vorgeschlagen.
- Saisonabhängiger Deload, PWA-Cache und vollständige Backup-/Historie-/YAZIO-/Offline-Regression. Keine PRO-Positionspläne. Keine Veröffentlichung ohne erfolgreiche Tests und ausdrückliche Freigabe.

## V7.01 – Korrektur der Wochenplanung (Testkandidat)
- Nutzerbefund: Off-Season-Tage blieben trotz Mannschaftstraining-Auswahl unverändert. Ursache: fester Kalender in V7.0.
- Vier Workouts/97 Arbeitssätze und ursprüngliche Speicher-IDs bleiben unverändert; nur Wochentagsanzeige und Empfehlungen werden neu berechnet. Konfliktfreie Standardtermine bleiben bevorzugt; bei unzureichend freien Tagen flexible/auslassbare Einheiten.
- Additiver Kalender-Snapshot in bestehenden Wochenplänen bewahrt frühere Empfehlungen; ältere Off-Season-Wochen ohne Snapshot behalten ihren ursprünglichen Split. Keine Änderung des Storage-Keys.
- Keine automatische Veröffentlichung; Regression und ausdrückliche Freigabe erforderlich.

## V7.02 – Get Started (Testkandidat)
- Einstieg deutlich gekürzt; aktuelle Saisonprofile und flexible Wochenplanung einschließlich Mannschaftstraining und Spieltag (offen, spielfrei, Samstag, Sonntag) erklärt. Veraltete feste Wochentage und Gewichtsvorgabe entfernt.
- Kurzhinweise zu Cardio, Installation/Offline und Backup erhalten. Keine Änderung der Trainingslogik, UI-Navigation, Speicher-IDs oder Übungsdaten.
- Versionshistorie, Release Notes und App-Shell-Cache angepasst. Regression: Get-Started-Anzeige und Navigation sowie bestehende PWA-/Trainingsdaten-Tests. Keine Veröffentlichung ohne erfolgreiche Tests und ausdrückliche Freigabe.
