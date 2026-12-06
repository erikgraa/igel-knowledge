#!/bin/sh
# nginx serves the site; the alerts service runs beside it and is restarted if it stops.
(while true; do python3 /app/scripts/alerts_api.py; echo "alerts api exited; restarting in 5s" >&2; sleep 5; done) &
exec nginx -g 'daemon off;'
