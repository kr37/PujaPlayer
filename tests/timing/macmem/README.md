# What a long recording does to the app's memory (a Mac)
Release builds of the shell with an identifier, a name and a HOME of their own, updates off, run beside the real app. The page is
the real page with hook.js put before init(): it takes scripts from orders.py (127.0.0.1:8899) and runs them in the page's scope.
The shell's changes (choosers answered from a file, a script run with a press, updates off) are shell-audit.patch.
Set-up, in /tmp/pp-stab: page/ (a clone of dev), shell/ (a clone of desktop at b5e85bd with the patch; npm ci; node copy-app.mjs),
audit.conf.json (identifier com.pujaplayer.audit, productName "PujaPlayer Audit", beforeBuildCommand "", no deep links, no file
associations, no updater artifacts), run/, syncdata/. A sync server: in page/, SYNC37_DATA_DIR=../syncdata PHP_CLI_SERVER_WORKERS=4
php -d post_max_size=100M -d upload_max_filesize=100M -S 127.0.0.1:8877, and php sync.php create <name> Audit "test passphrase number auditlib".
- make-recordings.sh: a WAV and an MP3 of 255:47. make-files.sh: 30 MP3s of 20 MB.
- page.sh <commit|work> <name>: an app with that page, in apps/<name>. start.sh <name>, stop.sh. run.sh 'return ...': one script.
- sampler.py <app pid> <file>: the footprint of the app and WebKit's processes, twice a second. snap.py: footprint and vmmap at each 300 MB.
- driver.py first set b c ids h i m: the steps (LIB=<library> for i). table.py, rest.py (a minute and five minutes after), curve.py <step>.
- check-backup.py <home>, check-server.py <home> <library>: byte for byte.
- isolate.py A B D C: the backup's calls alone. ways.sh <app> <way...> with resend.py: 1.7 GB sent in other ways, each from a fresh app.
- sink.py, then pieces.py 1 3 A D E ...: sending's calls alone, one thing changed at a time.
Traps: start the order server afresh with each app; a hidden window slows timers to one a second; don't make 8 MB arrays to rouse
the collector (the page went to 9 GB); a trial of 40 pieces in 5 s says nothing: send the whole 1.7 GB, and start each way from a fresh page.
