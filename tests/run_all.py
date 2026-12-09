"""Run every browser test: python tests/run_all.py"""
import asyncio, sys
import test_desktop, test_phone, test_lag, test_local_video
code = 0
for t in (test_desktop, test_phone, test_lag, test_local_video):
    print(f"\n== {t.__name__} =="); code |= asyncio.run(t.main())
sys.exit(code)
