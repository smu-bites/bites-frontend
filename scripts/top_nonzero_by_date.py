#!/usr/bin/env python3
"""
Count non-zero instances in a CSV's value column per date and print the top N dates
(with their index in the first-seen unique-date order).

Defaults:
- Date column name: "date"
- Value column name: "value"
- Top N: 10
- Delimiter: auto-sniffed (comma fallback)
- Epsilon (non-zero threshold): 0.0 (strict non-zero)

Examples (Windows cmd):
  python scripts\top_nonzero_by_date.py public\predictions.csv --date-column date --value-column value --top-n 10
  python scripts\top_nonzero_by_date.py path\to\file.csv --date-column Day --value-column Score --top-n 5 --epsilon 1e-9
"""
from __future__ import annotations

import argparse
import csv
import io
import math
import os
import sys
from collections import defaultdict
from typing import List, Dict, Tuple


def parse_args(argv: list[str] | None = None):
    p = argparse.ArgumentParser(description="Count non-zero per date and print top N dates.")
    p.add_argument("csv_path", help="Path to the input CSV file")
    p.add_argument("--date-column", default="date", help="Name of the date column (default: date)")
    p.add_argument("--value-column", default="value", help="Name of the value column (default: value)")
    p.add_argument("--top-n", type=int, default=10, help="Number of top dates to display (default: 10)")
    p.add_argument("--delimiter", default=None, help="CSV delimiter; if omitted, will be sniffed (fallback ',')")
    p.add_argument("--encoding", default="utf-8", help="File encoding (default: utf-8)")
    p.add_argument("--epsilon", type=float, default=0.0, help="Treat abs(value) <= epsilon as zero (default: 0.0)")
    p.add_argument("--has-header", action="store_true", help="Force treat first row as header if sniffing fails")
    p.add_argument("--debug", action="store_true", help="Print two example non-zero values per date")
    return p.parse_args(argv)


def is_nonzero(raw: str, eps: float) -> bool:
    if raw is None:
        return False
    s = raw.strip()
    if s == "":
        return False
    try:
        v = float(s)
    except ValueError:
        # Non-numeric: treat as zero
        return False
    return math.fabs(v) > eps


def read_counts(
    csv_path: str,
    date_col: str,
    value_col: str,
    top_n: int,
    delimiter: str | None,
    encoding: str,
    epsilon: float,
    has_header_flag: bool,
    collect_examples: bool = False,
) -> Tuple[List[Tuple[str, int, int]], Dict[str, List[float]]]:
    if not os.path.exists(csv_path):
        raise FileNotFoundError(f"File not found: {csv_path}")

    counts = defaultdict(int)
    date_index: Dict[str, int] = {}
    order: List[str] = []  # first-seen order of unique dates
    examples: Dict[str, List[float]] = defaultdict(list)

    with open(csv_path, "rb") as raw:
        # Read a prefix for sniffer, handle BOM gracefully
        prefix = raw.read(4096)
        rest = raw.read()
        data = prefix + rest

    # Try to decode with given encoding; fallback to utf-8-sig to strip BOM
    text = None
    try:
        text = data.decode(encoding)
    except UnicodeDecodeError:
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            # Final fallback: latin-1
            text = data.decode("latin-1")

    buf = io.StringIO(text)

    # Dialect sniffing unless specified
    if delimiter is None:
        try:
            sample = text[:2048]
            dialect = csv.Sniffer().sniff(sample)
            delimiter_used = dialect.delimiter
            has_header = csv.Sniffer().has_header(sample)
        except Exception:
            delimiter_used = ","
            has_header = has_header_flag
    else:
        delimiter_used = delimiter
        # Try to detect header if not forced
        try:
            sample = text[:2048]
            has_header = csv.Sniffer().has_header(sample)
        except Exception:
            has_header = has_header_flag

    reader = csv.reader(buf, delimiter=delimiter_used)

    header = None
    if has_header:
        try:
            header = next(reader)
        except StopIteration:
            return []
        # Normalize header names: strip whitespace
        header = [h.strip() for h in header]
        try:
            d_idx = header.index(date_col)
        except ValueError:
            raise KeyError(f"Date column '{date_col}' not found in header: {header}")
        try:
            v_idx = header.index(value_col)
        except ValueError:
            raise KeyError(f"Value column '{value_col}' not found in header: {header}")
        for row in reader:
            if not row:
                continue
            # Pad short rows
            if len(row) <= max(d_idx, v_idx):
                continue
            date = row[d_idx].strip()
            val = row[v_idx]
            if date not in date_index:
                date_index[date] = len(order)
                order.append(date)
            if is_nonzero(val, epsilon):
                counts[date] += 1
                if collect_examples and len(examples[date]) < 2:
                    try:
                        examples[date].append(float(val))
                    except ValueError:
                        pass
    else:
        # No header: assume fixed positions: date at col 0, value at col 1 unless overridden by names that are digits
        # If user provided numeric column "names" like 0 and 1, allow that.
        try:
            d_idx = int(date_col)
            v_idx = int(value_col)
        except ValueError:
            # If non-numeric names but no header, default to 0 and 1
            d_idx = 0
            v_idx = 1
        for row in reader:
            if not row:
                continue
            if len(row) <= max(d_idx, v_idx):
                continue
            date = row[d_idx].strip()
            val = row[v_idx]
            if date not in date_index:
                date_index[date] = len(order)
                order.append(date)
            if is_nonzero(val, epsilon):
                counts[date] += 1
                if collect_examples and len(examples[date]) < 2:
                    try:
                        examples[date].append(float(val))
                    except ValueError:
                        pass

    # Prepare results: sort by count desc, then by date_index asc (stable first-seen)
    items = [(date, counts.get(date, 0), date_index.get(date, -1)) for date in order]
    items.sort(key=lambda x: (-x[1], x[2]))
    return items[:max(0, top_n)], examples


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    try:
        top_items, examples = read_counts(
            csv_path=args.csv_path,
            date_col=args.date_column,
            value_col=args.value_column,
            top_n=args.top_n,
            delimiter=args.delimiter,
            encoding=args.encoding,
            epsilon=args.epsilon,
            has_header_flag=args.has_header,
            collect_examples=args.debug,
        )
    except Exception as e:
        print(f"Error: {e}", file=sys.stderr)
        return 2

    if not top_items:
        print("No data found or no non-zero values detected.")
        return 0

    # Print results as simple table
    if args.debug:
        print("date\tcount_nonzero\tunique_date_index\texample_non_zero_1\texample_non_zero_2")
    else:
        print("date\tcount_nonzero\tunique_date_index")

    for date, cnt, idx in top_items:
        if args.debug:
            ex = examples.get(date, [])
            v1 = ex[0] if len(ex) > 0 else ""
            v2 = ex[1] if len(ex) > 1 else ""
            print(f"{date}\t{cnt}\t{idx}\t{v1}\t{v2}")
        else:
            print(f"{date}\t{cnt}\t{idx}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
