// Mongolian (Khalkha, Cyrillic) helpers: transliteration, a small lexicon,
// and an approximate rule-based suffix splitter. No network needed.
(function () {
  const TL = {а:'a',б:'b',в:'v',г:'g',д:'d',е:'ye',ё:'yo',ж:'j',з:'z',и:'i',й:'i',к:'k',л:'l',м:'m',н:'n',о:'o',ө:'ö',п:'p',р:'r',с:'s',т:'t',у:'u',ү:'ü',ф:'f',х:'kh',ц:'ts',ч:'ch',ш:'sh',щ:'shch',ъ:'',ы:'y',ь:'i',э:'e',ю:'yu',я:'ya'};
  const lat = s => String(s).replace(/[А-ЯЁӨҮа-яёөү]/g, c => {
    const l = c.toLowerCase(), r = TL[l] ?? c;
    return c === l ? r : r.charAt(0).toUpperCase() + r.slice(1);
  });

  // word: [part of speech, English]
  const LEX = {
    'би':['pronoun','I'],'чи':['pronoun','you (informal)'],'та':['pronoun','you (polite)'],'тэр':['pronoun','he, she, that'],'бид':['pronoun','we'],'тэд':['pronoun','they'],'энэ':['pronoun','this'],
    'намайг':['pronoun','me'],'надад':['pronoun','to me'],'миний':['pronoun','my'],'чамайг':['pronoun','you (object)'],'чамд':['pronoun','to you'],'чиний':['pronoun','your'],'таны':['pronoun','your (polite)'],'түүний':['pronoun','his, her'],'бидний':['pronoun','our'],'түүнийг':['pronoun','him, her'],'үүнийг':['pronoun','this (object)'],'үүнд':['pronoun','in this'],
    'юу':['question word','what'],'хэн':['question word','who'],'хаана':['question word','where'],'хэзээ':['question word','when'],'яагаад':['question word','why'],'яаж':['question word','how'],'хэд':['question word','how many'],'ямар':['question word','what kind of'],
    'тийм':['word','yes; such, so'],'үгүй':['word','no'],'биш':['word','not (is not)'],'байна':['verb','is, are'],'байх':['verb','to be'],'бол':['particle','as for; is'],'юм':['particle','it is (that); thing'],
    'ч':['particle','even, also'],'л':['particle','just, only'],'нь':['particle','his, her, its; the'],'минь':['particle','my (fond)'],'чинь':['particle','your'],'маань':['particle','our, my'],'тань':['particle','your (polite)'],
    'уу':['particle','(yes/no question)'],'үү':['particle','(yes/no question)'],'юу?':['particle','(question)'],'вэ':['particle','(question, after a question word)'],'бэ':['particle','(question, after a question word)'],
    'шүү':['particle','(emphasis: I tell you)'],'даа':['particle','(softener: you know)'],'дээ':['particle','(softener: you know)'],'доо':['particle','(softener: you know)'],'дөө':['particle','(softener: you know)'],'байлгүй':['particle','surely, isn\'t it'],
    'гэх':['verb','to say'],'гэж':['verb','(quote marker) saying'],'гэсэн':['verb','said; that is'],'гэдэг':['verb','is called'],'гэвэл':['verb','if (you) say'],'гэхдээ':['conjunction','but, however'],
    'бас':['adverb','also'],'харин':['conjunction','but, whereas'],'тэгээд':['conjunction','and then'],'тэгэхээр':['conjunction','so'],'тиймээс':['conjunction','so, therefore'],'учир':['noun','reason; because'],'болохоор':['conjunction','because'],'бүр':['adverb','even; each'],'шиг':['postposition','like'],'хамт':['adverb','together'],
    'одоо':['adverb','now'],'өнөөдөр':['noun','today'],'маргааш':['noun','tomorrow'],'өчигдөр':['noun','yesterday'],'их':['adverb','very; much; big'],'маш':['adverb','very'],'жаахан':['adverb','a little'],'бүх':['adjective','all'],'дахиад':['adverb','again'],'үнэхээр':['adverb','really'],'зүгээр':['adverb','fine; just, simply'],'за':['word','okay'],
    'хүн':['noun','person'],'хүүхэд':['noun','child'],'ээж':['noun','mom'],'аав':['noun','dad'],'эхнэр':['noun','wife'],'нөхөр':['noun','husband; buddy'],'найз':['noun','friend'],'охин':['noun','girl, daughter'],'хүү':['noun','boy, son'],'ах':['noun','older brother'],'эгч':['noun','older sister'],'дүү':['noun','younger sibling'],'залуу':['noun','young; young person'],'эмэгтэй':['noun','woman'],'эрэгтэй':['noun','man'],'эмээ':['noun','grandma'],'өвөө':['noun','grandpa'],
    'монгол':['noun','Mongolia; Mongolian'],'улаанбаатар':['noun','Ulaanbaatar'],'гэр':['noun','home; ger (yurt)'],'ажил':['noun','work, job'],'машин':['noun','car'],'хот':['noun','city'],'мөнгө':['noun','money'],'ус':['noun','water'],'хоол':['noun','food, meal'],'цай':['noun','tea'],'архи':['noun','vodka'],'сургууль':['noun','school'],'багш':['noun','teacher'],'оюутан':['noun','student'],'эмч':['noun','doctor'],'утас':['noun','phone'],'кино':['noun','movie'],'дуу':['noun','song; voice'],'хошин':['adjective','humorous'],'шог':['noun','joke'],'инээд':['noun','laughter'],'амьдрал':['noun','life'],'хайр':['noun','love'],'сэтгэл':['noun','heart, feelings'],'толгой':['noun','head'],'нүд':['noun','eye'],'ам':['noun','mouth'],'гар':['noun','hand, arm'],'хөл':['noun','leg, foot'],'зүйл':['noun','thing'],'газар':['noun','place; land'],'хаалга':['noun','door'],'түгжрэл':['noun','traffic jam'],'хэл':['noun','language; tongue'],'үг':['noun','word'],'англи':['noun','English'],'орос':['noun','Russian'],'хятад':['noun','Chinese'],'солонгос':['noun','Korean'],'америк':['noun','American'],
    'өдөр':['noun','day'],'шөнө':['noun','night'],'өглөө':['noun','morning'],'орой':['noun','evening'],'жил':['noun','year'],'сар':['noun','month; moon'],'цаг':['noun','time; hour'],'долоо хоног':['noun','week'],
    'дээр':['postposition','on, at'],'доор':['postposition','under'],'дотор':['postposition','inside'],'гадаа':['adverb','outside'],'хойно':['postposition','after; behind'],'өмнө':['postposition','before; in front'],
    'сайн':['adjective','good'],'муу':['adjective','bad'],'том':['adjective','big'],'жижиг':['adjective','small'],'шинэ':['adjective','new'],'хуучин':['adjective','old (things)'],'хөөрхөн':['adjective','cute, lovely'],'хөгжилтэй':['adjective','fun, funny'],'үнэтэй':['adjective','expensive'],'хямд':['adjective','cheap'],'халуун':['adjective','hot'],'хүйтэн':['adjective','cold'],'олон':['adjective','many'],'цөөн':['adjective','few'],
    'баярлалаа':['phrase','thank you'],'уучлаарай':['phrase','sorry'],'тэгье':['phrase','let\'s do that'],
    'явах':['verb','to go'],'ирэх':['verb','to come'],'очих':['verb','to go (to a place)'],'гарах':['verb','to go out, leave'],'орох':['verb','to enter'],'харах':['verb','to look, see'],'үзэх':['verb','to watch, see'],'идэх':['verb','to eat'],'уух':['verb','to drink'],'хийх':['verb','to do, make'],'мэдэх':['verb','to know'],'хэлэх':['verb','to say, tell'],'асуух':['verb','to ask'],'авах':['verb','to take; buy'],'өгөх':['verb','to give'],'хүсэх':['verb','to want'],'чадах':['verb','can, be able'],'болох':['verb','to become; be okay'],'амьдрах':['verb','to live'],'суух':['verb','to sit; live'],'унтах':['verb','to sleep'],'ярих':['verb','to talk'],'сонсох':['verb','to listen'],'бодох':['verb','to think'],'ойлгох':['verb','to understand'],'хайрлах':['verb','to love'],'гэрлэх':['verb','to get married'],'ажиллах':['verb','to work'],'сурах':['verb','to learn'],'эхлэх':['verb','to begin'],'дуусах':['verb','to finish'],'хүрэх':['verb','to reach, arrive'],'буух':['verb','to get off, land'],'инээх':['verb','to laugh'],'уйлах':['verb','to cry'],'тоглох':['verb','to play'],'худалдах':['verb','to sell'],'зарах':['verb','to sell; spend'],'олох':['verb','to find'],'алдах':['verb','to lose'],'санах':['verb','to remember; miss'],'мартах':['verb','to forget'],'хүлээх':['verb','to wait'],'туслах':['verb','to help'],'бичих':['verb','to write'],'унших':['verb','to read'],'дуулах':['verb','to sing'],'бүжиглэх':['verb','to dance'],'гүйх':['verb','to run'],'алхах':['verb','to walk'],'жолоодох':['verb','to drive'],'төлөх':['verb','to pay'],'үхэх':['verb','to die'],'төрөх':['verb','to be born'],'өсөх':['verb','to grow up'],'аваад':['verb','having taken'],'өгөөд':['verb','having given']
  };

  // Suffix patterns. A = harmony vowel (а/э/о/ө), U = (у/ү/у/ү).
  const PAT = [
    ['цгAA','all of you, together','v'],['AArAй','please (polite)','v'],['хAAр','in order to; when','v'],['сAAр','while; by doing','v'],
    ['нUUд','(plural)','n'],['UUд','(plural)','n'],['нар','(plural, people)','n'],
    ['гAAс','from','n'],['AAс','from','n'],['иас','from','n'],['иос','from','n'],
    ['гAAр','by, with, via','n'],['AAр','by, with, via','n'],['иар','by, with, via','n'],['иор','by, with, via','n'],
    ['тAй','with, having','n'],['рUU','toward','n'],['лUU','toward','n'],
    ['ийн','of (\'s)','n'],['ын','of (\'s)','n'],['ний','of (\'s)','n'],['ийг','(object)','n'],['ыг','(object)','n'],
    ['дAг','usually, habitually','v'],['сAн','did (past)','v'],['лAA','did (past)','v'],['жээ','did (it seems)','v'],['чээ','did (it seems)','v'],
    ['AAд','after doing, and','v'],['вAл','if','v'],['бAл','if','v'],['тAл','until','v'],
    ['гүй','not','v'],['чих','right away, totally','v'],['ъя','let me, let\'s','v'],['ъё','let me, let\'s','v'],['ъе','let me, let\'s','v'],['гд','(passive: be -ed)','v'],
    ['нA','does; will','v'],['гAA','one\'s own (my, your…)','p'],['AA','one\'s own (my, your…)','p'],
    ['Aд','to, at, in','n'],['Aх','to (do); will','v'],['их','to (do); will','v']
  ];
  const HV = [['а','у'],['э','ү'],['о','у'],['ө','ү']];
  const SUF = [];
  const seen = new Set();
  for (const [p, g, c] of PAT) for (const [a, u] of HV) {
    const s = p.replace(/A/g, a).replace(/U/g, u);
    if (!seen.has(s)) { seen.add(s); SUF.push([s, g, c]); }
  }
  // single letters, only after the listed sounds
  const ONE = [['д','to, at, in','n',/[лнм]$/],['т','to, at, in','n',/[рсвгк]$/],['г','(object)','n',/[аэоөуүиы]{2}$|й$/],['ж','and; -ing','v',/./],['ч','and; -ing','v',/./],['в','did (past)','v',/[аэоөуүи]$/],['х','to (do); will','v',/[аэоөуүи]$/]];
  SUF.sort((a, b) => b[0].length - a[0].length);
  const VOW = /[аэиоуөүыяеёю]/;

  function harm(s) { return /[ау]|я/.test(s) && !/[эөү]/.test(s) ? 'а' : /о/.test(s) && !/[эөү]/.test(s) ? 'о' : /ө/.test(s) ? 'ө' : 'э'; }
  function verbForms(s) {
    const h = harm(s), out = [s + 'х', s + h + 'х', s + 'их'];
    const m = s.match(/^(.*[^аэиоуөүы])([аэоөуү])([^аэиоуөүы])$/);
    if (m) out.push(m[1] + m[3] + h + 'х');
    if (/[жчш]$/.test(s)) out.unshift(s + 'их');
    return out;
  }
  function look(s, verbish) {
    if (verbish) for (const v of verbForms(s)) if (LEX[v] && LEX[v][0] === 'verb') return { lemma: v, e: LEX[v] };
    if (LEX[s]) return { lemma: s, e: LEX[s] };
    for (const v of verbForms(s)) if (LEX[v]) return { lemma: v, e: LEX[v] };
    return null;
  }

  function analyze(word) {
    const orig = String(word), w0 = orig.toLowerCase();
    if (LEX[w0]) return { stem: orig, parts: [], lemma: w0, pos: LEX[w0][0], gloss: LEX[w0][1], known: true };
    let w = w0; const parts = [];
    for (let k = 0; k < 4; k++) {
      if (k > 0 && look(w, parts.some(p => p.c === 'v'))) break;
      const cands = [];
      for (const [s, g, c] of SUF) {
        if (w.endsWith(s) && w.length - s.length >= 2 && VOW.test(w.slice(0, -s.length))) cands.push([s, g, c]);
      }
      if (w.length >= 4) for (const [s, g, c, re] of ONE) {
        const st = w.slice(0, -1);
        if (w.endsWith(s) && re.test(st) && VOW.test(st) && !LEX[w]) cands.push([s, g, c]);
      }
      if (!cands.length) break;
      // prefer a split that leaves a known word; otherwise the longest ending
      const vb = parts.some(p => p.c === 'v');
      const hit = cands.find(([s, , c]) => look(w.slice(0, -s.length), vb || c === 'v')) || cands[0];
      let [s, g, c] = hit;
      if (c === 'p' && parts[0] && parts[0].s === 'гүй') g = 'ever, yet (perfect)';
      parts.unshift({ s, g, c });
      w = w.slice(0, -s.length);
    }
    const verbish = parts.some(p => p.c === 'v');
    const f = look(w, verbish);
    return {
      stem: orig.slice(0, w.length), parts,
      lemma: f ? f.lemma : (verbish ? verbForms(w)[1] : w),
      pos: f ? f.e[0] : (verbish ? 'verb' : ''),
      gloss: f ? f.e[1] : '', known: !!f
    };
  }

  window.MN = { lat, analyze, LEX };
})();
