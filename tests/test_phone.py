"""iPhone (emulated): gestures — tap plays, tap pauses/resumes, double-tap repeats, hold a word, scroll highlights."""
import asyncio, sys
from playwright.async_api import async_playwright
from helpers import FAKE_YT, OUT, server, add_youtube_lesson, state, clear_log, pauses, seeks, Checker

async def main():
    c = Checker('phone')
    with server() as url:
        async with async_playwright() as p:
            b = await p.chromium.launch(); ctx = await b.new_context(**p.devices['iPhone 13']); pg = await ctx.new_page()
            errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.add_init_script(FAKE_YT); await pg.goto(url); await pg.wait_for_timeout(300)
            await add_youtube_lesson(pg, phone=True)
            cdp = await ctx.new_cdp_session(pg)

            async def into_view(i):
                await pg.evaluate(f"(()=>{{const tr=document.getElementById('tr'),el=document.getElementById('ln{i}');const r=el.getBoundingClientRect(),b=tr.getBoundingClientRect();if(r.top<b.top+20||r.bottom>b.bottom-20)tr.scrollTo({{top:tr.scrollTop+r.top-b.top-tr.clientHeight/2+r.height/2,behavior:'instant'}})}})()")
                await pg.wait_for_timeout(150)
            async def tap(i, scroll=True):
                if scroll: await into_view(i)
                bx = await pg.locator(f'#ln{i}').bounding_box(); await pg.touchscreen.tap(bx['x'] + bx['width'] - 20, bx['y'] + 10)
            async def step(fn, wait):
                await clear_log(pg); await fn(); await pg.wait_for_timeout(wait); return await state(pg)

            s = await step(lambda: tap(2), 1200)
            c.ok(seeks(s) == [6.5] and s['active'] == 'ln2', f"tap a line plays it ({s['log']})")
            tag = await pg.evaluate("getComputedStyle(document.querySelector('#ln2 .body'),'::before').content")
            c.ok('3 / 9' in tag and 'NOW' in tag, f"the active line's tag shows which line out of how many ({tag})")
            c.ok(not await pg.locator('#hLine').is_visible(), "no separate line-count chip on the phone")
            s = await step(lambda: tap(2), 300)
            c.ok(len(pauses(s)) == 1, f"tap the playing line pauses ({s['log']})")
            s = await step(lambda: tap(2), 500)
            c.ok(not seeks(s), f"tap again resumes from the pause point, no restart ({s['log']})")
            async def touch_hold(x, y, ms):
                await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]}); await pg.wait_for_timeout(ms)
                await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
            async def hold_line(i, ms=650):
                await into_view(i); bx = await pg.locator(f'#ln{i}').bounding_box()
                await touch_hold(bx['x'] + bx['width'] - 20, bx['y'] + 10, ms)   # the timestamp row: no words there
            s = await step(lambda: hold_line(2), 700)
            c.ok(seeks(s) == [6.5] and not pauses(s), f"holding the line (away from the words) repeats it from the start ({s['log']})")
            async def dbl():
                await tap(2); await pg.wait_for_timeout(120); await tap(2, False)
            s = await step(dbl, 700)
            c.ok(not seeks(s), f"double-tap no longer restarts the line: it pauses and resumes ({s['log']})")
            async def drag(i, dx, dy, ms=120, hold=0, steps=6):
                await into_view(i); bx = await pg.locator(f'#ln{i}').bounding_box(); x, y = bx['x'] + bx['width'] - 20, bx['y'] + 10
                await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
                if hold: await pg.wait_for_timeout(hold)
                for k in range(1, steps + 1):
                    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x + dx * k / steps, 'y': y + dy * k / steps}]}); await pg.wait_for_timeout(ms // steps)
                await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
            s = await step(lambda: drag(2, 0, -70), 1400)
            await pg.wait_for_timeout(300)
            c.ok(seeks(s) == [9.5] and s['active'] == 'ln3', f"short swipe up plays the next line ({s['log']}, {s['active']})")
            s = await step(lambda: drag(3, 0, 70), 1400)
            c.ok(seeks(s) == [6.5] and s['active'] == 'ln2', f"short swipe down plays the previous line ({s['log']}, {s['active']})")
            s = await step(lambda: drag(2, 0, 82, ms=300, hold=600, steps=10), 1900)
            c.ok(seeks(s) == [0.5] and s['active'] == 'ln0', f"hold then drag down 2 steps moves 2 lines back and plays that line ({s['log']}, {s['active']})")
            await pg.route('**/api.mymemory.translated.net/**', lambda r: r.fulfill(status=200, content_type='application/json', body='{"responseStatus":200,"responseData":{"translatedText":"TEST ENGLISH"}}'))
            await drag(0, -120, 0); await pg.wait_for_timeout(500)
            en = await pg.evaluate("document.querySelector('#ln0 .en')?.textContent || ''")
            c.ok(len(en) > 5, f"swipe left shows the line in English ({en!r})")
            await drag(6, -120, 0); await pg.wait_for_timeout(500)
            en = await pg.evaluate("document.querySelector('#ln6 .en:not([data-st])')?.textContent || ''")
            c.ok('TEST ENGLISH' in en, f"...and translates a line that has no English yet ({en!r})")
            await drag(6, 120, 0); await pg.wait_for_timeout(300)
            await drag(0, 120, 0); await pg.wait_for_timeout(400)
            en = await pg.evaluate("document.querySelector('#ln0 .en:not([data-st])')?.textContent || ''")
            c.ok(not en, f"swipe right goes back to Mongolian only ({en!r})")
            await clear_log(pg); await drag(2, 0, -170, ms=900, steps=15); await pg.wait_for_timeout(80)
            mid = 'ln' + await pg.evaluate("document.getElementById('tr').dataset.to")
            walk = await pg.evaluate("[!!document.querySelector('#tr .spot'), !!document.querySelector('#tr .ln.tgt'), (window.__log||[]).filter(x=>x.startsWith('seek')).length]")
            c.ok(walk[0] and walk[1] and walk[2] == 0, f"after a drag the target turns blue and the gold hops there before the line plays ({walk})")
            await pg.wait_for_timeout(2600); s = await state(pg)
            _mid2 = await pg.evaluate("(()=>{const tr=document.getElementById('tr'),b=tr.getBoundingClientRect(),m=b.top+tr.clientHeight/2;let best=null,bd=1e9;for(const el of tr.querySelectorAll('.ln')){const r=el.getBoundingClientRect(),d=Math.abs((r.top+r.bottom)/2-m);if(d<bd){bd=d;best=el.id}}return best})()")
            c.ok(len(seeks(s)) == 1 and s['active'] == mid and s['active'] != 'ln2', f"a slow drag plays the line it lands on ({s['log']}, active {s['active']}, middle {mid})")
            await pg.wait_for_timeout(800); await into_view(1)
            top0 = await pg.evaluate("document.getElementById('tr').scrollTop")
            s = await step(lambda: drag(1, 0, -300, ms=100), 2200)
            top1 = await pg.evaluate("document.getElementById('tr').scrollTop")
            c.ok(not seeks(s) and top1 - top0 > 300, f"a long fast swipe glides without playing (scrolled {top1 - top0:.0f}px, {s['log']})")
            s = await step(lambda: tap(4), 3500)
            c.ok(seeks(s) == [12.5] and any(abs(x - 15.5) < 0.12 for x in pauses(s)), f"a line pauses at the next timestamp ({s['log']})")
            s = await step(lambda: tap(4), 500)
            c.ok(seeks(s) == [12.5], f"tapping a finished line replays it ({s['log']})")
            await pg.wait_for_timeout(700)
            await pg.evaluate("(()=>{const tr=document.getElementById('tr'),el=document.getElementById('ln7');tr.scrollTop+=el.getBoundingClientRect().top-tr.getBoundingClientRect().top-tr.clientHeight/2+el.offsetHeight/2})()")
            await pg.wait_for_timeout(500); s = await state(pg)
            c.ok(s['selected'] == 'ln7', f"scrolling highlights the middle line ({s['selected']})")
            bx = await pg.locator('#ln7 .w >> nth=0').bounding_box(); x, y = bx['x'] + bx['width'] / 2, bx['y'] + bx['height'] / 2
            await clear_log(pg); await touch_hold(x, y, 650); await pg.wait_for_timeout(400)
            s = await state(pg)
            c.ok(s['gloss'] is not None, f"holding a word opens its card ({s['gloss']})")
            c.ok(not seeks(s), f"...and doesn't restart the line ({s['log']})")
            await pg.screenshot(path=f'{OUT}/phone-word-card.png')
            # Edit this line, from the word card: cursor lands right after the held word
            before = await pg.evaluate("document.querySelector('#ln7 .mn').textContent")
            w1 = await pg.evaluate("document.querySelector('#ln7 .w').textContent")
            await clear_log(pg); await pg.tap('#gloss [data-edit]'); await pg.wait_for_timeout(400)
            e = await pg.evaluate("(()=>{const t=document.querySelector('#ln7 .edit textarea');return t&&{v:t.value,at:t.selectionStart,focus:document.activeElement===t,card:!document.getElementById('gloss').hidden}})()")
            c.ok(e and e['v'] == before and e['focus'] and not e['card'], f"Edit this line opens a focused text box in the line and closes the card ({e})")
            c.ok(e and e['at'] == before.index(w1) + len(w1), f"the cursor sits right after the held word ({e and e['at']})")
            await pg.evaluate("document.getElementById('install')&&(document.getElementById('install').hidden=true)"); await pg.screenshot(path=f'{OUT}/phone-edit-line.png')
            tb = await pg.locator('#ln7 .edit textarea').bounding_box()
            await touch_hold(tb['x'] + 30, tb['y'] + tb['height'] / 2, 100); await pg.wait_for_timeout(300)
            s = await state(pg)
            c.ok(not seeks(s) and await pg.locator('#ln7 .edit').count() == 1, f"touching the text box doesn't play the line or close the editor ({s['log']})")
            await pg.evaluate("(()=>{const t=document.querySelector('#ln7 .edit textarea');t.focus();t.setSelectionRange(t.value.length,t.value.length)})()")
            await pg.keyboard.type(' шинэ'); await pg.tap('#ln7 [data-ed=save]'); await pg.wait_for_timeout(300)
            st = await pg.evaluate("(()=>{const ls=JSON.parse(localStorage['sm.lessons']);const l=ls[ls.length-1].lines[7];return {mn:l.mn,orig:l.orig,shown:document.querySelector('#ln7 .mn').textContent,box:!!document.querySelector('.edit')}})()")
            c.ok(st['mn'] == before + ' шинэ' and st['orig'] == before and st['shown'] == st['mn'] and not st['box'], f"Save keeps the edit and remembers the original ({st})")
            # Restore original
            bx = await pg.locator('#ln7 .w >> nth=0').bounding_box()
            await touch_hold(bx['x'] + bx['width'] / 2, bx['y'] + bx['height'] / 2, 650); await pg.wait_for_timeout(400)
            await pg.tap('#gloss [data-edit]'); await pg.wait_for_timeout(300)
            await pg.tap('#ln7 [data-ed=orig]'); await pg.wait_for_timeout(300)
            st = await pg.evaluate("(()=>{const ls=JSON.parse(localStorage['sm.lessons']);const l=ls[ls.length-1].lines[7];return {mn:l.mn,orig:l.orig??null}})()")
            c.ok(st['mn'] == before and st['orig'] is None, f"Restore original puts the file's text back ({st})")
            c.ok(not errs, f"no page errors {errs}")
            await b.close()
    return c.done()

if __name__ == '__main__': sys.exit(asyncio.run(main()))
