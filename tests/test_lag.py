"""Real YouTube reports its clock late (about every 250 ms, and stale right after a seek).
These checks run the fake player in that lagging mode."""
import asyncio, sys
from playwright.async_api import async_playwright
from helpers import FAKE_YT, server, add_youtube_lesson, state, clear_log, pauses, seeks, Checker

async def main():
    c = Checker('lagging clock')
    with server() as url:
        async with async_playwright() as p:
            b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 1280, 'height': 800})
            errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.add_init_script(FAKE_YT); await pg.goto(url); await pg.wait_for_timeout(300)
            await add_youtube_lesson(pg)
            await pg.evaluate("window.__lag = true")

            async def key(k, wait):
                await clear_log(pg); await pg.keyboard.press(k); await pg.wait_for_timeout(wait); return await state(pg)

            s = await key('Space', 3400)
            ps = pauses(s)
            c.ok(len(ps) == 1 and 3.38 <= ps[0] <= 3.53, f"a line pauses at its end without spilling into the next line (pauses {ps})")
            await key('Shift+Digit3', 100)
            s = await key('Numpad1', 9900)
            sk = [round(x, 2) for x in seeks(s)]
            c.ok(sk.count(0.5) == 3, f"Repeat 3x really plays the line 3 times (seeks {sk})")
            ps = pauses(s)
            c.ok(len(ps) == 1 and 3.38 <= ps[0] <= 3.53, f"...then pauses once at the line's end (pauses {ps})")
            await key('Shift+Digit1', 100)
            s = await key('Numpad9', 4800)
            lg = [x for x in s['log'] if x.startswith('rate')]
            c.ok(lg == ['rate 0.75', 'rate 1'], f"slow replay asks for 0.75x (a speed YouTube has), then goes back to 1x ({s['log']})")
            # several lines in a row: none may run more than 60 ms past its end
            over = []
            for i in range(3):
                s = await key('Space', 3400); over += [round(x - (3.5 + 3 * (i + 1)), 3) for x in pauses(s)]
            c.ok(over and all(-0.2 <= o <= 0.06 for o in over), f"lines stop on time with the lagging clock (overshoot s: {over})")
            c.ok(not errs, f"no page errors {errs}")
            await b.close()
    return c.done()

if __name__ == '__main__': sys.exit(asyncio.run(main()))
