# Decisions

D-LOCAL: Local-only until auth + TLS are in place. Hosts bound to 127.0.0.1. Ports 3417/8417/5417 via env. AWS hosting is a later, separate task.

D-LOCAL-2: Postgres credentials come from env; defaults are local-dev only.
