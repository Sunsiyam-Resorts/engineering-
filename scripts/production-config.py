#!/usr/bin/env python3
"""Prepare and validate private production settings without printing secrets."""
import argparse
import ipaddress
import os
from pathlib import Path
import re
import secrets
from urllib.parse import urlsplit, unquote

ROOT = Path(__file__).resolve().parent.parent


def read_env(path):
    result = {}
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith('#'):
            continue
        if '=' not in line:
            raise ValueError('Environment file has an invalid line')
        name, value = line.split('=', 1)
        if name in result:
            raise ValueError('Duplicate environment setting: ' + name)
        result[name] = value.strip().strip('"').strip("'")
    return result


def validate(env):
    origin = urlsplit(env.get('APP_ORIGIN', ''))
    if (origin.scheme != 'https' or not origin.hostname or origin.username or
            origin.password or origin.path or origin.query or origin.fragment):
        raise ValueError('APP_ORIGIN must be an exact HTTPS origin without a trailing slash')
    if env.get('RP_ID') != origin.hostname:
        raise ValueError('RP_ID must match the deployment hostname')
    for name in ('CARD_NUMBER_KEY', 'INTEGRATION_ENCRYPTION_KEY'):
        if not re.fullmatch(r'[a-fA-F0-9]{64}', env.get(name, '')):
            raise ValueError(name + ' must contain 64 hex characters')
    cidr = ipaddress.ip_network(env.get('TRUSTED_PROXY_CIDR', ''), strict=True)
    if cidr.prefixlen == 0 or cidr.is_multicast or cidr.is_unspecified:
        raise ValueError('Trust only the actual reverse proxy IP or subnet')
    ipaddress.ip_address(env.get('BIND_IP', ''))
    if not 1024 <= int(env.get('PUBLIC_PORT', '0')) <= 65535:
        raise ValueError('PUBLIC_PORT must be between 1024 and 65535')
    if not re.fullmatch(r'[a-zA-Z0-9_.-]+', env.get('RELEASE_TAG', '')):
        raise ValueError('RELEASE_TAG must be a valid Docker tag')
    db = urlsplit(env.get('DATABASE_URL', ''))
    password = env.get('APP_DATABASE_PASSWORD', '')
    if not re.fullmatch(r'[a-fA-F0-9]{64}', password):
        raise ValueError('APP_DATABASE_PASSWORD must contain 64 random hex characters')
    if not re.fullmatch(r'[a-fA-F0-9]{64}', env.get('POSTGRES_PASSWORD', '')) or env['POSTGRES_PASSWORD'] == password:
        raise ValueError('Use a separate random PostgreSQL administrator password')
    if (db.scheme != 'postgresql' or db.hostname != 'postgres' or db.port != 5432 or
            db.username != 'nfc' or db.path != '/nfc_auth' or unquote(db.password or '') != password):
        raise ValueError('DATABASE_URL must use the private postgres service and matching password')
    if env.get('REDIS_URL') != 'redis://redis:6379/0':
        raise ValueError('REDIS_URL must use the private redis service')


def prepare(args):
    source = read_env(args.source)
    card_key = source.get('CARD_NUMBER_KEY') or source.get('CARD_NUMBER_TEST_KEY', '')
    integration_key = source.get('INTEGRATION_ENCRYPTION_KEY', '')
    integration_file = args.source.parent / '.env.integration'
    if not integration_key and integration_file.is_file():
        integration_key = integration_file.read_text().strip()
    # A new integration key is safe only when no prior key exists. Restoring an
    # encrypted database requires the original key; operators must verify that.
    if not integration_key:
        raise ValueError('Existing integration key missing; restore it before preparing existing data')
    env = read_env(ROOT / 'deploy/production.env.example')
    origin = urlsplit(args.origin)
    password = secrets.token_hex(32)
    env.update(APP_ORIGIN=args.origin, RP_ID=origin.hostname or '',
               TRUSTED_PROXY_CIDR=args.proxy_cidr, BIND_IP=args.bind_ip,
               PUBLIC_PORT=str(args.port), RELEASE_TAG=args.release_tag,
               CARD_NUMBER_KEY=card_key, INTEGRATION_ENCRYPTION_KEY=integration_key,
               POSTGRES_PASSWORD=secrets.token_hex(32), APP_DATABASE_PASSWORD=password,
               DATABASE_URL='postgresql://nfc:' + password + '@postgres:5432/nfc_auth')
    validate(env)
    args.file.parent.mkdir(parents=True, exist_ok=True)
    descriptor = os.open(str(args.file), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, 'w') as output:
        output.write('# Private production configuration. Never commit or paste in chat.\n')
        output.write(''.join(name + '=' + value + '\n' for name, value in env.items()))
    print('Prepared private production environment; original card and integration keys retained.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=('prepare', 'check'))
    parser.add_argument('--file', type=Path, default=ROOT / 'deploy/production.env')
    parser.add_argument('--source', type=Path, default=ROOT / 'backend/.env')
    parser.add_argument('--origin')
    parser.add_argument('--proxy-cidr')
    parser.add_argument('--bind-ip', default='0.0.0.0')
    parser.add_argument('--port', type=int, default=8080)
    parser.add_argument('--release-tag', default='preproduction')
    args = parser.parse_args()
    try:
        if args.action == 'prepare':
            if not args.origin or not args.proxy_cidr:
                raise ValueError('prepare requires --origin and --proxy-cidr')
            prepare(args)
        else:
            prepared = read_env(args.file)
            validate(prepared)
            for name in ('ORIGIN_TLS_CERT_FILE', 'ORIGIN_TLS_KEY_FILE'):
                tls_file = Path(prepared.get(name, ''))
                if not tls_file.is_absolute():
                    tls_file = ROOT / tls_file
                if not tls_file.is_file() or not tls_file.stat().st_size:
                    raise ValueError('Origin TLS material is missing')
                if name == 'ORIGIN_TLS_KEY_FILE' and tls_file.stat().st_mode & 0o077:
                    raise ValueError('Origin TLS key permissions must be private')
            if args.file.stat().st_mode & 0o077:
                raise ValueError('Environment file must have mode 600')
            if args.source.is_file():
                source = read_env(args.source)
                original = source.get('CARD_NUMBER_KEY') or source.get('CARD_NUMBER_TEST_KEY')
                if original and original != read_env(args.file).get('CARD_NUMBER_KEY'):
                    raise ValueError('Production card key differs from the existing enrollment key')
            print('Production settings valid; no secret values displayed. Verify proxy reachability on the host.')
    except (ValueError, OSError, OverflowError):
        # Avoid exception text that could include credential-bearing URLs or file contents.
        parser.exit(1, 'Production configuration failed validation or could not be written. Check values, permissions, and whether the file already exists.\n')


if __name__ == '__main__':
    main()
