# Self-hosting Unlease

One container runs the whole suite: the server (sync, photos and files, backups, and each app's own work: Carnet's link reading, Pages' questions to Claude) and the web apps it serves (Carnet at `/notes`, Pages at `/pages`), on port 8080. Your phones and your browsers reach it over HTTPS. You choose which apps it runs during its setup, and change your mind later in Administration: an app turned off keeps its data, and the container stays the same.

Why one container rather than one per app: the apps share one process, one database, one sync and one set of settings, so splitting them would give you more to run and update for nothing in return. Projects of this shape do the same (Nextcloud's apps, Mealie, Paperless-ngx); suites split their images only for another runtime or heavy optional hardware, as Immich does for its machine learning. [ARCHITECTURE.md](ARCHITECTURE.md#deployment) has the sources.

## Before you start

**Needed**

- A machine with Docker and Docker Compose: a home server, a NAS, a Raspberry Pi 4 or 5 (the image is built for amd64 and arm64), or a small VPS. 1 GB of memory is comfortable: it uses more while it reads links and resizes pictures.
- An HTTPS address for it, such as `https://unlease.example.org`. The Android apps refuse plain `http://` (release builds disallow cleartext), and browsers only install the web apps and their offline copy over HTTPS. A reverse proxy with a certificate, or a tunnel, gives you one ([below](#https-in-front)).

**What the setup may ask, and where you find it.** Only the first two are needed; the rest is optional, can wait for Administration, and is asked once for every app.

| Asked for | For | Where you find it |
| --- | --- | --- |
| The server's address | Every device | Your HTTPS address. Opened from it, a web app fills it in itself. |
| The server key | The first device only, to make the first account | `UNLEASE_TOKEN` in the `.env` next to `docker-compose.yml`: `grep UNLEASE_TOKEN .env`. Every device after it signs in with a name and a password; a phone app offers the account of the suite's app already installed on it instead. |
| A Claude API key | Carnet reads and files links; Pages answers questions; Agenda reads an event typed in a few words or found in a saved link, and answers questions | [console.anthropic.com](https://console.anthropic.com/settings/keys), **API Keys**, **Create Key** (it starts with `sk-ant-`). Add credit under **Billing**; the monthly budget you set in the setup stops the server before it spends more. |
| S3: service address, region, bucket, access key and secret | Backups of every app, away from home | Your provider's console. **Scaleway**: create a bucket in **Object Storage** (its region, `fr-par`, gives the address `https://s3.fr-par.scw.cloud`), then **IAM**, **API keys**, **Generate an API key** (the access key and the secret, shown once). **AWS**: an S3 bucket, then an IAM user with access to it and an **access key**. **OVHcloud**: **Public Cloud**, **Object Storage**, a bucket and an **S3 user**. The key needs to list, write and delete in the bucket; the setup tries all three before it keeps it. |
| Seafile: its address and a library API token | Your photos and files in a Seafile library | In Seafile, open the library's menu (⋯), **API Token**, add one with **read-write** rights. A LAN address is fine (`http://192.168.1.20:8000`): only the server talks to Seafile. |
| Seerr: its address and API key | Carnet's films and series modules | In Seerr (Jellyseerr, Overseerr): **Settings**, **General**, **API Key**. Give the address it answers on: the server does not follow redirects. |
| A Meta access token | Carnet reads Instagram posts and reels (and the Facebook posts your token may open) through Meta's API instead of their pages | A system user's token from your own Meta app: [below](#instagram-and-facebook-links). |
| Immich: its address and an API key | Pages' albums and photos from Immich; a contact's photo from the faces Immich recognised | In Immich: **Account Settings**, **API Keys**, **New API Key**, with the permissions `album.read`, `asset.read`, `asset.view` and `person.read` (or all). Give the address it answers on (a LAN address is fine, `http://192.168.1.20:2283`: only the server talks to Immich, and it does not follow redirects). |
| A country, and maybe a region | Agenda's public holidays | Pick it in the list: the server fetches its days from [Nager.Date](https://date.nager.at) (no account, no key). A region adds its own days (Alsace and Moselle's `FR-67`, `FR-68`, `FR-57`). |

## Run it

1. **Download the two files** of the latest release into a folder of their own:

   ```bash
   mkdir unlease && cd unlease
   curl -fsSLO https://github.com/stephenprn/unlease/releases/latest/download/docker-compose.yml
   curl -fsSL -o .env https://github.com/stephenprn/unlease/releases/latest/download/example.env
   ```

   Both name the release's version (`UNLEASE_VERSION` in `.env`), so the server stays on it until you choose to upgrade ([UPGRADING.md](UPGRADING.md)). For a given release, replace `latest/download` with `download/v0.2.0`. Each release lists the SHA-256 of its files in `SHA256SUMS`.

2. **Make your server key**, the secret that makes the server's first account (every device after it signs in with a name and a password):

   ```bash
   sed -i "s/^UNLEASE_TOKEN=.*/UNLEASE_TOKEN=$(openssl rand -hex 32)/" .env    # on macOS: sed -i ''
   grep UNLEASE_TOKEN .env                                                     # keep it at hand for the setup
   ```

   That makes 64 random characters, which no one guesses. Keep at least 32: the server says so in its log at start (`UNLEASE_TOKEN has N characters`) when the key is shorter, and still starts. To change it, put a new one in `.env` and `docker compose up -d`: signed-in devices are not affected. Wrong tokens are also braked: after ten in a minute from one address, that address's next guesses are refused for a while (the right token always passes, so nobody can lock your devices out); behind a proxy, [tell the server which header names that address](#the-clients-address).

3. **Start it** and check it answers:

   ```bash
   docker compose up -d
   docker compose logs -f unlease    # "unlease-server listening", with its version; Ctrl+C to leave
   ```

   By default the container listens on `127.0.0.1:8080`, for a reverse proxy on the same machine. For a proxy on another machine, publish `"8080:8080"` instead and let only the proxy reach it. Docker keeps its logs in three files of 10 MB at most (`logging:` in `docker-compose.yml`).

4. **Put HTTPS in front** ([below](#https-in-front)), then **open your address in a browser** for the [setup](#the-setup).

## HTTPS in front

Uploads go up to 100 MB (a page's video or PDF) and a sync request may wait up to 25 seconds for news: give the proxy a body limit of at least 100 MB and a read timeout above 30 seconds. No websockets are used.

### The client's address

The server counts wrong tokens per client address. It takes the address from the connection, which nobody can forge; behind a proxy that is the proxy's own, so every guess counts against one address (your devices still pass: only wrong tokens are braked) and the log names the proxy. Set `UNLEASE_TRUSTED_PROXY_HEADER` in `.env` to the header your proxy sets to the client's address, as each example below says: `x-real-ip`, `x-forwarded-for` (its last address, the one your proxy added, is taken) or `cf-connecting-ip`. Name a header only when every request reaches the server through that proxy and the proxy sets the header itself: the server believes it, and a client that can reach the server directly could write any address in it.

### Caddy

```caddyfile
unlease.example.org {
	request_body {
		max_size 110MB
	}
	reverse_proxy 127.0.0.1:8080 {
		header_up X-Real-IP {remote_host}
	}
}
```

With `UNLEASE_TRUSTED_PROXY_HEADER=x-real-ip` in `.env`.

### nginx

```nginx
server {
    listen 443 ssl http2;
    server_name unlease.example.org;
    # ssl_certificate ... ssl_certificate_key ...
    client_max_body_size 110m;
    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 60s;
    }
}
```

With `UNLEASE_TRUSTED_PROXY_HEADER=x-real-ip` in `.env`: nginx sets `X-Real-IP` to the client's address, replacing any a client sent.

### Traefik (labels on the Compose service)

```yaml
    labels:
      - traefik.enable=true
      - traefik.http.routers.unlease.rule=Host(`unlease.example.org`)
      - traefik.http.routers.unlease.entrypoints=websecure
      - traefik.http.routers.unlease.tls.certresolver=letsencrypt
      - traefik.http.services.unlease.loadbalancer.server.port=8080
```

Attach the service to Traefik's network and drop its `ports:` entry. Set `UNLEASE_TRUSTED_PROXY_HEADER=x-forwarded-for` in `.env`: Traefik adds the client's address at the end of `X-Forwarded-For`.

### Cloudflare Tunnel

No port to open at home: run `cloudflared` beside it and route a hostname to `http://unlease:8080` (same Compose network) or `http://localhost:8080`. Cloudflare refuses requests over 100 MB on its free plans, which matches the server's limit; restoring a backup archive larger than that goes through your LAN address or from S3 instead.

Set `UNLEASE_TRUSTED_PROXY_HEADER=cf-connecting-ip` in `.env`: Cloudflare writes the client's address in `CF-Connecting-IP`, which a proxy of yours behind the tunnel passes on (that proxy's own `X-Real-IP` would name the tunnel instead). Only while nothing but the tunnel (and that proxy) reaches the container's port, as the default `127.0.0.1:8080` keeps it.

## The setup

Open your address in a browser: it opens the first app the server runs (Carnet at `/notes`, Pages at `/pages`, Contacts at `/contacts`, Agenda at `/agenda`, Clock at `/clock`, Radar at `/radar`, Tasks at `/tasks`, Sport at `/sport`, each installable on its own). The setup is done once for the whole server; every device that comes after only connects, and the other app's web app in the same browser asks nothing.

1. **Connexion** (Connection): the address is already filled in (the server serves this page). On a new server, make its first account: your name, a username, a password, and the server key (`UNLEASE_TOKEN`) to prove the server is yours; this account is an admin. On a server that has its accounts, tap your face (or type your username, when an admin hid the faces) and your password. The language switch sits at the top right.
2. **Vos applications** (Your apps): tick the apps your server runs, every ready app by default (Carnet, Pages, Contacts, Agenda, Clock, Radar, Tasks and Sport). Radar searches nothing without a Claude key: each search runs on the web, within the monthly budget, and each subject says what it costs a month. Nothing is lost by leaving one out: turn it on later in Administration.
3. **Votre serveur** (Your server): what the server can do on top, for every app you ticked, each row optional and opened on its own; each field says where its value comes from ([the table above](#before-you-start)):
   1. **Retrouver vos données** (Restore), first, only when this server holds nothing yet: the newest backup from S3 (add S3 first, from its row), or an archive kept elsewhere.
   2. **Claude**: the API key, the model and a monthly budget, shared by every app; and, off until you turn them on, the questions about pages (whether a question may read all pages, whether it may search the web, and how much one question may read); with Carnet, **Instagram et Facebook**, Meta's token ([below](#instagram-and-facebook-links)).
   3. **Sauvegarde sur S3**: service address, region, bucket, an optional folder (`unlease` by default) and the key, then a storage class ([below](#the-storage-class-of-s3-backups)). Daily by default; « Garder les sauvegardes, en jours » is a number of days (30 by default): the server deletes its own snapshots older than that, and always keeps its newest one.
   4. **Fichiers sur Seafile**: the address, the library token and a folder (`/Unlease` by default). Photos and files then live there, each app's under its own folder (`Unlease/Carnet/Notes/<note>/…`, `Unlease/Pages/<page>/…`), named after what holds them, and the server keeps only small previews.
   5. **Films et séries avec Seerr** (with Carnet only): the address and, optionally, the API key. With the key, the films and series modules open the title's own page and say whether it is already there; without it, they open Seerr's search.
   6. **Photos sur Immich** (with Pages or Contacts): your own Immich, as the person doing the setup (each person links theirs later, [below](#people)): the address and an API key, tried before they are kept (the server pings Immich, then reads its albums and people). Pages then shows an album or picked photos in a page, and Contacts takes a contact's photo from Immich's faces (the server keeps a copy of it). The key stays on the server.
   7. **Jours fériés** (with Agenda only): your own, as the person doing the setup: a country, and a region if it has days of its own. The server fetches last year's, this year's and the next two years' days and shows them in the calendar of every device of yours, as a calendar of its own you can hide.
4. **Apparence** (Appearance): this device's colours and background, kept as they come with « Garder l’apparence d’origine ».

« Commencer » (Start) opens your first app and marks the server set up. Everything here can be changed later: the server's in Administration, your own (Immich, the holidays) in Réglages, « Sur tous vos appareils ».

## People

Each person on the server has an account and their own data: their notes, pages, contacts, calendar, alarms, subjects and tasks are theirs alone, kept apart on the server (one database per person, under `/data/users/`), and what they share with someone else is shared on purpose. The server's settings (the apps it runs, Claude and its budget, S3, Seafile, Seerr) are the whole server's, and only admins change them.

**Each person's own settings.** A few settings the server keeps are each person's, the same on all their devices, set by anyone signed in from Réglages, « Sur tous vos appareils »: the days they work and their public holidays (« Votre semaine », in Agenda), their published calendar and its secret address (« Publication »), who they share their calendar with (« Partager mon agenda »), and their Immich library (in Pages and Contacts). A server updated from a release where these were the server's gives what was set to its first account; everyone else starts with none.

**Adding someone.** Administration, « Personnes » (People), « Ajouter une personne »: their name, a username and whether they are an admin. The server makes a temporary password, shown once: give it to them, and their first sign-in asks them to choose their own. Their account starts empty, whatever the apps hold for others.

**Signing in.** On a new device, after the address: the faces of the server's people, then a password. A household knows who has an account, so the faces show by default; « Afficher les personnes à la connexion » in « Personnes » hides them, and the username is typed instead. Wrong passwords are braked per account (five, then a wait that doubles up to 15 minutes, whatever the address) and per address.

**Devices.** Each device that signed in is listed in Réglages, « Votre compte », with the last time it was seen: sign out one you lost from there. Changing your password signs out every other device; a device unused for 180 days is signed out by itself.

**Roles.** An admin opens the Administration (the server's settings, backups and restores, the people: adding, resetting a password, making an admin, disabling, deleting) and signs in like anyone else. The server always keeps one admin; its first account, which holds the data from before accounts, is never deleted.

**From a shell on the server.** Whoever runs commands on the server is trusted with everything already (the database, the server key), so the image's `unlease users` command asks for no password. It is how a forgotten admin password is replaced:

```sh
docker exec -it unlease unlease users                                  # who is there, their role, their devices
docker exec -it unlease unlease users password camille                 # type a new password (Enter alone: a temporary one)
docker exec -it unlease unlease users add lea --name "Léa Martin"      # a new account, --admin for an admin
docker exec -it unlease unlease users role lea admin                   # or member
docker exec -it unlease unlease users disable lea                      # or enable; disabled is signed out everywhere
docker exec -it unlease unlease users signout lea                      # every device of hers signed out
```

`--password-stdin` reads the password from the standard input (`echo "…" | docker exec -i unlease unlease users password camille --password-stdin`); `--temporary` makes one the person changes at their next sign-in. A change counts at once, the server running.

**Sharing.** A person shares a Carnet note or collection, a Tasks list, an Agenda event or a Pages page from its menu, with others of the server, to edit or only to view; it stays theirs, kept in their data, and the others see it in their own apps. A photo or a file is read by its owner and by the people a share puts it in front of, no one else. A whole calendar is shared by invitation (Agenda's Réglages, « Partager mon agenda »): the other person accepts before they see anything, with every detail or only when the owner is busy, read-only. Deleting an account ends what it shared and takes it out of what others shared with it.

**The server key.** `UNLEASE_TOKEN` stays the server's own key: it makes the first account, and a device that still holds it (one connected before accounts existed) keeps syncing as that first account until it signs in. Keep it as secret as before.

## The phones

Each app has its own APK in every release (`carnet-vX.Y.Z.apk`, `pages-vX.Y.Z.apk`, `contacts-vX.Y.Z.apk`, `agenda-vX.Y.Z.apk`, `clock-vX.Y.Z.apk`): install those of the apps your server runs. The first one asks for the address, then who you are and your password (the server is already set up, so it goes on to its colours); the next one finds the first one's account and colours on the phone and offers them in one tap, with a session of its own. They share it only with the suite's own apps (an Android permission granted to apps signed with the same key), so take them all from the same release.

An app whose server does not run it says so and offers to turn it on.

## Turning apps on and off

Administration, « Applications »: a switch per app, on the web or in any phone app. An app turned off says so in its web app and its phone app (with a button to turn it on again), and its work on the server stops (Carnet stops reading links); its records stay on the server, in every backup, and come back as they were when it is turned on again. At least one app stays on.

## Agenda, Clock and the outside world

Agenda's and Clock's parts of the server do a few things on their own, all optional:

- **Subscribed calendars**: each address you subscribe to (Google's « Adresse secrète au format iCal », a Nextcloud or Proton calendar's link, a sports team's fixtures) is tried by the server before it is followed, read again every 6 hours and whenever you ask (« Relire maintenant », « Tout relire », or Agenda pulled down on Android), and kept as events every device has offline. The server reads public addresses only (its guard refuses your LAN, as it does for links), up to 10 MB a calendar; Google's address works as it is. A calendar behind a login (a mailbox's, such as an Open-Xchange messagerie, Nextcloud, Fastmail, iCloud) is read over CalDAV: the apps ask for the login when the address does, and the server finds the calendar from the calendar's address, the account's or the server's own (`/.well-known/caldav`). Its password is kept in the server's database alone (never synced, never in the archives: after a restore on a new server, each such calendar asks for it again), and is sent only over `https://`, as Basic authentication, to that calendar's own host (a redirect elsewhere goes on without it).
- **Public holidays** come from Nager.Date ([above](#before-you-start)), for each person who chose a country (Réglages, « Votre semaine »), once when it is set and once a year after.
- **The weather** of a day with a placed event comes from [Open-Meteo](https://open-meteo.com) (no account, no key), asked by the server, 16 days ahead at most.
- **The weather as an alarm rings** (Clock, when an alarm shows it) comes from Open-Meteo too, asked by the server for the phone's place rounded to about a kilometre (or the town set in Clock's Réglages), and kept on the phone for the ring.
- **Places as you type** (an event's place, a contact's address) come from [Photon](https://photon.komoot.io), komoot's geocoder on OpenStreetMap's data (no account, no key), asked by the server with what you typed and, once you have picked a place or two, the rough middle of the places you picked (to about a kilometre), so the places around you come first; each answer is kept a day. For a search in France (in French, or from around France), the server also asks France's address registry, the [Base Adresse Nationale](https://adresse.data.gouv.fr) on IGN's Géoplateforme, which holds every numbered address OpenStreetMap may lack, with the same words. A search ending on a French postcode or département (« La Croix Blanche 33 ») is asked again around it. `UNLEASE_PLACES_URL` points the search at your own Photon, or `off` turns it all off: the apps then offer only the places they already know (your contacts' addresses, the places of your events). `UNLEASE_PLACES_FR_URL` points at another copy of the registry, or `off` leaves it out. komoot's public Photon is shared by everyone: it turns away an address that asks too much, so a busy server is better on its own Photon.
- **Your calendar, published**: Agenda's Réglages, « Sur tous vos appareils », « Publication » gives each person their own secret address, `https://unlease.example.org/ical/<secret>.ics`, that Google Calendar (« Autres agendas », « À partir de l'URL »), Apple Calendar or Thunderbird can subscribe to. It is read-only and holds your own events (not your subscriptions, nor what is in the bin); in a description, a mention reads as the contact's name or, for one of these events, its title, and any other (a note, a link, a page) as « … », so the address tells nothing of your other apps. « Nouvelle adresse » makes a new one and the old one stops working. It is the one address the server answers without the token: if your proxy only lets `/api` and the apps through, let `/ical/` through too.
- **Reminders in a browser** are Web Push notifications: the browser asks your permission, then your server sends each reminder through the browser's push service (Google's for Chrome, Mozilla's for Firefox, Apple's for Safari), encrypted so that service cannot read it, on the minute. It needs HTTPS, and the server's clock set right (NTP; Docker uses the host's). On Android, the APK rings its reminders itself, offline, on the minute; it checks the server for new ones every hour with the app closed. If they come late on a phone, its Réglages show « Notifications à l'heure » with what to change (a battery set to « Restreinte », a maker's battery saver).

## Instagram and Facebook links

Instagram and Facebook show a server little of a post: a login wall, or a clipped description at best, and Meta's oEmbed no longer gives a post's text, author or picture. With an access token from Meta (Carnet's Administration, « Instagram et Facebook », or the setup's Claude step), the server reads a post through Meta's official Graph API instead, and Claude reads that:

- **Instagram**: a post, reel or carousel of a **professional account** (Business or Creator) among its latest 200: the whole caption, the date, likes, comments and views, the author and their followers, and its pictures (a video's cover, every picture of a carousel). Meta's API has no lookup by address: the server finds the author's username in the address (`instagram.com/<user>/p/…`) or in the post's page, then the post among the account's latest. A personal or private account, a story, an older post, or a post whose author the page does not name is read from its page as before.
- **Facebook**: a post, video, reel or photo whose address carries its id, when the token may open it: in practice your own Pages'. Another Page's public posts need Meta's « Page Public Content Access », granted only after an App Review and a business verification; without it they are read from their pages as before.

Making the token, once (a token that never expires):

1. Your Instagram account is professional (Business or Creator) and linked to a Facebook Page (Instagram, **Settings**, **Account type and tools**; then the Page's **Linked accounts**).
2. On [developers.facebook.com](https://developers.facebook.com/apps/), **Create app**, type **Business**, attached to your business portfolio; add **Instagram** (API setup with Facebook Login). In the app's **Settings**, **Advanced**, leave « Require app secret » off: the server sends the token alone.
3. In [Business settings](https://business.facebook.com/settings), **Users**, **System users**: add one, then **Assign assets**: the app, the Page and the Instagram account.
4. **Generate new token** for that app, expiry **Never**, with `instagram_basic`, `pages_show_list` and `pages_read_engagement` (and `business_management` if Meta lists it). Paste it in the Administration: the server finds the Instagram account through the Page, looks it up through itself, and keeps the token only if all of it works.

A user token from the Graph API Explorer works too, but expires (about 60 days once extended): the Administration shows its date, warns two weeks before, and says so if Meta refuses the token later; links are then read from their pages until you paste a new one. Meta limits an app to about 200 calls an hour for each person using it; the server makes a few calls for a post (one for each 50 posts of the account it looks through), and rests an hour when Meta says the app is near its limit. An Instagram Login token (starting with `IG`) is accepted when Meta lets it look accounts up, but opens no Facebook.

## Strava in Sport

Sport can bring each person's Strava activities in as sessions (a run, a ride, a swim, a hike, with its time, distance and climb), read by the server every 15 minutes. It goes through one Strava API application for the whole server, made once by an admin:

1. On [strava.com/settings/api](https://www.strava.com/settings/api), create an application (Strava asks for a Strava subscription to create one). Any name, category and website; as **Authorization Callback Domain**, the host your apps reach the server at (`unlease.example.org`, without `https://` or a path; `localhost` while trying it out).
2. In any app's Administration, « Application Strava » (under Sport), paste its **Client ID** and **Client Secret**: the server tries them at Strava before keeping them.
3. Each person then opens Sport's Réglages, « Sur tous vos appareils », « Strava », and presses « Se connecter à Strava »: Strava asks them to allow it, then sends their browser back to the server's `/strava/callback` and on to the app. Strava sends the browser, never a request of its own, so a server on your LAN or behind a VPN works: the address only has to be the one the device uses. If your proxy lets only `/api` and the apps through, let `/strava/callback` through too.

A new Strava application has room for one athlete, its owner. For the others of the household, raise it to 10 on the same page (Strava's self-serve upgrade); beyond that Strava reviews the application. Strava allows an application 100 readings every 15 minutes and 1 000 a day: each person costs one every 15 minutes, and their first import one per 200 activities, so a household stays far below.

What Sport keeps: each activity's name, sport, start, length, distance and climb, as a session of its own that the person can change or delete like any other; a session deleted or binned is never brought back, and an activity already logged in Sport at the same time is left out. « Déconnecter Strava » revokes the access at Strava; the sessions already imported stay, and « Effacer des données » or the bin removes them. Strava's [API agreement](https://www.strava.com/legal/api) binds whoever runs the application: among other things, Strava's data may only be shown to its own athlete, and never handed to an AI. Unlease never sends an imported session to Claude. The agreement also limits how long data obtained through the API is kept, and asks for it to be deleted when an athlete withdraws their consent: these sessions are your own activities on your own server, but if that matters to you, delete them when you disconnect.

## Your colours in Seafile, Seerr and Immich

The apps can give the services beside them the colours and background chosen on a device: a stylesheet made from them, by day and at night where the service has both. In Réglages, under the background's choices (and in the first run's appearance step), « Habiller vos autres services… » ("Style your other services…") shows the three, each with its copy button. Copy it again after changing the colours.

- **Seafile** (13 and 14): System Admin, Settings, Branding. Paste it in "Custom CSS" and save it with the tick button beside the box (leaving the box without it drops the paste), then tick "Use custom CSS". Reload the page. Under its stylesheet come three pictures in the same colours, each uploaded in that same Branding section with its "Change" button: « Logo » (a folder drawn like Carnet's mark, on its pebble in your primary colour, square; Seafile shows it 32 pixels high in its header and 40 on its login page, and stretches it only in that settings page's preview), « Favicon » (an ICO at 16, 32 and 48 pixels) and « Fond de connexion » for "Login background image" (2400 × 1600, your background as it is by day, since Seafile shows its login page light to anyone signed out). Make them again after changing the colours.
- **Immich**: Administration, Settings, Theme Settings (`/admin/system-settings?isOpen=theme`), "Custom CSS", then Save. An Immich configured by a file has the field disabled: put the CSS in the file's `theme.customCss`.
- **Seerr** has no such setting yet, so the stylesheet reaches it from outside. For one browser, an extension such as Stylus ("Write style for" Seerr's address, paste, save). For everyone, your reverse proxy: save the CSS as a file beside it and have it linked from every page, for nginx:

  ```nginx
  location = /unlease/seerr.css {
      alias /etc/nginx/unlease/seerr.css;
      types { } default_type text/css;
      add_header Cache-Control "no-cache";
  }

  location / {
      proxy_pass http://127.0.0.1:5055;
      # ... your usual proxy_set_header lines ...
      proxy_set_header Accept-Encoding "";   # sub_filter needs Seerr's pages uncompressed
      sub_filter '</head>' '<link rel="stylesheet" href="/unlease/seerr.css"></head>';
      sub_filter_once on;
  }
  ```

  It needs nginx's `sub_filter` module (`nginx -V` lists `--with-http_sub_module`). In Nginx Proxy Manager, add the `location /` lines in a custom location `/`, not in the Advanced tab: there, the `location /` it generates sets headers of its own, which cancel the `Accept-Encoding` line.

## Settings

Most of Unlease is set from the apps. The environment holds what must be known at start:

| Variable | Default | |
| --- | --- | --- |
| `UNLEASE_TOKEN` | required | The server key: it makes the first account, and opens the first account's data for a device from before accounts. 32 random characters at least (`openssl rand -hex 32`); a shorter one is warned about at start. |
| `TZ` | `UTC` | The time zone photos are named in, in the drive and in backups (`2026-10-26 14.03.12.jpg`). |
| `UNLEASE_VERSION` | the release's own | (Compose only) the image tag to run: a release such as `0.2.0` ([UPGRADING.md](UPGRADING.md)). |
| `UNLEASE_CORS_ORIGINS` | none | Only for web apps hosted on another origin (below). |
| `UNLEASE_TRUSTED_PROXY_HEADER` | none: the connection's address | Behind a reverse proxy, the header it sets to the client's address, for the brake on wrong tokens: `cf-connecting-ip`, `x-real-ip` or `x-forwarded-for` ([above](#the-clients-address)). |
| `UNLEASE_CLAUDE_EFFORT` | `low` | How hard Claude thinks per link: `low`, `medium`, `high`, `xhigh`, `max`. |
| `UNLEASE_ANALYSIS_CONCURRENCY` | `2` | Links read at once (1 to 16). |
| `UNLEASE_PLACES_URL` | `https://photon.komoot.io` | Where the places offered as you type an event's place or a contact's address are found: a [Photon](https://github.com/komoot/photon) server (komoot's public one, or your own, even on your LAN), or `off`. |
| `UNLEASE_PLACES_FR_URL` | `https://data.geopf.fr/geocodage` | France's address registry, asked beside Photon for a search in France (the Base Adresse Nationale's [geocoding API](https://geoservices.ign.fr/documentation/services/services-geoplateforme/geocodage)), or `off`. |
| `ANTHROPIC_API_KEY`, `UNLEASE_CLAUDE_MODEL`, `UNLEASE_MONTHLY_BUDGET_USD` | none, `claude-opus-5-5`, `15` | Fallbacks while the apps have set nothing. |
| `UNLEASE_DATA_DIR`, `UNLEASE_WEB_DIR`, `PORT` | `/data`, `/app/web`, `8080` | Set by the image; change them only when running the server outside it. |

`server/README.md` documents the API and every route.

## Your data

Everything lives in the `/data` volume:

- `unlease.sqlite`: the server's accounts (passwords as Argon2id hashes, devices as hashes of their tokens), every setting (the Claude key, the S3 secret, the Seafile token, the Seerr key and the Immich key included: protect the volume), and the first account's records, every app's, whether it is on or not.
- `users/<id>/records.sqlite`: each other person's records, with `users/<id>/backups/` beside it.
- `blobs/`: everyone's photos, page files and the pictures kept from links (originals move to Seafile when the drive is set: the first account's under the folder you chose, each other person's under `Personnes/<username>/`).
- `backups/`: a consistent copy of the database each day, the last few kept.

### The storage class of S3 backups

What the server sends to S3 can go in a cheaper storage class, chosen in the same place as the bucket (the first run's « Sauvegarde sur S3 » or Administration). The apps offer what your provider has, read from the service address: on Scaleway Standard, « Accès rare, une zone » (One Zone - IA) and Glacier; on AWS Standard, Standard-IA, Glacier Instant Retrieval, Glacier and Deep Archive; on any other store Standard and Glacier. Whatever you pick is tried on the bucket (a small file sent in it, then deleted) before it is kept, so a class your store refuses says so at once. A new class applies to what is sent from then on: what is already on S3 keeps its own.

Glacier and Deep Archive cost the least to keep, but S3 must bring a file out of them before anyone can read it, which takes hours (up to 48 for Deep Archive). Restoring such a backup asks S3 to bring out the snapshot and every cold file at once, and says so: run the same restore again a few hours later (each file stays readable 7 days). A download of a cold snapshot works the same way. Some providers bill a minimum storage period for their cold classes (90 days for Glacier on AWS, for example), and deleting earlier still costs that period: set « Sauvegardes gardées » at least that long, or the daily pruning pays for days nobody keeps.

Back up `backups/` and `blobs/`, never the live `unlease.sqlite` (a copy taken while it is written may not open), or let the server's own S3 backup do it: a readable archive each time (`unlease.json` with everyone's records and accounts, plus each app's Markdown under its folder, each other person's under `Personnes/<username>/`: Carnet's notes and collections, Pages' pages) and each file once. A server restored from nothing brings its people back too, with their passwords. Any backup restores from Administration, from S3 or from a downloaded archive, merged into what is there or rolled back to it.

## Upgrading

Set `UNLEASE_VERSION` in `.env` to the new release, then `docker compose pull && docker compose up -d`, the server before the apps (a newer app may send fields an older server would drop). [UPGRADING.md](UPGRADING.md) has the steps, the version tags (`0.2.0`, `0.2`, `latest`, `edge`) and how to go back.

## Hosting the web apps elsewhere

The web apps are plain static files. To serve them from a static host (Cloudflare Pages, Netlify, an nginx of your own), build them from the repository's root (`npm ci && npm run build -w web`, output `web/dist`: one folder per app, `notes/`, `pages/`, `contacts/`, `agenda/`, `clock/`), make the host answer an unknown path under `/notes/` with `notes/index.html` (the same for `/pages/`) and send `/` to `/notes`, send the headers in `web/dist/_headers` (`web/dist/_redirects` does the rest on Cloudflare Pages), and allow that origin on the server: `UNLEASE_CORS_ORIGINS=https://apps.example.org`. The setup's first screen then asks for the server's address.

## Without a public address

On a LAN only, the web apps work over plain HTTP from a browser on that LAN (without its offline copy), but the Android apps need HTTPS. A private mesh with certificates (Tailscale's HTTPS, a VPN to your home with a reverse proxy and a certificate for a name it resolves) works the same as a public address.

The Android apps trust only the certificate authorities Android ships with, not one you made yourself: give the server a certificate from a public authority for a name you own (Let's Encrypt's DNS challenge issues one for a name that only your LAN resolves), or use Tailscale's.

Away from home with the VPN off, every app keeps working on what it holds: what you write waits on the device, and nothing is dropped however long the server stays out of reach. The sync dot turns amber and says how many changes wait, that they are safe on this device, and when the last sync got through. Then:

- **On Android**, each app sends what waits even while it is closed: soon after you leave it, again with a growing wait until the server takes it, every 15 minutes while a network is there, and a few seconds after any network comes up, your VPN included. Photos and files go up the same way. A battery set to « Restreinte » (the app's page in Android's settings, **Battery**), Data Saver on mobile data, a maker's battery saver or a force stop holds that back until you open the app again. Each app tells you when it is held back: a message when you open it (once a day), and « Synchronisation en arrière-plan » in its Réglages and in Administration › Serveur, whose rows open the right page of Android's settings and say what to choose (« Optimisée » or « Sans restriction » for the battery; unrestricted data usage for Data Saver).
- **In a browser**, an app sends what waits while it is open, and from a hidden tab every minute and when the network comes back; a closed tab keeps it (the browser is asked to keep the apps' storage for good) and sends it the next time you open the app.

## Without internet access

The server needs nothing from the internet to run: no account, no licence check; it reaches out only for the features listed below. Bring the image in from a machine that has internet, the same release as the two files:

```bash
# On a machine with internet
docker pull ghcr.io/stephenprn/unlease:0.2.0
docker save ghcr.io/stephenprn/unlease:0.2.0 -o unlease-0.2.0.tar
curl -fsSLO https://github.com/stephenprn/unlease/releases/download/v0.2.0/docker-compose.yml
curl -fsSL -o example.env https://github.com/stephenprn/unlease/releases/download/v0.2.0/example.env

# On the server, with the three files copied over
docker load -i unlease-0.2.0.tar
cp example.env .env    # then set UNLEASE_TOKEN as in Run it
docker compose up -d
```

The APKs come from the same release page, copied to the phones (a USB cable, a shared folder) and opened there.

Everything you write, sync, search, back up to an S3 or a Seafile on your network, and restore works without internet. What reads the outside does not work without it: Claude (reading links, answering questions), a link's page and pictures, Agenda's subscribed calendars, public holidays and weather, Clock's weather as an alarm rings, Sport's Strava activities, and the places offered as you type an address (point `UNLEASE_PLACES_URL` at your own Photon and set `UNLEASE_PLACES_FR_URL` to `off`, or turn them off). The certificate for the Android apps is the one part to fetch from outside ([above](#without-a-public-address)); browsers on the LAN need none.
