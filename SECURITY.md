# Security Policy

La sicurezza di **Arion** (sia del framework open-core sia delle istanze private che lo ospitano) è una priorità assoluta. Questo documento descrive quali versioni ricevono aggiornamenti di sicurezza, come segnalare una vulnerabilità in modo responsabile e quali aree rientrano nell'ambito di sicurezza del progetto.

---

## 1. Versioni supportate

| Versione / Ramo  | Stato             | Note                                                     |
| ---------------- | ----------------- | -------------------------------------------------------- |
| `0.1.x` (`main`) | ✅ Supportata     | Riceve fix di sicurezza e aggiornamenti delle dipendenze |
| `< 0.1.0`        | ❌ Non supportata | Aggiornare all'ultima release su `main`                  |

---

## 2. Segnalazione di una vulnerabilità

**Non aprire mai una Issue pubblica né una Pull Request pubblica per segnalare una vulnerabilità di sicurezza.**

Per segnalare un problema di sicurezza in modo riservato, utilizza esclusivamente la funzione **Private Vulnerability Reporting** di GitHub su questo repository:

1. Vai alla scheda **Security** del repository.
2. Apri **Advisories** → **Report a vulnerability**.
3. Compila il modulo descrivendo il problema.

### Cosa includere nella segnalazione

Per accelerare l'analisi e la risoluzione, indica se possibile:

- **Area o file interessati** (es. migrazioni RLS, parsing ChordPro/PDF/MusicXML, endpoint serverless, autenticazione).
- **Passaggi dettagliati per riprodurre** il problema.
- **Impatto potenziale e gravità** stimata (es. bypass RLS, privilege escalation, XSS, leak di segreti).
- **Proof of Concept (PoC)** o payload minimo, se applicabile.
- **Eventuale mitigazione suggerita**.

### Processo e tempi di risposta

- **Presa in carico:** conferma di ricezione entro **5 giorni lavorativi**.
- **Analisi e verifica:** riproduzione del problema e valutazione dell'impatto sull'architettura multi-ruolo e RLS.
- **Risoluzione coordinata:** rilascio della patch (e relativo Advisory GitHub, se pertinente) prima di qualsiasi divulgazione pubblica.

---

## 3. Ambito di sicurezza (Scope)

### In scope

- **Database e Storage (`supabase/migrations/`):** policy Row Level Security (RLS), trigger invite-only (`allowed_emails`), prevenzione di auto-promozione di ruolo e protezioni anti-lockout dell'ultimo `admin`.
- **Autorizzazione applicativa (`src/domain/rbac/`):** coerenza dei permessi e controlli tramite `can()` / `<RequirePermission>`.
- **Parser e importatori client-side (`src/domain/chords/`):** gestione sicura e sanitizzazione di input ChordPro, `.docx`, `.pdf`, MusicXML (`.musicxml`/`.mxl`) e OCR contro XSS o injection.
- **Endpoint serverless (`api/keepalive.ts`):** autenticazione `CRON_SECRET`, uso corretto delle chiavi server-side e assenza di leak nei log o nelle risposte HTTP.
- **Esposizione di segreti lato client:** prevenzione dell'inclusione accidentale di chiavi private nel bundle Vite.
- **Supply chain:** dipendenze `npm` (`package.json`, `package-lock.json`) e workflow GitHub Actions (`.github/workflows/`).

### Out of scope

- **Errori di configurazione delle singole istanze deployate:** ad esempio esposizione volontaria o accidentale di `SUPABASE_SECRET_KEY` / `SUPABASE_SERVICE_ROLE_KEY` con prefisso `VITE_`, disattivazione manuale delle policy RLS o credenziali SMTP deboli.
- **Disservizi o vulnerabilità di provider esterni** (Supabase, Vercel, Cloudflare, Netlify) non imputabili al codice di Arion.
- **Dati dimostrativi locali:** account e dati fittizi in `supabase/seed.sql` (`@arion.local`), destinati esclusivamente allo sviluppo locale e mai all'ambiente di produzione.

---

## 4. Buone pratiche per gli amministratori di istanza

Chi installa e gestisce un'istanza privata di Arion dovrebbe seguire sempre queste regole:

1. **Segreti solo lato server:** mantieni `SUPABASE_SECRET_KEY` e `CRON_SECRET` esclusivamente nelle variabili d'ambiente server-side dell'hosting (es. Vercel), **mai** con prefisso `VITE_` né committate in file `.env.local`.
2. **Niente seed di sviluppo in produzione:** non eseguire mai `supabase/seed.sql` su un database di produzione.
3. **Migrazioni e RLS intatte:** applica tutte le migrazioni in `supabase/migrations/` in ordine cronologico e verifica che la Row Level Security resti attiva su tutte le tabelle dello schema `public` e sui bucket Storage.
4. **Aggiornamenti regolari:** mantieni il fork o l'istanza allineata agli aggiornamenti di sicurezza rilasciati tramite Dependabot su `main`.
