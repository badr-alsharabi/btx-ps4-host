BTX Host — plain static site (no build step, no Node.js)

Run: upload/extract this folder anywhere and open index.html through any
HTTP server (GitHub Pages, Netlify, SHTTPS, python -m http.server ...).

Offline install: needs HTTPS or http://localhost (browser rule for service
workers). On plain http://<LAN-IP> the site works normally and the install
button reports that it is not supported there.

Configure button scripts : BUTTON_SCRIPTS at the top of main.js
Files cached offline      : PRECACHE list in sw.js
After editing any file    : bump VERSION in sw.js and CACHE_NAME in main.js
