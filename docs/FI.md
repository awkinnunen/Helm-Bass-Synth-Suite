# Helm Bass Synth Suite 1.2.1 MOD Dwarfille

Kehityshaaran lähdekoodi on JT 6.2 ja Helm 10.0. [Koontiohje ja yhteensopivuus](CANDIDATE.md). Aiemman 1.2.1-julkaisun lataukset säilyvät ennallaan.

Helm Bass Synth Suite sisältää kaksi plugaria, **JT Bass MIDI CV** ja **Helm Bass**. Kun näppäät kieltä, kuulet ensin basson oman alukkeen. Kun JT saa sävelestä kiinni, se häivyttää basson pois ja tuo synan tilalle. Kumpaakin plugaria voi käyttää myös erikseen.

## Helm Bass 8.0 ja Mix + FX (kehitysversio)

Kytke Helmin molemmat lähdöt. Avaa **Mix + FX**, nosta molempien oskillaattorien tasoa ja käännä **OSC 1 Pan** arvoon −40 ja **OSC 2 Pan** arvoon +40. Jätä **Sub** keskelle. Värillinen piste näyttää sijainnin ennen modulointia. Voit vetää LFO:n suoraan Pan-nupille.

**OSC 1**, **OSC 2**, **Sub** ja **Noise** jakavat tasosäätimet Synth- ja Voices-sivujen kanssa. **JT Bass Level** säätää kuuluvan kielen tasoa Live-sivun miksauksen jälkeen. Arvo 1 säilyttää alkuperäisen tason. Nollassakin JT tunnistaa nuotit ja Morph saa basson signaalin.

- **Unison %** levittää oskillaattorien rinnakkaisääniä stereossa. Nosta Voices-sivulla Unison vähintään kahteen. Spread ct määrää vire-eron.
- **Arp pan** vuorottelee arpeggion nuotteja vasemmalle ja oikealle. Negatiivinen arvo aloittaa oikealta.
- **Ping pong** vuorottelee viiveen toistoja. Kytke Delay päälle ja nosta Mix- ja Feedback-säätimiä. Täydellä asetuksella ensimmäinen toisto kuuluu vasemmalta.
- **Width %** säätää koko stereokuvaa kaikuineen. 100 on normaali leveys, 0 on mono ja 200 kaksinkertaistaa kanavien erotuksen. Tarkkaile lähtötasoa leventäessäsi.
- **Mono Hz** keskittää alataajuuksia vähitellen valitun rajataajuuden alapuolella. Kokeile 100 Hz. Arvo 0 poistaa keskityksen.

Särö, viive ja kaiku ovat yhteisiä kaikille lähteille. Särön kytkin on ylhäällä. Sen tyyppi, Drive ja Dist mix sekä kaiun määrä ovat alapalkissa. Kaiku saa kaikkien lähteiden yhteisen monosignaalin ja palauttaa stereoäänen. Vanhojen selainpresetien uudet säädöt avautuvat neutraaleina.

### Modulointien raahaus

Vedä **Synth**-sivun alalaidasta **LFO 1** suoraan **Cutoff**-nupille. Katkoviiva näyttää kelvolliset kohteet. Voit myös napauttaa ensin lähdettä ja sitten kohdetta. **Esc** peruu vedon. Sama lähderivi näkyy kaikilla säätösivuilla. Myös isoista käyristä voi vetää. Pysähdy hetkeksi välilehden nimen päälle, niin sivu vaihtuu kesken vedon.

Nupin keskiosa säätää perusarvoa. Vedä värillistä ulkokehää ylös tai alas, niin moduloinnin voimakkuus ja suunta muuttuvat. **Shift** hidastaa säätöä. Valikoiden kohdalla sama toiminto löytyy väripisteestä. Vie osoitin lähteen päälle, niin näet sen kohteet ja niiden välilehdet. Kohteen päällä näet siihen kytketyt lähteet.

**Routes** näyttää kahdeksan reittiä. Uusi kytkentä käyttää ensimmäistä kokonaan tyhjää, vapaasti muokattavaa riviä ja aloittaa arvosta +20 %. Klikkaa kehää tai vedä sama lähde uudelleen samaan kohteeseen, niin pääset valitsemaan ja muokkaamaan reittiä. **Remove route** vapauttaa rivin. Nollasyvyys säilyttää kytkennän. Täysi reititys ei korvaa vanhoja asetuksia. **Matrix** säilyy erillisenä.

### Original-pankki

Avaa **Presets → Original → Bass → SF Bass Formant**. Soita pitkä ääni. Valitse **Routes** ja vedä pistettä vokaalien välillä. Reitillä 3 askelsekvensseri liikuttaa Y-akselia. Laita vapaalle riville 5 lähteeksi **Mod wheel**, kohteeksi **Formant X** ja syvyydeksi **+35 %**. Liikuta MIDI-ohjaimen modulaatiopyörää. Voit valita lähteeksi myös **Envelope CV**, jolloin soittovoimakkuus ohjaa vokaalia. X ja Y voi kohdistaa erikseen Dwarfin säätimiin tai MIDI-ohjaimiin.

Original sisältää 274 soundia yhdeksässä kansiossa. Haku toimii valitun pankin sisällä. Original avautuu JT Live -tilassa. Valitse koskettimilla soittaessasi **Input → MIDI**. Pankin kaikille soundeille on jätetty yhteinen 6,7 dB:n tasovara. Alkuperäisten työpöytäsoundien kanssa voi olla eroja etenkin arpeggiaattorissa. Moniäänisyys, unison ja formantti voivat kasvattaa kuormaa. [Tuontiohje omille .helm-tiedostoille](ORIGINAL.md).

Seitsemän lyhyttä Original-pankin lyömäsoitinsoundia käyttää **Live → Filter lock → Hit** -asetusta. Koko synanuotti alkaa vasta, kun JT tunnistaa sävelen. Kytke JT:n Pitch CV. Off ja On toimivat ennallaan.

## MIDI Program Change

Kytke ohjain Dwarfin USB-A-porttiin ja vedä laudalla MIDI-yhteys ohjaimesta tai **All MIDI In** ‑lähdöstä Helmin **MIDI In** ‑tuloon. Jätä JT:n yhteydet paikoilleen. Valitse Helmin **Presets → PC channel**. Omni kuuntelee kaikkia kanavia, 1–16 valitsee yhden kanavan ja Off poistaa soundinvaihdon käytöstä.

Jokaisella Factory-pankin 48 soundilla on [oma numero 0–47](MIDI.md). Numero tulee presetin pysyvästä tunnisteesta. Aakkosjärjestys, Original-pankki, omat tallennukset ja Default eivät vaikuta numeroihin. Esimerkiksi PC 8 valitsee aina tehtaan CM Grit Bassin. Program Change säilyttää soittotavan, kellolähteen ja PC-kanavan. Tavallinen presetin lataus voi vaihtaa soittotavan. Viimeksi vastaanotettu numero näkyy Presets-näkymässä.

## Päivitys versiosta 1.2.0

Kahdeksan tehdaspresetin asetukset muuttuvat. Tallenna suosikkisoundisi omaksi presetiksi ennen päivitystä, jos haluat säilyttää vanhat asetukset. USB-asennin päivittää Helmin versiosta 4.0 versioon 4.2. JT säilyy versiossa 2.4.

## Selainversio

[Avaa soitin](https://awkinnunen.github.io/audio-plugins/helm.html) tai lataa [HTML-tiedosto](../downloads/Helm-Bass-Web.html) ja avaa se selaimella. Kokeile mukana tulevaa bassoriffiä tai avaa oma raita. Ääni käsitellään paikallisesti. Rajaa silmukka vetämällä ja vertaile alkuperäistä ja käsiteltyä ääntä A- ja B-näppäimillä. Englanninkieliset vihjeet näkyvät säätimien päällä ja i-painikkeen avulla myös kosketusnäytöllä.

## Kuvaajat

**Live graphs** näyttää oskillaattorien viimeiset kokonaiset jaksot ja suotimen arvioidun taajuusvasteen. Katkoviiva näyttää lähtöasetuksen. Pisteet seuraavat verhokäyriä, LFO-vaihetta ja Morphia. **Matrix** näyttää modulaation suunnan ja **Steps** korostaa soivan askeleen.

Helmin oikeassa alakulmassa näkyvät vasemman kanavan aaltomuoto, molempien kanavien tasot ja huippuarvo. MODissa mittarit seuraavat Helmin lähtöjä. Selainsoittimessa ne seuraavat A/B-valintaa ja kuunteluvoimakkuutta. Kuvaajat voi pysäyttää MODissa mittarin painikkeella ja selaimessa pedaalien alapuolelta. Tasomittarit jäävät toimintaan.

## Esimerkkilauta

Asenna molemmat plugarit. [Helm Bass Synth Suite](../downloads/Helm-Bass-Synth-Suite.modpedalboard) avautuu tiedostotuontia tukevassa MOD-versiossa. Vanhemmissa versioissa kytke lauta alla olevan ohjeen mukaan. Käytä tuloa 1 ja lähtöjä 1 ja 2. Ristihäivytys on päällä ja tempo 120 BPM. Kolme snapshotia ovat MT Filtered Bass 1, CM Kleer Arp ja SF Brass Soft Stutter.

Laudan versioissa kummallakin oskillaattorilla on yksi unison-ääni. Kaiku on pois ja lähtötason säädin on 80 % alkuperäisestä arvosta. Ensimmäisillä testikierroksilla XRUN-laskuri kasvoi 27:llä. Viimeisellä kierroksella lukema pysyi ennallaan. [Testitulokset](TESTS.md)

## Asennus Linuxissa

Lataa [Helm-Bass-Synth-Suite.zip](../downloads/Helm-Bass-Synth-Suite.zip). Jätä tiedosto pakatuksi. Tarvitset Pythonin version 3.8 tai uudemman, iproute2-paketin ja toimivan USB-verkkoyhteyden Dwarfiin. Avaa [Dwarfin editori](http://192.168.51.1/) ja aloita tyhjällä laudalla. Suorita komennot latauskansiossa.

```bash
python3 -B Helm-Bass-Synth-Suite.zip --check
python3 -B Helm-Bass-Synth-Suite.zip --dry-run
python3 -B Helm-Bass-Synth-Suite.zip
```

Ensimmäinen komento tarkistaa paketit ilman laitetta. Toinen näyttää, mitä asennin tekisi laitteelle. Kolmas asentaa tarvittavat plugarit. Lisää loppuun `--only jt` tai `--only helm`, jos haluat vain toisen. Asennin ei muuta verkkoasetuksia, kytkentöjä tai tallennettuja lautoja.

Lataa editori uudelleen näppäimillä **Ctrl+Shift+R** ja lisää molemmat plugarit laudalle.

**Molemmat plugarit toimivat yhdessä MOD Dwarfilla.** CPU-kuorma vaihteli soundin mukaan, mutta soittaminen sujui kokeilluilla soundeilla. Tarkista kuorma Dwarfin CPU-mittarista omalla pedaalilaudallasi, varsinkin jos käytät unisonia, pitkiä release-aikoja tai kaikua.

## Ensimmäinen kytkentä

Kytke basson tulo JT:n In-liitäntään ja Helmin Left ja Right laudan lähtöihin. Tee viisi kytkentää plugarien välille.

![JT:n ja Helmin ääni- ja CV-kytkennät](wiring.svg)

1. Kytke JT:n **OUT** Helmin **Bass In** -tuloon ja vastaavat **Pitch**, **Envelope** ja **Trigger** -liitännät toisiinsa. Valitse Helmissä **JT Live**.
2. Vedä viides kaapeli JT:n alimmasta **FAD**-lähdöstä Helmin **Synth Fade CV** -tuloon.
3. Kytke JT:n **Live → Crossfade** päälle ja näppää uusi ääni. Jätä **Sync** aluksi pois päältä, jotta myös näppäisy kuuluu ennen sävelkorkeuden lukitusta.

JT:n **Gain** vaikuttaa heti. **Crossfade** otetaan käyttöön tai poistetaan seuraavasta näppäisystä. Oletuksena Crossfade on pois päältä. Pelkkä FAD-kaapeli ei muuta ääntä. Jos laitat Crossfaden päälle ilman FAD-kaapelia, JT häivyttää basson ja Helm tekee lisäksi oman häivytyksensä.

Kun sävelkorkeus lukittuu, JT nostaa synan ohjauksen nollasta 10 volttiin ja häivyttää oman audiolähtönsä hiljaiseksi. Ajoitukset lasketaan lukituksesta. Oletusarvoilla synan ohjaus on täysin auki 10 ms kohdalla, basson amplitudi on puolittunut 60 ms kohdalla ja basso on hiljentynyt 120 ms kohdalla. Molemmat käyrät pehmenevät päitä kohti. Uusi tunnistettu näppäisy avaa basson uudelleen noin millisekunnissa. Jos lukitusta ei tule, basso jää kuuluviin.

Jos haluat säätää häivytystä Helmistä, jätä FAD kytkemättä, kytke Crossfade pois ja säädä **Fade ms** ja **Keep bass**. Kun JT ohjaa häivytystä, Helm käyttää saamaansa bassoa sellaisenaan ja Synth Fade CV säätää synan osuutta. Helmin oma amplitudiverhokäyrä, suodin ja Filter Lock vaikuttavat myös tähän kytkentään. **Synth In = 0 ms** avaa synan heti lukituksessa. Se ei käynnistä synan verhokäyrää uudelleen. Voimakkaan alukkeen aikana basson ja synan summataso voi nousta. Kokeile silloin pienempää Gain-arvoa tai lyhyempää Bass Out -aikaa.


| LIVE | MIDI / ADVANCED |
|:---:|:---:|
| ![Live-sivu](images/jt-live.png) | ![MIDI- ja lisäsäädöt](images/jt-midi.png) |

Kuvat näyttävät esimerkkisignaalin Crossfade päällä. Näpäytä välilehden nimeä vaihtaaksesi sivua. Sivunvaihto ei muuta parametreja. Plugari avautuu Live-sivulle.

## JT:n yhteiset säätimet

- **OCT** siirtää Pitch CV:tä ja MIDIä −1, 0, +1 tai +2 oktaavia. Keskellä nuottia siirto lähettää ensin vanhat MIDI Note Off -viestit ja sitten uudet Note On -viestit. Trigger ei laukea tästä.
- **Note ja MIDI** näyttävät lähtevän MIDI-nuotin ja sen numeron. Trigger-laskuri näyttää kaksi viimeistä numeroa.
- **Pitch Lock** palaa, kun Pitch CV on lukittunut ja ylittää Helmin JT Live -tilan 0,1 V:n rajan. Se voi syttyä ennen MIDI-nuotin vahvistusta ja sammua ennen Holdilla ylläpidetyn nuotin loppua.
- **Env** näyttää Envelope CV:n arvon 0–10 V Env Gainin ja rajoituksen jälkeen. Jos lukema pysyy voimakkaissa iskuissa pitkään 10 voltissa, pienennä Env Gainia. Mittarit lukevat äänilohkon viimeistä arvoa. Selain ei välttämättä näytä hyvin lyhyitä muutoksia.
- **Hold** pitää MIDI-nuotit soimassa. **Sync** siirtää triggerin näppäilystä sävelkorkeuden lukitukseen. Helmin JT Live -käytössä kokeile ensin Sync pois, jotta hyödyksi saadaan myös basson näppäisy. Keskimmäinen jalkakytkin ohittaa efektin.

## JT Live

| Säädin | Käyttö |
|---|---|
| Repluck | Lisää herkkyyttä saman nuotin uusiin näppäilyihin. Pienennä arvoa, jos saat kaksoisiskuja. Nolla kytkee lisätunnistuksen pois. |
| Gate | Tunnistuksen tulokynnys desibeleinä. |
| Pitch Glide | Pehmentää lukituksen jälkeisiä sävelkorkeuden muutoksia 0–20 ms. |
| Env Gain | Säätää Envelope CV:n vahvistusta 0,1–10. |
| Thru | Säätää JT:n audiolähdön tasoa. Helm saa tämän signaalin Bass In -liitännän kautta. |
| Fuzz Mix | Säätää efektin osuutta audiolähdössä. Clean-tilassa säädin näkyy himmeänä. |
| Gain | JT:n audiolähdön vahvistus Thru FX:n ja Thrun jälkeen −24…+18 dB, oletus 0 dB. Muutos tasoitetaan 5 ms aikana. Ei vaikuta tunnistukseen, CV-tasoihin tai MIDIin. |
| Synth In | Synan avautumisaika 2–120 ms, oletus 10 ms. Vanhojen snapshotien alle 2 ms:n arvot toimivat 2 ms:n häivytyksellä. |
| Bass Out | Basson vaimennusaika 0–300 ms, oletus 120 ms. Nolla katkaisee signaalin heti ja voi naksahtaa. |
| Tie | Jatkaa samaa synaääntä, kun näppäät saman sävelen uudelleen. Oletuksena pois. Käytettävissä JT 4.0:sta lähtien. |
| Crossfade | Käynnistää molemmat häivytykset sävelkorkeuden lukituksesta. Oletuksena pois. |
| Thru FX | Clean, Fuzz tai Fuzz + Env. Tunnistus käyttää aina puhdasta signaalia. |

### Saman sävelen jatkaminen

Valitse Helmistä **JT Live** ja kytke JT:n **Live → Tie** päälle. Kokeile soittaa avointa A-kieltä, vaimentaa se hetkeksi sormella ja näpätä uudelleen. JT jatkaa samaa ääntä myös silloin, kun uusi näppäily osuu 40 millisekunnin sisään vaimennuksen tunnistamisesta. **Trigger**-laskuri ei kasva. Helmin verhokäyrät, Morph ja häivytys jatkuvat keskeytyksettä. **Envelope CV** seuraa yhä näppäilyvoimakkuutta. Jos ääni hiipuu kesken, nosta Helmin vahvistimen **Sustain**-arvoa.

JT vertaa säveliä lähimmän puolisävelaskeleen tarkkuudella. Eri kieliltä soitettu sama sävel voi siis jatkaa ääntä. Kun vaihdat säveltä edellisen vielä soidessa tai lyhyen vaimennuksen jälkeen, vanha sävel jatkuu tunnistuksen ajan. Uusi isku odottaa sävelkorkeuden varmistusta myös silloin, kun **Sync** on pois päältä. Pidemmän tauon jälkeen ensimmäinen isku toimii tavalliseen tapaan.

**Repluck** säätää uuden näppäilyn tunnistusherkkyyttä. **Tie** ratkaisee, aloitetaanko tunnistetusta näppäilystä uusi ääni. Jätä **Hold** pois, jos haluat MIDI-nuotin päättyvän vaimennuksen jälkeen.

### Legato ja tauon pituus

![JT Legato, 100 BPM ja 1/8-nuotin tauko](images/jt-legato.png)

1. Valitse Helmistä **CM Kleer Arp** ja tarkista **Input → JT Live**. Kytke Dwarfissa JT:n **FAD** Helmin **Synth Fade CV** -tuloon. Selaimessa yhteys on valmiina.
2. Kytke JT:n **Legato**-välilehdeltä Legato päälle ja valitse **Gap sync → 1/8**. Soita kaksi eri säveltä ja jätä väliin pieni tauko. Sävel vaihtuu, ja arpeggiaattorin rytmi jatkuu.
3. Jätä **Fade** arvoon 150 ms. Kun tempo on 120 BPM, viimeinen sävel pysyy voimassa 250 ms vaimennuksen tunnistuksesta. Sitten syna häipyy 150 ms:n aikana. Uusi näppäily häivytyksen aikana nostaa tason takaisin. Häivytyksen jälkeen uusi näppäily aloittaa kuvion alusta.

**Gap** on käsisäädöllä 20–1000 ms, oletuksena 200 ms. Valitse **ms**, jos haluat palata tallennettuun käsisäätöön. Nuottijaot ovat 1/16, 1/8, 1/4 ja 1/2. JT seuraa Dwarfissa pedaalilaudan tempoa. Valitse myös Helmistä **Rhythm → Clock → Host**. Ilman kelvollista laitetempoa JT käyttää 120 BPM:ää. Selaimessa JT seuraa Helmin Rhythm-kelloa. Temponmuutos vaikuttaa seuraavaan taukoon.

**Fade** on 0–2000 ms. Positiivisella arvolla JT ohjaa synan tasoa Synth In -säädöllä ja FAD-lähdöllä. Kytke **Crossfade** päälle, jos haluat häivyttää myös basson. Helmin oma miksaus toimii, kun Crossfade on pois ja Legato on pois tai Fade on nollassa. Jos ääni vaimenee jo tauon aikana, laske **Live → Envelope CV → To level** -arvoa. Envelope CV seuraa yhä kieltä.

Legato on oletuksena pois. Se ohittaa Tien muuttamatta Tie-asetusta. MIDI-lähtö lähettää sävelenvaihdot normaalisti. Pohjan **Sync**-kytkin koskee ensimmäisen triggerin ajoitusta.

## MIDI

| Säädin | Käyttö |
|---|---|
| Dynamics | MIDI-velocityn riippuvuus näppäilystä. Nollassa velocity on 100. |
| Bend Range | Aseta sama sävelala kuin vastaanottavassa synassa. Nolla poistaa MIDI-vireliukumat. |
| Pulse | Trigger CV -pulssin kesto 1–25 ms. |
| Channel | MIDI-lähtökanava 1–16. |
| Hold Mode | Normal pitää nuotin seuraavaan eri säveleen. Latch pitää yhden nuotin Releaseen asti. Stack pitää enintään kolme nuottia ja kytkee pitch bendin pois Holdin ollessa käytössä. |
| MIDI Confirm | Odottaa epävarmassa alukkeessa lisänäyttöä sävelkorkeudesta ennen MIDI-nuottilähetystä. |
| Release | Hetkellinen painike sammuttaa soivat MIDI-nuotit. |

## Helm Bass

### Kokeile ensin

1. Avaa **Presets → Factory → Rhythmic** ja valitse **CM Kleer Arp**. Pidä yhtä bassoääntä soimassa JT Live -tilassa.
2. Valitse **Rhythm → Clock → Host**. Vaihda Dwarfin tempoa. Arpeggion ja pisteellisen viiveen nopeus seuraa sitä. Kokeile myös **SF Brass Soft Stutter** -presettiä.
3. Valitse **Internal**, jos haluat käyttää Manual BPM -nuppia. Kun avaat jonkin paketin preseteistä, Clock-valinta säilyy. Manual BPM palautuu presetin arvoon.

## Morph

Morph muuttaa **Osc 1:n** sointiväriä basson yhden värähdysjakson perusteella. Osc 2 ja sub jäävät vapaiksi. Aloita **MT Filtered Bass 1** -presetistä ja valitse **JT Live**.

**Live Blend**, **Round Bass** ja **CM Grit Bass** käyttävät Waveform-tilaa. Round Bassissa **Live → Attack level** on 3. CM Grit Bassissa on resonoiva suodin, säröä ja hieman kaikua. **CM Diddly**, **CM Supersaw**, **OZ Platinum** ja **SF Clarinet** käyttävät Harmonic-tilaa. CM Diddlyn Morph-tavoite on 100 % ja muiden kuuden 70 %. Muissa preseteissä Morph on pois päältä. Myös **Glass Pluck** ja **Round Bass** avautuvat JT Livessä. Jos soitat MIDI-koskettimilla, valitse presetin lataamisen jälkeen **Input → MIDI**.

1. Jätä Bass In, Pitch, Envelope ja Trigger kytketyiksi. Aseta JT:ssä **Crossfade** ja **Sync** pois, **Thru FX** kohtaan **Clean** ja **Thru** auki. FAD-kaapeli saa jäädä paikalleen. Aseta Helmin **JT Oct** samaksi kuin JT:n **OCT**.
2. Nosta **Synth → Level 1** ja laske kokeilun ajaksi **Level 2** ja **Sub** nollaan. **Live → Fade ms 0** ja **Keep bass 0** vaihtavat basson synaan heti sävelkorkeuden lukituttua. Jos vaihdossa kuuluu napsahdus, kokeile 5–10 ms. Saat pelkän synan laskemalla **Attack level** -säätimen nollaan. Jätä JT:n Thru auki, jotta aallon poiminta toimii.
3. Valitse **Morph → Waveform**. Näppää yksi kieli ja anna äänen soida. Helm kohdistaa basson ja Osc 1:n perustaajuuksien vaiheet ja muuttaa aaltomuotoa niiden välillä. **Phase** kiertää basson vaihetta ±180°. Kokeile sitä puolivälissä.
4. Valitse **Harmonic** ja näppää uudelleen. **Partials 32** käyttää 32:ta osaääntä. **Split 3** säilyttää basson perusäänen ja kaksi seuraavaa osaääntä. **Split 0** antaa kaikkien muuttua. **Odd / Even** vaimentaa vasemmalle käännettynä parillisia ja oikealle käännettynä parittomia osaääniä. **Tilt** säätää kirkkautta ±3 dB oktaavia kohden. Nämä säädöt vaikuttavat myös Splitillä säilytettyihin osaääniin.

**Delay ms** viivästyttää poimintaa 0–120 ms sävelkorkeuden lukituksesta. Kokeile 30 ms, jos haluat poimia tasaisemman osan soinnista. **Start** ja **Morph** määräävät lähtö- ja loppuasennot. Nolla tarkoittaa bassoa ja 100 % Osc 1:tä. Aloita siirtymällä 0 → 70 % ajassa **150 ms**. Vaihda arvot keskenään, jos haluat muutoksen toiseen suuntaan. **Time** ulottuu kahteen sekuntiin. **Curve** nopeuttaa muutoksen alkua oikealle käännettynä. **Env** lisää tai vähentää Morph-osuutta näppäilyvoimakkuuden mukaan.

Kun mittarissa näkyy **Captured**, kokeile **Freeze**-valintaa. Se säilyttää poimitun aallon, vaikka soitat uusia säveliä. Vapauta Freeze ja näppää uudelleen, kun haluat vaihtaa sointiväriä. Presettiin tallentuvat säädöt. Aaltomuoto häviää, kun kytket Morphin pois tai poistut JT Live -tilasta. Jos Bass In on mykkä, Helm käyttää tavallista oskillaattoria. Hyvin korkeilla sävelillä Helm palaa asteittain omaan kaistarajoitettuun aaltomuotoonsa.

Morph on testattu tietokoneella sekä ARM64-emulaattorissa. Aiemmat Dwarfin kuormitusmittaukset on tehty ennen Morphin lisäämistä.

## Clock

Oletuksena on **Internal**. Host-tilassa Helm lukee Dwarfin tempoa myös toiston ollessa pysäytettynä. Näytössä näkyy käytössä oleva BPM ja sen lähde. Kun isännältä ei ole saatu kelvollista tempoa, **FALLBACK** kertoo, että Manual BPM on käytössä. Kelvollinen alue on 20–300 BPM. Helm käyttää ensisijaisesti MODin BPM-tuloa ja toissijaisesti LV2:n time:Position-viestejä. Viimeksi ilmoitettu tempo säilyy viestien välissä.

**Beat**, **Dotted** ja **Triplet** käyttävät Clockin tempoa arpeggiossa, stutterissa, LFO:issa, askelsekvensserissä ja viiveessä. **Hz** ja viiveen **ms** toimivat itsenäisesti. Host synkronoi tempon. Iskut käynnistyvät soitosta. Erittäin pitkät viiveet rajoittuvat Helmin viivemuistin pituuteen.

![Rhythm, Clock käyttää isännän tempoa](images/rhythm.jpg)

## Presetit

**Presets**-välilehdellä vasemmalla näkyy avattava Factory-haara. Ryhmän avaaminen jättää nykyisen äänen soimaan. Valitse soundi oikealta. Yläpalkin pikavalikko ja nuolet selaavat koko MODin listaa. **My presets** sisältää MODin asetuksista tallennetut omat presetit. Puunäkymä kuuluu Helmin paneeliin.

![Presets, soundiryhmät ja omat presetit](images/presets.jpg)

| Factory | Määrä | Esimerkkejä |
| --- | ---: | --- |
| Synth Bass | 18 | CM Subsine, MT Filtered Bass 1, SF Bass Picked |
| Rhythmic | 6 | CM Kleer Arp, COA Digital Cello Arp, SF Brass Soft Stutter |
| Lead Synth | 7 | CM Supersaw, OZ Gold, SF Clarinet |
| Pad | 3 | COA Crispy Pad Organ, MT Stuck in the Basement, SF OSC 2 |
| Keys | 6 | CM Bells, MT Toy Piano, SF Celesta |
| Live + MIDI / CV | 9 | Live Round, Glass Pluck, CV Pulse |

## Soittaminen

**Koko näyttö** avautuu Helmin yläpalkin nelikulmaisesta painikkeesta virtakytkimen vierestä. Palaa laudalle samalla painikkeella tai Esc-näppäimellä. Valittu välilehti ja säädöt säilyvät. Jos selain estää koko näytön, paneeli voi täyttää selainikkunan.

**Oskillaattorit.** Synth näyttää kaksi pääoskillaattoria ja niiden aaltomuodot. Säädä kolmannen, matalamman oskillaattorin tasoa **Sub**-säätimellä. Sen aaltomuoto ja oktaavivalinta löytyvät kohdasta **Voices → Sub + noise**. Kummankin pääoskillaattorin **Unison** soittaa 1–15 rinnakkaista ääntä samalla aaltomuodolla. **Spread** säätää niiden välisiä vire-eroja.

Valitse Input-valikosta JT Live. Yhdistä JT Bass MIDI CV -plugarin audiolähtö Bass In -tuloon ja vastaavat Pitch-, Envelope- ja Trigger-lähdöt CV-tuloihin. Vie Left ja Right lähtöihin. Jos JT:n Crossfade on käytössä, kytke myös Synth Fade CV Helmin samannimiseen tuloon. Se ohjaa synan sisäänhäivytystä ja JT huolehtii basson häivytyksestä. Tuodut tehdaspresetit latautuvat JT Live -tilaan. MIDI-koskettimilla vaihda Input asentoon MIDI presetin lataamisen jälkeen.

- **Synth** sisältää oskillaattorit, suotimen sekä äänenvoimakkuuden ja suotimen ADSR-verhokäyrät. 12 ja 24 dB:n suotimilla LP·BP·HP liukuu alipäästöstä kaistanpäästön kautta ylipäästöön. Shelf-tilassa valitaan Low, Band tai High, ja Res ohjaa korostusta tai vaimennusta. Särön tyyppi ja sekoitus löytyvät alapalkista.
- **Voices** sisältää vireen, unisonin, suboskillaattorin, kohinan, takaisinkytkennän ja artikulaation. Toisen oskillaattorin transponointi on Octave × 12 + Pitch puolisävelaskelta. Glide vaikuttaa nuottien väliseen liukuun MIDI-soitossa. JT Live seuraa jatkuvaa Pitch CV:tä.
- **Live** sisältää basson ja synan ristihäivytyksen sekä CV- ja MIDI-asetukset. Pulse määrää nuotin pituuden CV Trigger -tilassa. Filter Lock käynnistää suotimen verhokäyrän uudelleen, kun JT saa sävelestä ensimmäisen kerran kiinni.
- **Mix + FX** kokoaa viiden lähteen tasot ja panoroinnit, viiveen, kaiun ja stereosäädöt.
- **Motion** sisältää kaksi yhteistä LFO:ta, äänikohtaisen Poly LFO:n ja kolmannen ADSR-verhokäyrän. Valitse Reset-asetukseksi Note, kun haluat liikkeen alkavan uudesta nuotista. Poly LFO käynnistyy jokaiselle äänelle erikseen.
- **Matrix** näyttää viisi lähdettä sarakkeissa ja neljä kohdetta riveillä. Nollassa reitti on mykkä. Käännä oikealle lisätäksesi tai vasemmalle kääntääksesi vaikutuksen suunnan. Pitch vaikuttaa myös suboskillaattoriin. Cutoff ja Pitch on ilmoitettu puolisävelaskelina. Kyseessä on kiinteä 5 × 4 -matriisi.
- **Steps** on 1–32 askeleen modulaatiosekvensseri. Aseta ensin Matrix-sivun Steps-sarakkeessa haluttu kohde ja syvyys. Säädä sitten askelten arvot välille −1…1. Length valitsee käytössä olevat askeleet. Smooth pehmentää siirtymiä. Nuottien uudelleenlaukaisusta huolehtii arpeggiaattori.
- **Rhythm** sisältää kellon, arpeggiaattorin ja stutterin. Lue myös kohta Clock.
- **Presets** sisältää soundipankit ja omat presetit.
- Voit vetää nuppeja ja muokata niiden alla olevia arvoja. Kuvaajat havainnollistavat asetuksia. Oikean yläkulman virtapainike ohittaa plugarin. Omat presetit tallennetaan MODin asetusvalikosta.

## Rhythm bassolla

Kytke Arpeggiator päälle, valitse Up-down, kaksi oktaavia ja 1/16. Pidä JT Livessä yksi bassoääni soimassa. Helm vuorottelee perusääntä ja yläoktaavia. MIDI-tilassa voit pitää pohjassa kokonaisen soinnun. Gate ohjaa portin pituutta. Lyhyt Amp Release erottaa iskut selvästi toisistaan.

Stutterin Repeat määrää toistettavan ääniosan pituuden ja Resample uuden näytteen ottovälin. Kokeile ensin Repeat 1/16 ja Resample 1/4. Softness pehmentää toistojen reunoja. Stutter toimii äänikohtaisesti suotimen jälkeen, joten uusi nuotti aloittaa uuden näytteen. Kun molemmat ovat päällä, valitse toistolle arpeggiota lyhyempi aika.

## Näkymät

![Synth, oskillaattorit ja verhokäyrät](images/synth.jpg)

![Voices, vire ja artikulaatio](images/voices.jpg)

![Live, tulojen säädöt](images/live.jpg)

![Mix + FX, äänilähteet ja yhteiset efektit](images/mix.jpg)

![Motion, LFO:t ja modulaatioverhokäyrä](images/motion.jpg)

![Matrix, lähteet ja kohteet](images/matrix.jpg)

![Steps, sekvensseri](images/steps.jpg)

## Soundien alkuperä ja testaus

Paketin 48 soundista kahdeksan on tehty MOD Dwarfille ja 40 on sovitettu Helmin tehdaspreseteistä. Tehdaspresetit tulevat [Helmin alkuperäisistä kansioista](https://github.com/mtytel/helm/tree/abdedd527e6e1cf86636f0f1e8a3e75b06ed166a/patches/Factory%20Presets). Tekijät ovat Mikolis, Matt Tytel, SF, Ones & Zeros ja Cris Owl Alvarez. Lisenssi on [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Tiedosto [FACTORY.txt](../FACTORY.txt) sisältää tekijät, lähdekansiot ja säätöalueiden takia tehdyt muutokset soundeittain.

Tuonti lukee .helm-tiedostot käännöksen yhteydessä. Valinta perustuu Dwarf-version tukemiin modulaatioreitteihin ja äänitesteihin. JT Live seuraa yhtä ääntä. MIDI-tilassa enimmäismäärä on kahdeksan ääntä. Muutamissa soundeissa verhokäyrien ajat, kaiun määrä tai stutterin nopeus on rajattu Dwarf-version säätöalueelle. Unison, kaiut ja usean äänen soittaminen voivat lisätä kuormaa. Kokeile hitaasti syttyviä padeja pitkillä äänillä.

Äänitestit ajetaan ARM64:llä 48 kHz:n näytteenottotaajuudella. Sävelten MIDI-numerot ovat 23, 28, 43 ja 55. Tiedostossa levels.txt on lyhyiden äänten mittaus ja tiedostossa sustain.txt pitkien äänten mittaus isännän tempossa 97,5 BPM. Kellon ja rytmiosion tarkistukset löytyvät tiedostoista clock.txt ja rhythm.txt. Testit eivät mittaa fyysisen Dwarfin prosessorikuormaa.

Katso myös [ääniesimerkit](../README.md#listen) ja [mittaustulokset](TESTS.md).
