#!/bin/sh
set -eu
# Runs only for a brand-new Docker database volume. psql quotes the password as
# a SQL literal; it never appears in the command line or this repository.
psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set ON_ERROR_STOP=1 <<'SQL'
\getenv app_password APP_DATABASE_PASSWORD
CREATE ROLE nfc LOGIN PASSWORD :'app_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
ALTER DATABASE nfc_auth OWNER TO nfc;
ALTER SCHEMA public OWNER TO nfc;
SQL
