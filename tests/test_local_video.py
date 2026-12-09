"""Own video file: add, play line by line, survive a reload (IndexedDB). Needs ffmpeg to make a test clip."""
import asyncio, os, shutil, subprocess, sys
from playwright.async_api import async_playwright
from helpers import OUT, server, srt, Checker

CLIP, SUB = os.path.join(OUT, 'clip.webm'), os.path.join(OUT, 'clip.srt')

async def main():
    c = Checker('local video')
    if not shutil.which('ffmpeg'): print('ffmpeg not found — skipping'); return 0
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=25:duration=12', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=12',
                    '-c:v', 'libvpx', '-b:v', '300k', '-c:a', 'libvorbis', '-shortest', CLIP], check=True)
    open(SUB, 'w').write(srt(["Сайн байцгаана уу!", "Би гэртээ очоогүй.", "За баярлалаа."], start=0.5, step=3))
    with server() as url:
        async with async_playwright() as p:
            b = await p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
            for name, args in [('desktop', {'viewport': {'width': 1280, 'height': 800}}), ('phone', dict(p.devices['iPhone 13']))]:
                ctx = await b.new_context(**args); pg = await ctx.new_page()
                errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
                await pg.goto(url); await pg.wait_for_timeout(600)
                await pg.click('nav [data-tab=add]')
                await pg.set_input_files('#aVid', CLIP); await pg.set_input_files('#aFile', SUB)
                await pg.click('#addForm button.go'); await pg.wait_for_timeout(1200)
                st = "({shown: !document.getElementById('lv').hidden, t: document.getElementById('lv').currentTime, paused: document.getElementById('lv').paused, active: document.querySelector('#tr .ln.on')?.id||null})"
                c.ok((await pg.evaluate(st))['shown'], f"{name}: the video file shows in the player")
                if name == 'phone':
                    bx = await pg.locator('#ln0').bounding_box(); await pg.touchscreen.tap(bx['x'] + bx['width'] - 20, bx['y'] + 10)
                else:
                    await pg.keyboard.press('Numpad0')
                await pg.wait_for_timeout(3600); s = await pg.evaluate(st)
                c.ok(s['paused'] and abs(s['t'] - 3.5) < 0.15 and s['active'] == 'ln0', f"{name}: plays the first line and pauses at 3.5 s ({s})")
                await pg.reload(); await pg.wait_for_timeout(1500); s = await pg.evaluate(st)
                c.ok(s['shown'], f"{name}: the video is still there after a reload")
                c.ok(not errs, f"{name}: no page errors {errs}")
                await ctx.close()
            await b.close()
    return c.done()

if __name__ == '__main__': sys.exit(asyncio.run(main()))
