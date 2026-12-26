#!/bin/sh
# Runs when the container starts, and writes what can differ from place to place.

# VERSION replaces the version of the build, so that one image can play several versions.
cp /usr/share/nginx/html/config.json /tmp/config.json
wanted=$(printf %s "$VERSION" | tr -cd 'A-Za-z0-9.+_-')
[ -z "$wanted" ] || printf '{"version":"%s"}' "$wanted" > /tmp/config.json

# The web server also listens on IPv6, but it would not start with that on a machine that has none.
if [ -f /proc/net/if_inet6 ]; then
  for port in 8080 8888; do echo "listen [::]:$port;" > "/tmp/ipv6-$port.conf"; done
fi
