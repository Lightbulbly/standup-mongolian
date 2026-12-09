"""Desktop: line-by-line playback and number-pad shortcuts (fake YouTube player)."""
import asyncio, sys
from playwright.async_api import async_playwright
from helpers import FAKE_YT, server, add_youtube_lesson, state, clear_log, pauses, seeks, Checker

async def main():
    c = Checker('desktop')
    with server() as url:
        async with async_playwright() as p:
            b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 1280, 'height': 800})
            errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.add_init_script(FAKE_YT); await pg.goto(url); await pg.wait_for_timeout(300)
            await add_youtube_lesson(pg)

            async def key(k, wait):
                await clear_log(pg); await pg.keyboard.press(k); await pg.wait_for_timeout(wait); return await state(pg)

            s = await key('Space', 3400)   # plays from 0, pauses at end of line 1 (3.5 s)
            c.ok(any(abs(x - 3.5) < 0.12 for x in pauses(s)), f"Space plays and pauses at the next timestamp (pauses {pauses(s)})")
            s = await key('Space', 3300)
            c.ok(any(abs(x - 6.5) < 0.12 for x in pauses(s)) and s['active'] == 'ln1', f"Space again plays the next line and pauses at 6.5 ({pauses(s)}, {s['active']})")
            s = await key('Numpad2', 150); s = await key('Numpad2', 150)
            c.ok(s['selected'] == 'ln3' and s['active'] == 'ln1', f"Numpad 2 moves the selection without playing ({s['selected']}, active {s['active']})")
            s = await key('NumpadEnter', 3300)
            c.ok(9.5 in [round(x, 2) for x in seeks(s)] and s['active'] == 'ln3', f"Enter plays the selected line ({seeks(s)}, {s['active']})")
            s = await key('Numpad1', 3300)
            c.ok(9.5 in [round(x, 2) for x in seeks(s)] and s['active'] == 'ln3', f"Numpad 1 repeats the active line ({seeks(s)})")
            s = await key('Numpad3', 3300)
            c.ok(12.5 in [round(x, 2) for x in seeks(s)] and s['active'] == 'ln4', f"Numpad 3 plays the next line ({seeks(s)})")
            await key('Shift+Digit2', 100)
            s = await key('Numpad1', 6300)
            c.ok([round(x, 2) for x in seeks(s)].count(12.5) == 2, f"Shift+2 makes a line play twice ({seeks(s)})")
            await key('Shift+Digit1', 100)
            s = await key('Numpad0', 800); s2 = await key('Numpad0', 300)
            c.ok(len(pauses(s2)) == 1, f"Numpad 0 toggles play/pause ({s2['log']})")
            # E edits the selected line: Esc cancels, Enter saves
            before = await pg.evaluate("document.querySelector('#ln3 .body > .mn').textContent")
            await pg.evaluate("document.activeElement&&document.activeElement.blur()")
            await pg.click('#ln3 .w >> nth=1'); await pg.wait_for_timeout(300)
            c.ok(not await pg.locator('#gloss [data-edit]').count(), "desktop: the word card has no Edit button")
            await pg.keyboard.press('Escape'); await pg.evaluate("document.querySelector('#gloss .x')?.click()")
            await pg.evaluate("document.activeElement&&document.activeElement.blur()")
            await pg.keyboard.press('Numpad7'); await pg.keyboard.press('KeyE'); await pg.wait_for_timeout(200)
            e = await pg.evaluate("(()=>{const t=document.querySelector('.ln .edit textarea');return t&&{id:t.closest('.ln').id,at:t.selectionStart,len:t.value.length,focus:document.activeElement===t,v:t.value}})()")
            c.ok(e and e['focus'] and e['at'] == e['len'] and 'e' not in e['v'][-1:], f"desktop: E opens the editor on the line, cursor at the end ({e})")
            await pg.keyboard.type('X'); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(200)
            c.ok(not await pg.locator('.edit').count(), "desktop: Esc cancels the edit")
            await pg.keyboard.press('KeyE'); await pg.wait_for_timeout(200)
            lid = await pg.evaluate("document.querySelector('.ln .edit textarea').closest('.ln').id")
            await pg.keyboard.type('X'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(200)
            now = await pg.evaluate(f"document.querySelector('#{lid} .body > .mn').textContent")
            c.ok(now.endswith('X') and not await pg.locator('.edit').count(), f"desktop: typing in the box doesn't trigger shortcuts, Enter saves ({now})")
            c.ok(not errs, f"no page errors {errs}")
            await b.close()
    return c.done()

if __name__ == '__main__': sys.exit(asyncio.run(main()))
