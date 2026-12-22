"""Only the reviewed profile may be bundled, even when the ROM hash matches."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from build import ROOT, mouse_ports, verified_catalog


class CatalogTests(unittest.TestCase):
    def test_publication(self):
        catalog = verified_catalog(ROOT)
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'profiles').mkdir()
            keys = json.loads((ROOT / 'profiles/verified.json').read_text())
            reports = {key: 'test.md' for key in keys}
            (root / 'profiles/verified.json').write_text(json.dumps(reports))
            native = root / 'profiles/mice.json'
            native.write_text((ROOT / 'profiles/mice.json').read_text())
            path = root / 'profiles/catalog.json'
            path.write_text(json.dumps(catalog))
            with self.assertRaisesRegex(ValueError, 'verification report'):
                verified_catalog(root)
            (root / 'test.md').write_text('Test report')
            self.assertEqual(verified_catalog(root), catalog)
            self.assertEqual(mouse_ports(root), mouse_ports(ROOT))
            hints = json.loads(native.read_text())
            hints['profiles'][0]['port'] = 3 - hints['profiles'][0]['port']
            native.write_text(json.dumps(hints))
            with self.assertRaisesRegex(ValueError, 'verification report'):
                mouse_ports(root)
            catalog['profiles'][0]['clickFrames'] += 1
            path.write_text(json.dumps(catalog))
            with self.assertRaisesRegex(ValueError, 'verification report'):
                verified_catalog(root)
            path.write_text('{"status":"unverified","candidate":{}}')
            with self.assertRaisesRegex(ValueError, 'pointing catalog'):
                verified_catalog(root)


if __name__ == '__main__':
    unittest.main()
