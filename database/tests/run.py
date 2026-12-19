"""Run against a fresh disposable PostgreSQL database with local psql."""
import os
from pathlib import Path
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
BASE = ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1"]
CALL = """
select place_code from odak.create_reservation(
  gen_random_uuid(), 'toplanti', (now() at time zone 'Europe/Istanbul')::date + 2,
  '14:00', 60, 1);
"""


def psql(*args, **kwargs):
    return subprocess.run(BASE + list(args), check=True, text=True,
                          encoding="utf-8", timeout=20, **kwargs)


def main():
    if os.environ.get("PGHOST") not in {"localhost", "127.0.0.1", "::1"}:
        sys.exit("Set PGHOST explicitly to a loopback address.")
    name = os.environ.get("PGDATABASE", "")
    if not name.startswith("odak_test_"):
        sys.exit("PGDATABASE must name a fresh disposable odak_test_ database.")
    os.environ["PGCLIENTENCODING"] = "UTF8"
    paths = [ROOT / "tests/auth_fixture.sql", *sorted((ROOT / "migrations").glob("*.sql")),
             ROOT / "seed.sql", ROOT / "tests/reservation_rules.sql"]
    existing = psql("-c", "select to_regnamespace('odak') is not null or to_regnamespace('auth') is not null",
                    capture_output=True)
    if existing.stdout.strip() != "f":
        sys.exit("Database already contains application or Auth objects.")
    for path in paths:
        psql("-f", str(path))
    print("PASS: migration, seed, business rules and access checks")

    psql("-c", "update odak.places set active=false where code in ('T-02','T-03')")
    base_env = os.environ.copy()
    with subprocess.Popen(
        BASE + ["-c", "begin; set local role odak_booking_writer;" + CALL + "select pg_sleep(5); commit;"],
        env={**base_env, "PGAPPNAME": "odak_concurrency_a"}, stdout=subprocess.PIPE,
        stderr=subprocess.PIPE, text=True, encoding="utf-8"
    ) as first:
        deadline = time.monotonic() + 4
        while time.monotonic() < deadline:
            observed = psql("-c", """
                select count(*) from pg_stat_activity where application_name = 'odak_concurrency_a'
                and wait_event = 'PgSleep'
            """, capture_output=True)
            if observed.stdout.strip() == "1":
                break
            time.sleep(0.1)
        else:
            raise RuntimeError("Could not observe the first transaction before commit.")

        second = subprocess.run(
            BASE + ["-c", "set lock_timeout = '800ms'; set role odak_booking_writer;" + CALL],
            capture_output=True, text=True, encoding="utf-8", timeout=10,
            env={**base_env, "PGOPTIONS": "-c lc_messages=C"}
        )
        if second.returncode == 0 or "lock timeout" not in second.stderr:
            raise RuntimeError("Second reservation did not wait on the concurrent transaction.")
        stdout, stderr = first.communicate(timeout=10)
        if first.returncode or "T-01" not in stdout:
            raise RuntimeError(f"First reservation failed: {stderr}")

    result = subprocess.run(
        BASE + ["-c", "set role odak_booking_writer;" + CALL],
        capture_output=True, text=True, encoding="utf-8", timeout=10
    )
    if result.returncode == 0 or "no_available_place" not in result.stderr:
        raise RuntimeError("Second reservation was not rejected after commit.")
    print("PASS: real parallel lock and rejection of overlapping reservation")


if __name__ == "__main__":
    main()
