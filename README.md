# Vicini di Banco

Web app (installabile sul telefono) per le famiglie della stessa scuola:

- **Chi è al parco** — "sono al parco della Rotonda fino alle 18", visibile solo nella propria scuola, sparisce da solo.
- **Bacheca** — prestiti, richieste e regali (seggiolini, lettini, grembiuli, libri), visibili alla classe, alla scuola o a tutta la città.
- **Iscrizione su invito** — codice della classe + link di invito di un genitore già iscritto.
- **Segnalazioni** — dopo 3 segnalazioni da persone diverse l'account viene sospeso in attesa di controllo.

Tecnologie: HTML, CSS e JavaScript semplici (nessun framework) + [Supabase](https://supabase.com) per accesso e database.

## Struttura

```text
vicini-di-banco/
├── index.html              # la pagina unica dell'app
├── css/style.css           # stile "quaderno"
├── js/app.js               # schermate e logica
├── js/config.js            # indirizzo e chiave pubblica di Supabase
├── manifest.webmanifest    # rende l'app installabile
├── sw.js                   # service worker (cornice offline)
├── icons/                  # icone dell'app
└── supabase/
    ├── schema.sql          # tabelle e regole di sicurezza
    └── primi-passi.sql     # prima scuola, classi e inviti
```

## Messa in funzione (una volta sola)

### 1. Database
In Supabase: **SQL Editor → New query**, incolla tutto `supabase/schema.sql` e premi **Run**.
Poi fai lo stesso con `supabase/primi-passi.sql`, dopo aver cambiato nomi e codici delle classi.
Il risultato del punto 3 mostra i **codici invito** di partenza.

### 2. Email con il codice di accesso
In Supabase: **Authentication → Emails → Templates → Magic Link**. Sostituisci il testo con:

```html
<h2>Il tuo codice per Vicini di Banco</h2>
<p>Inserisci questo codice nell'app: <strong>{{ .Token }}</strong></p>
<p>Oppure <a href="{{ .ConfirmationURL }}">tocca qui per entrare</a>.</p>
```

Così l'app funziona anche quando è installata sul telefono (il codice si copia, il link aprirebbe il browser).

> Il servizio email di prova di Supabase manda poche email all'ora. Per la prova con più famiglie
> conviene collegare un servizio email (es. Resend, gratuito fino a 3.000 email al mese) in
> **Authentication → Emails → SMTP Settings**.

### 3. Indirizzo dell'app
Quando l'app è online (vedi sotto), in **Authentication → URL Configuration** metti l'indirizzo
dell'app in **Site URL** e aggiungilo anche in **Redirect URLs**.

### 4. Metterla online
Il modo più semplice con un repository privato è **Netlify** o **Vercel** (gratis):
collegali a questo repository, nessun comando di build, cartella da pubblicare: la principale (`/`).
Ogni push su `main` aggiorna l'app da sola.

### 5. Primo accesso
1. Apri l'app, inserisci la tua email e il codice ricevuto.
2. Iscriviti con il codice della classe e uno dei codici invito di partenza.
3. In Supabase lancia la riga del punto 4 di `primi-passi.sql` per diventare amministratore.
4. Dal **Profilo** crea i link di invito per gli altri genitori.

## Provarla sul computer

Serve un piccolo server locale (aprire il file con doppio click non basta per i moduli JavaScript):

```bash
npx serve .
```

poi apri l'indirizzo che compare (es. `http://localhost:3000`) e aggiungilo alle **Redirect URLs** di Supabase.

## Prossimi passi

- Notifiche sul telefono (a scelta di ognuno: parco della mia scuola, regali, prestiti in città).
- Cerchia fidata e banca del tempo (prima solo per favori senza bambini).
- Pannello per i referenti di ogni scuola.
- Informativa privacy prima della prova con le famiglie.
