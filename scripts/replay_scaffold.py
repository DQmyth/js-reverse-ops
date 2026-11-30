#!/usr/bin/env python3
"""Generate a Python replay script from an evidence JSON (base_url, path, method, sample_payload)."""

import json
import sys
from pathlib import Path

def read_json(path):
    """the JSON of a file — or one line on stderr and exit 2, never a traceback (scripts/lib/input.js for the JavaScript)"""
    name = Path(sys.argv[0]).name
    try:
        data = json.loads(Path(path).read_text(encoding='utf-8'))
    except UnicodeDecodeError:
        sys.stderr.write('%s: cannot read %s — it is not a text file\n' % (name, path))
        sys.exit(2)
    except OSError as err:
        reason = 'it does not exist' if isinstance(err, FileNotFoundError) else err.strerror or str(err)
        sys.stderr.write('%s: cannot read %s — %s\n' % (name, path, reason))
        sys.exit(2)
    except json.JSONDecodeError as err:
        sys.stderr.write('%s: cannot read %s — it is not JSON (%s)\n' % (name, path, err))
        sys.exit(2)
    # a record holds an object or an array: `null`, a number, a string or a boolean is said, not
    # read (v1.10.2; scripts/lib/input.js says the same for the JavaScript ones)
    if not isinstance(data, (dict, list)):
        kind = 'null' if data is None else 'a number' if isinstance(data, (int, float)) else 'a string' if isinstance(data, str) else 'a boolean'
        sys.stderr.write('%s: cannot read %s — it is JSON, but %s — a record holds an object or an array\n' % (name, path, kind))
        sys.exit(2)
    return data

USAGE = 'Usage: replay_scaffold.py <evidence.json> <output.py>'
# `--help` anywhere on the line: the usage on stdout, exit 0, and nothing else runs — as every
# script of this collection answers (scripts/lib/usage.js for the JavaScript ones)
if '--help' in sys.argv[1:] or '-h' in sys.argv[1:]:
    print(USAGE)
    sys.exit(0)

TEMPLATE = '''import json
import time
import hashlib
import requests

class ReverseReplay:
    def __init__(self, base_url):
        self.base_url = base_url.rstrip('/')
        self.session = requests.Session()
        self.session.headers.update({{
            "User-Agent": "Mozilla/5.0",
        }})

    def build_payload(self, raw_params):
        return raw_params

    def build_headers(self, payload):
        timestamp = str(int(time.time() * 1000))
        sign = self.generate_signature(payload, timestamp)
        return {{
            "Content-Type": "application/json",
            "timestamp": timestamp,
            "sign": sign,
        }}

    def generate_signature(self, payload, timestamp):
        material = json.dumps(payload, separators=(",", ":"), ensure_ascii=False) + timestamp
        return hashlib.sha256(material.encode("utf-8")).hexdigest()

    def request(self, method, path, raw_params):
        payload = self.build_payload(raw_params)
        headers = self.build_headers(payload)
        url = self.base_url + path
        if method.upper() == "GET":
            response = self.session.get(url, params=payload, headers=headers)
        else:
            response = self.session.post(url, json=payload, headers=headers)
        response.raise_for_status()
        return response.json()


if __name__ == "__main__":
    replay = ReverseReplay(base_url="{base_url}")
    sample = {sample_payload}
    print(json.dumps(replay.request("{method}", "{path}", sample), ensure_ascii=False, indent=2))
'''


def main():
    if len(sys.argv) != 3:
        print(USAGE, file=sys.stderr)
        return 1

    evidence = read_json(sys.argv[1])
    output = Path(sys.argv[2])

    base_url = evidence.get('base_url', 'https://example.com')
    path = evidence.get('path', '/api/example')
    method = evidence.get('method', 'POST')
    sample_payload = json.dumps(evidence.get('sample_payload', {'hello': 'world'}), ensure_ascii=False)

    output.write_text(
        TEMPLATE.format(base_url=base_url, path=path, method=method, sample_payload=sample_payload),
        encoding='utf-8',
    )
    print(f'wrote {output}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
