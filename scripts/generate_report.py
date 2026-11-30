#!/usr/bin/env python3
"""Render an evidence JSON into a Markdown report."""

import json
import sys
from pathlib import Path

def read_json(path):
    """the JSON of a file — or one line on stderr and exit 2, never a traceback (scripts/lib/input.js for the JavaScript)"""
    name = Path(sys.argv[0]).name
    try:
        return json.loads(Path(path).read_text(encoding='utf-8'))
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

USAGE = 'Usage: generate_report.py <evidence.json> <report.md>'
# `--help` anywhere on the line: the usage on stdout, exit 0, and nothing else runs — as every
# script of this collection answers (scripts/lib/usage.js for the JavaScript ones)
if '--help' in sys.argv[1:] or '-h' in sys.argv[1:]:
    print(USAGE)
    sys.exit(0)


def section(title, body):
    return f"## {title}\n\n{body.strip()}\n"


def bullets(items):
    if not items:
        return '- none'
    return '\n'.join(f'- {item}' for item in items)


def main():
    if len(sys.argv) != 3:
        print(USAGE, file=sys.stderr)
        return 1

    evidence = read_json(sys.argv[1])
    report_path = Path(sys.argv[2])

    content = []
    content.append(f"# {evidence.get('title', 'JS Reverse Report')}\n")
    content.append(section('Target Context', bullets([
        f"task_type: {evidence.get('task_type', 'unknown')}",
        f"target_url: {evidence.get('target_url', 'unknown')}",
        f"target_action: {evidence.get('target_action', 'unknown')}",
    ])))
    content.append(section('Verified Findings', bullets(evidence.get('verified_findings', []))))
    content.append(section('Inferred Findings', bullets(evidence.get('inferred_findings', []))))
    content.append(section('Unknowns', bullets(evidence.get('unknowns', []))))
    content.append(section('Artifacts', bullets(evidence.get('artifacts', []))))
    content.append(section('Validation', bullets(evidence.get('validation', []))))

    report_path.write_text('\n'.join(content), encoding='utf-8')
    print(f'wrote {report_path}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
