#!/usr/bin/env python3
"""Generate bounded D1 SQL statements to seed one approved kit PDF offline."""
import argparse
from pathlib import Path
from uuid import uuid4

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('name', choices=['core-standard', 'core-large'])
parser.add_argument('pdf', type=Path)
args = parser.parse_args()

try:
    with args.pdf.open('rb') as source:
        pdf = source.read(1_900_001)
except OSError as exc:
    parser.error(str(exc))
if not pdf.startswith(b'%PDF-') or len(pdf) > 1_900_000:
    parser.error('Input must be a PDF of at most 1,900,000 bytes')

# Scratch data is published to files only once a complete BLOB is assembled.
table = 'kit_pdf_seed_' + uuid4().hex
print(f"CREATE TABLE {table} (data BLOB NOT NULL);")
print(f"INSERT INTO {table}(data) VALUES (X'');")
for offset in range(0, len(pdf), 32_000):
    chunk = pdf[offset:offset + 32_000].hex()
    print(f"UPDATE {table} SET data=CAST(data || X'{chunk}' AS BLOB);")
print(f"INSERT INTO files(name,data) SELECT '{args.name}',data FROM {table} WHERE length(data)={len(pdf)} "
      "ON CONFLICT(name) DO UPDATE SET data=excluded.data;")
print(f"DROP TABLE {table};")
