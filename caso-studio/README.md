# Caso studio: Vicini di Banco

Vicini di Banco è una web app per **le famiglie di una stessa classe**: si prestano e si regalano le cose che servono ai bambini (seggiolini, lettini, grembiuli, libri) e ci si avvisa quando si va al parco.

È usata davvero da un gruppo di famiglie. Per questo ogni scelta è partita da una domanda: **è sicura per i bambini e per chi la usa?**

> Gli screenshot vengono da una copia di prova con **dati inventati**: nomi, sezione e luoghi non sono quelli reali.

**In breve**

| | |
|---|---|
| Cos'è | Web app installabile sul telefono (PWA), con notifiche |
| Tecnologie | HTML, CSS e JavaScript senza framework, Supabase (accesso, database, foto, notifiche) |
| Strumenti | Antigravity, Claude, Git e GitHub |
| Tempi | pubblicata il 4 dicembre 2026, migliorata nella settimana successiva |
| Chi la usa | un gruppo di famiglie di una sezione di scuola dell'infanzia |

| La bacheca |
|---|
| <img src="img/bacheca.jpg" width="260" alt="La bacheca con Chi è al parco e gli annunci colorati come post-it"> |

---

## 1. Da dove sono partita

Il primo prototipo si chiamava **SkillSwap Mamme**: una "banca del tempo" tra mamme dello stesso quartiere, con un saldo di ore da scambiare, richieste di aiuto e una bacheca.

Il prototipo mi ha aiutata a capire cosa serviva davvero, e da lì ho preso due decisioni:

- **più semplice**: niente saldo di ore da tenere in conto, solo le cose che servono tutti i giorni, cioè chiedere, prestare, regalare e sapere chi è al parco;
- **per tutte le famiglie**, non solo per le mamme: a prendere i bambini vengono anche papà, nonni e zii. Nell'app non si scrive mai solo "genitori" o "mamme", ma "famiglie".

| Prima: il prototipo | Dopo: Vicini di Banco |
|---|---|
| <img src="img/prototipo-skillswap.jpg" width="260" alt="Il prototipo SkillSwap Mamme, con la banca del tempo"> | <img src="img/bacheca.jpg" width="260" alt="Vicini di Banco, con bacheca e parco"> |

Il prototipo è ancora su GitHub, archiviato: [skillswap-mamme](https://github.com/lismen94-ui/skillswap-mamme).

---

## 2. Le decisioni

### Decisione 1: si entra solo su invito

**Il problema.** Un'app dove si parla di bambini, scuole e parchi non può essere aperta a chiunque trovi il link.

**La scelta.**

- Ci si iscrive solo con il **codice della classe** e il **link di invito** di una famiglia già iscritta.
- Le nuove scuole e classi non si aprono da sole: per ora l'apertura è spenta e la gestisco io.
- Quando entra una famiglia nuova, le altre della sezione possono dire **"Conosco"** oppure **"Non so chi è"**. Se due famiglie dicono "Non so chi è", l'account viene sospeso e mi arriva un avviso.
- Per entrare non serve una password: arriva un'email con un link e un **codice**. Il link da solo non bastava: sul telefono, con l'app installata, apre il browser invece dell'app. Con il codice si resta nell'app.

<img src="img/accesso.jpg" width="260" alt="La schermata Entra: niente password, arriva un'email">

---

### Decisione 2: "Chi è al parco" sparisce da solo

**Il problema.** Sapere che un'altra famiglia è al parco è utile, ma un luogo e un orario sono un'informazione delicata, se restano in giro.

**La scelta.**

- Si può dire "ci sono adesso" oppure "ci vado più tardi", **solo per oggi**.
- Chi pubblica sceglie chi lo vede: **solo la sezione** o **tutta la scuola**, mai tutta la città.
- All'ora di fine l'avviso **si cancella da solo** e non resta nessuno storico dei posti.

<img src="img/parco.jpg" width="260" alt="La schermata Sono al parco: dove, fino a che ora, chi lo vede">

---

### Decisione 3: niente foto di bambini

**Il problema.** Negli annunci servono le foto degli oggetti, ma in una foto scattata in casa finiscono facilmente bambini, persone o un indirizzo.

**La scelta.**

- Sotto il pulsante per la foto c'è sempre l'avviso: *"Fotografa solo l'oggetto: mai bambini o altre persone, né targhe o indirizzi."*
- Le foto stanno in uno spazio **privato**: le vede solo chi può vedere l'annuncio, con link che scadono dopo un'ora.
- Se **due famiglie** segnalano una foto, la foto **si nasconde subito**, da sola, e la controllo io.
- Nell'app non si chiedono cognomi dei bambini, numeri di telefono o dati di pagamento.

<img src="img/nuovo-annuncio.jpg" width="260" alt="Nuovo annuncio con l'avviso sulle foto">

---

### Decisione 4: una comunità che si protegge da sola

**Il problema.** Non posso controllare l'app 24 ore su 24, ma un comportamento scorretto va fermato subito.

**La scelta.**

- Ogni annuncio ha un pulsante **Segnala**.
- Dopo **3 segnalazioni da persone diverse**, l'account viene **sospeso** finché non viene controllato.
- Una persona non può segnalare la stessa famiglia due volte, così nessuno può far sospendere un altro da solo.

| Segnalare | Account sospeso |
|---|---|
| <img src="img/segnalazione.jpg" width="260" alt="La finestra per segnalare una famiglia"> | <img src="img/account-sospeso.jpg" width="260" alt="La schermata di account sospeso"> |

---

### Decisione 5: le regole stanno nel database, non solo nell'app

**Il problema.** I controlli scritti solo nell'app si possono aggirare: chi sa usare il browser può parlare direttamente con il database.

**La scelta.** Ogni regola importante (chi vede quale annuncio, chi è sospeso, chi può entrare in una sezione) è scritta **dentro il database**, con le regole di sicurezza di Supabase. L'app mostra e chiede, mentre il database decide.

---

### Decisione 6: mentre scrivi, niente in mezzo

**Il problema.** Sul telefono, quando si apre la tastiera, la barra dei pulsanti in basso e l'invito a installare l'app restano sullo schermo e coprono proprio il campo in cui stai scrivendo.

**La scelta.** L'app si accorge di quando stai scrivendo e **nasconde la barra in basso** finché non hai finito. Ho fatto le prove sia su iPhone sia su Android, perché tastiera, zoom e campi di data e ora si comportano in modo diverso da un telefono all'altro. Su iPhone, per esempio, i campi con il testo troppo piccolo fanno ingrandire tutta la pagina.

---

## 3. Risultato

- Una web app che si installa sul telefono, con notifiche quando qualcuno risponde ai tuoi annunci.
- Bacheca con Cerco, Presto, Regalo e Vendo, visibile alla classe, alla scuola o alla città.
- "Chi è al parco" a tempo, visibile solo a chi scegli.
- Sicurezza pensata per i bambini: inviti, niente foto di persone, segnalazioni e regole nel database.

## 4. Cosa ho imparato

- Il primo prototipo serve a capire cosa togliere.
- Quando un'app la usano persone vere, la privacy non è un dettaglio da aggiungere alla fine: decide come costruisci tutto il resto.

## 5. Prossimi passi

- Far arrivare l'app a più famiglie della sezione.
- Aprire, con calma, ad altre classi e scuole.
