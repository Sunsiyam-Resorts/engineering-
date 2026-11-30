import argparse
import importlib.util
from pathlib import Path
import tempfile
import subprocess
import sys
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / 'production-config.py'
spec = importlib.util.spec_from_file_location('production_config', SCRIPT)
config = importlib.util.module_from_spec(spec)
spec.loader.exec_module(config)


class ProductionSettingsTests(unittest.TestCase):
    def setUp(self):
        self.env = config.read_env(config.ROOT / 'deploy/production.env.example')
        self.env.update(MSGOWL_ACCESS_KEY='test-key', MSGOWL_SENDER_ID='Engineering',
                        INTEGRATION_ENCRYPTION_KEY='cd' * 32,
                        TRUSTED_PROXY_CIDR='203.0.113.10/32',
                        POSTGRES_PASSWORD='aa' * 32, APP_DATABASE_PASSWORD='ef' * 32,
                        DATABASE_URL='postgresql://nfc:' + 'ef' * 32 + '@postgres:5432/nfc_auth')

    def test_valid_origin_and_private_database(self):
        config.validate(self.env)

    def test_rejects_unrestricted_or_injected_proxy_trust(self):
        for cidr in ('0.0.0.0/0', '::/0', '203.0.113.10/32; allow all;', 'not-an-ip'):
            with self.subTest(cidr=cidr), self.assertRaises(ValueError):
                config.validate(dict(self.env, TRUSTED_PROXY_CIDR=cidr))

    def test_rejects_http_credentials_and_path_in_origin(self):
        for origin in ('http://engineering.example.com', 'https://a:b@engineering.example.com',
                       'https://engineering.example.com/', 'https://engineering.example.com/path'):
            with self.subTest(origin=origin), self.assertRaises(ValueError):
                config.validate(dict(self.env, APP_ORIGIN=origin))

    def test_rejects_database_outside_private_service_or_different_password(self):
        for url in ('postgresql://nfc:' + 'ef' * 32 + '@public.example.com:5432/nfc_auth',
                    'postgresql://nfc:wrong@postgres:5432/nfc_auth'):
            with self.subTest(url=url), self.assertRaises(ValueError):
                config.validate(dict(self.env, DATABASE_URL=url))

    def test_preserves_sms_settings_and_integration_key_and_never_overwrites(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / '.env'
            source.write_text('MSGOWL_ACCESS_KEY=test-key\nMSGOWL_SENDER_ID=Engineering\n')
            (root / '.env.integration').write_text('cd' * 32)
            destination = root / 'production.env'
            args = argparse.Namespace(source=source, file=destination,
                                      origin='https://engineering.example.com', proxy_cidr='203.0.113.10/32',
                                      bind_ip='0.0.0.0', port=8080, release_tag='test')
            before = source.read_bytes()
            config.prepare(args)
            prepared = config.read_env(destination)
            self.assertEqual(prepared['MSGOWL_ACCESS_KEY'], 'test-key')
            self.assertEqual(prepared['MSGOWL_SENDER_ID'], 'Engineering')
            self.assertEqual(prepared['INTEGRATION_ENCRYPTION_KEY'], 'cd' * 32)
            self.assertEqual(destination.stat().st_mode & 0o777, 0o600)
            self.assertEqual(source.read_bytes(), before)
            # HTTP-origin deployments must pass preflight without certificate files.
            checked = subprocess.run([sys.executable, str(SCRIPT), 'check',
                                      '--file', str(destination), '--source', str(source)],
                                     capture_output=True, text=True)
            self.assertEqual(checked.returncode, 0, checked.stderr)
            self.assertNotIn('ab' * 32, checked.stdout + checked.stderr)
            self.assertNotIn('cd' * 32, checked.stdout + checked.stderr)
            saved = destination.read_bytes()
            with self.assertRaises(FileExistsError):
                config.prepare(args)
            self.assertEqual(destination.read_bytes(), saved)

    def test_requires_existing_integration_key(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / '.env'
            source.write_text('MSGOWL_ACCESS_KEY=test-key\nMSGOWL_SENDER_ID=Engineering\n')
            with self.assertRaises(ValueError):
                config.prepare(argparse.Namespace(source=source))


if __name__ == '__main__':
    unittest.main()
