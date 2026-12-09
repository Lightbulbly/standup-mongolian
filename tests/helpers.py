"""Shared helpers for the browser tests.

The tests run the real app in Playwright (Chromium) against a local static
server. YouTube can't play in a headless/server browser, so FAKE_YT replaces
the YouTube IFrame API with a tiny clock-driven fake player that logs every
seek and pause into window.__log.

Set window.__lag = true to make the fake behave like real YouTube's reported
clock: getCurrentTime() only refreshes every 250 ms, so right after a seek it
still returns the old, pre-seek time for a while.
"""
import os, socket, subprocess, sys, time, contextlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'tests', 'out')
os.makedirs(OUT, exist_ok=True)

FAKE_YT = r"""
window.__log=[];
window.YT={Player:class{constructor(el,o){this.t=0;this.rep=0;this.st=5;this.rate=1;this.o=o;this.last=performance.now();
 setInterval(()=>{this.rep=this.t},250);
 setInterval(()=>{const n=performance.now();if(this.st===1)this.t+=(n-this.last)/1000*this.rate;this.last=n},20);
 setTimeout(()=>o.events.onReady({}),50)}
 getCurrentTime(){return window.__lag?this.rep:this.t} getPlayerState(){return this.st}
 seekTo(t){this.t=t;__log.push('seek '+t.toFixed(2))} playVideo(){this.st=1;this.o.events.onStateChange({data:1})}
 pauseVideo(){this.st=2;__log.push('pause@'+this.t.toFixed(2));this.o.events.onStateChange({data:2})}
 setPlaybackRate(r){this.rate=r;__log.push('rate '+r)} cueVideoById(){} getVideoData(){return{title:'Test',video_id:'azhJHZ2aVjQ'}}}};
"""

# Line i starts at 0.5 + 3*i seconds, so each line is 3 s long.
LINES = ["Сайн байцгаана уу! Намайг Болд гэдэг.", "Би Улаанбаатарт амьдардаг, тиймээс би түгжрэлд амьдардаг гэсэн үг.",
         "Өглөө ажилдаа явахаар гарсан, орой нь гэртээ хүрсэн.", "Ажил дээрээ огт очоогүй.",
         "Ээж минь \"Хүүхэд минь, чи хэзээ гэрлэх вэ?\" гэж асуудаг.", "Би \"Ээжээ, эхлээд машинаасаа буучихъя\" гэсэн.",
         "чанга шүү дээ. Тэгээд зургуулаа долуулаа", "нийлээд л буланд харанхуйд нуугдаад л.", "За баярлалаа."]
def srt(lines=LINES, step=3, start=0.5):
    out = []
    for i, t in enumerate(lines):
        a, b = start + i * step, start + (i + 1) * step
        f = lambda s: f"00:{int(s // 60):02d}:{int(s % 60):02d},{int(round((s % 1) * 1000)):03d}"
        out.append(f"{i + 1}\n{f(a)} --> {f(b)}\n{t}\n")
    return "\n".join(out)

@contextlib.contextmanager
def server():
    s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close()
    p = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '-d', ROOT, '--bind', '127.0.0.1'],
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.8)
    try: yield f'http://127.0.0.1:{port}/index.html'
    finally: p.terminate()

async def add_youtube_lesson(pg, phone=False, text=None):
    """Open the app with the fake player and add a lesson from SRT text."""
    await pg.evaluate("window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady()")
    if phone: await pg.tap('nav [data-tab=add]')
    else: await pg.click('nav [data-tab=add]')
    await pg.fill('#aUrl', 'https://youtu.be/azhJHZ2aVjQ')
    await pg.fill('#aText', text or srt())
    await pg.click('#addForm button.go')
    await pg.wait_for_timeout(500)

async def state(pg):
    return await pg.evaluate("""({log: (window.__log||[]).slice(),
      active: document.querySelector('#tr .ln.on')?.id || null,
      selected: document.querySelector('#tr .ln.cue')?.id || null,
      gloss: document.getElementById('gloss').hidden ? null : document.querySelector('#gloss h3')?.textContent})""")

async def clear_log(pg): await pg.evaluate("window.__log && (window.__log.length = 0)")

def pauses(st): return [float(x.split('@')[1]) for x in st['log'] if x.startswith('pause@')]
def seeks(st): return [float(x.split(' ')[1]) for x in st['log'] if x.startswith('seek ')]

class Checker:
    def __init__(self, name): self.name, self.fails = name, []
    def ok(self, cond, msg):
        print(('  PASS ' if cond else '  FAIL ') + msg)
        if not cond: self.fails.append(msg)
    def done(self):
        print(f"{self.name}: {'all passed' if not self.fails else str(len(self.fails)) + ' failed'}")
        return 0 if not self.fails else 1
