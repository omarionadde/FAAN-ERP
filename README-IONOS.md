# FAAN Logistics ERP

## Rakibidda IONOS

Waxaad u baahan tahay IONOS Linux Web Hosting oo leh `PHP 8.2` ama ka cusub, `PDO MySQL`, `MySQL 8` ama `MariaDB 10.5` ama ka cusub, iyo SSL. Nuqulkan waxaa lagu tijaabiyey PHP 8.4 iyo MariaDB 11.8.

1. Fur ZIP-ka. U dir galka `FAAN-ERP-IONOS` oo dhan webspace-ka adigoo isticmaalaya SFTP. Hubi inay la socdaan labada fayl ee `.htaccess`.
2. Gudaha IONOS ka dooro **Domains & SSL**. Ku xir domain-ka ERP galka `/FAAN-ERP-IONOS/public` oo shid SSL. Galka `private` waa inuu ahaadaa dhinaca galka `public`, kana baxsan galka domain-ku u furan yahay.
3. Ka samee database cusub **Hosting → Databases**. Kaydi hostname-ka, magaca database-ka, username-ka iyo password-ka. Fur phpMyAdmin ee database-kaas, tag **Import**, kadibna geli `private/schema.sql`.
4. Haddii aad rabto inaad soo celiso invoice-kii iyo lacag-bixintii hore, geli `FAAN-ERP-Existing-Data.sql` isla database-ka marka schema-gu dhammaado. Geli faylka xogta hal mar, inta database-ka invoice-yadu weli madhan yahay.
5. Nuqul ka samee `private/config.example.php` oo u bixi `private/config.php`. Geli `db_host`, `db_name`, `db_user` iyo `db_password` sida ay uga muuqdaan IONOS. `db_port` waa `3306` haddii IONOS uusan ku siin mid kale. Samee `setup_key` gaar ah oo ugu yaraan 24 xaraf ah. Ku hay galka `private` meel PHP uu wax ku qori karo, sida caadiga ah rukhsadda galka `755` marka PHP iyo SFTP ay leeyihiin isla isticmaale.
6. Ka fur `https://domain-kaaga/install.php`. Isticmaal setup key-ga oo samee username-ka iyo password-ka milkiilaha. Furaha milkiilaha waa ugu yaraan 15 xaraf. Marka uu account-ku samaysmo, ka gal bogga hore ee domain-ka.
7. Markaad gasho, **Staff** ka samee shaqaalaha adigoo siinaya username, PIN ka kooban 8 lambar iyo role. **Settings** ka xaqiiji magaca, cinwaanka iyo telefoonada shirkadda. Telefoonada bilowga ahi waa **610822205 / 610822202**.

### Cusboonaysiinta rakibid hore

Si aad u hesho QR-ka invoice-ka iyo rasiidka, geli faylasha cusub ee `public` iyo `private` adigoo sii haya `private/config.php` iyo `private/runtime.php`. `runtime.php` waxaa ku jira furaha saxiixa QR-ka iyo gelitaanka shaqaalaha. Waxaad sii adeegsanaysaa database-ka hadda jira. Invoice-yadii iyo rasiidyadii hore dib u fur oo daabac si ay QR cusub ugu yeeshaan.

Haddii nuqulka IONOS uu hore u lahaa **Direct amount ($)**, cusboonaysii `public/index.html`, `public/assets/app.js`, `public/assets/styles.css` iyo `private/invoicing.php` si aad lacag toos ah ugu qori karto badeecad kasta. Waxaad sii adeegsanaysaa database-ka hadda jira.

Haddii aad cusboonaysiinayso nuqul ka horreeyay **Direct amount ($)**, marka hore kayd ka samee database-ka. Geli `private/upgrade-direct-amount.sql` isla database-ka adigoo adeegsanaya phpMyAdmin. Kadib cusboonaysii faylasha `public` iyo faylasha PHP ee `private`. Sii hay `private/config.php`, `private/runtime.php` iyo database-ka hadda jira. Haddii aad markii ugu horreysay rakibayso, `private/schema.sql` ayaa ku filan.

### Isticmaalka maalinlaha ah

- Invoice-ka iyo rasiidka daabacan waxay leeyihiin **QR code**. Marka la iskaanno, `verify.php` ee domain-kaaga ayaa muujinaya saxnimada dukumentiga, tixraaca, lacagta la bixiyey iyo haraaga hadda. Rasiidka wuxuu sidoo kale muujinayaa lacagta rasiidkaas. Ku fur ERP-ga domain-ka rasmiga ah ee HTTPS markaad daabacayso.
- **New invoice** ka qor magaca badeecadda ama adeegga. Dooro `kg` ama `Qty`, geli tirada iyo qiimaha. Bogga invoice-ka ka hel **Edit** iyo **Delete** marka role-kaagu oggol yahay. Invoice-ka la tiray wuxuu ku jiraa liiska **Deleted**. Haddii lacag hore loo qabtay, nidaamku wuxuu ku weydiinayaa inaad xaqiijiso in lacagta dib loo celiyey.
- Saf kasta waxaad ku qori kartaa magaca badeecadda iyo **Direct amount ($)**. Lacagtaas ayaa noqota qiimaha safka. Marka aad rabto in qiimaha lagu xisaabiyo kg ama xabbo, bannaan ka tag **Direct amount ($)** oo buuxi **Unit**, **Weight / Quantity** iyo **Unit price**. Safafka lagu iibiyo kg ama xabbo waxay ka jaraan kaydka qaddarka la diiwaangeliyey. **Payment received now** geli markaad dhab ahaan lacag qabato.
- **Customers → Add customer** ka diiwaangeli macmiil. Bogga macmiilka ka fur statement-ka, dooro taariikhaha, kadibna dooro **Print or save PDF**.
- **Expenses** ka daabac warqadda hal kharash ama warbixinta kharashyada taariikhaha aad dooratay.
- **Reports** ka dooro maalinle, toddobaadle, bille ama taariikho gaar ah. **Download Excel** wuxuu kuu soo dejinayaa `.xlsx`. Si aad u hesho PDF, dooro **Print or save PDF**, kadibna **Save as PDF** gudaha daaqadda daabacaadda.
- **EN** waa luqadda bilowga ah. **SO** wuxuu kuu beddelayaa Af-Soomaali.

### Haddii rakibiddu istaagto

- Haddii setup-ku sheego in database-ka la hubiyo, xaqiiji inaad dooratay database-ka saxda ah ee phpMyAdmin, schema-ga la geliyey, xogta `config.php`-na ay la mid tahay xogta IONOS.
- Haddii boggu diido furitaanka gelitaanka, ka fur cinwaan ku bilaabma `https://` oo xaqiiji in SSL uu u shaqaynayo domain-ka.
- Markaad kayd samaysanayso, hayso nuqulka database-ka iyo galka `private`, gaar ahaan `config.php` iyo `runtime.php` ee rakibiddu samayso. Faylashaas waxay ka kooban yihiin xog gaar ah.

[IONOS · Ku xidhidda domain-ka gal webspace](https://www.ionos.com/help/domains/connecting-a-domain-to-your-webspace/connecting-a-domain-to-a-webspace-directory/)

[IONOS · Furitaanka phpMyAdmin](https://www.ionos.com/help/hosting/using-mysql-databases-for-web-projects/opening-phpmyadmin/)
