/*
 * Dictionary lookup and word grouping over Mecari tokens. Pure: no DOM, no
 * network. Shared by web/ (in a worker), and later the extension, desktop and MCP.
 *
 * The dictionary only groups and ranks. It never changes the model's tokens,
 * readings or pitch: those stay the source of truth for what is on screen.
 *
 * openLexicon(bytes) -> { lookup(surface, reading?) -> [entry], segment(tokens) -> [group] }
 *   bytes   the unpacked dictionary pack built by scripts/dictionary.mjs
 *   entry   {id, headword, reading, pos, path, senses:[{pos, en, zh}]}
 *           path lists the inflections between the dictionary form and the text
 *           A name of a person or a place has no senses, and pos says what it names:
 *           surname, place, station, given. A name needs the reading the model gave, and
 *           comes first only where the dictionary has no word read like that, or where
 *           さん and the like follow. A number has no senses either, and pos num.
 *   group   {start, end, results:[entry], phrase?: entry}  token range [start, end)
 *           phrase is a set expression this word is part of (嘘をつく for つく)
 */
var deinflectWord = typeof deinflect === "function" ? deinflect : require("./vendor/deinflect.js").deinflect;

function openLexicon(bytes) {
  // Keep the pack as UTF-8, decode just the rows visited by a binary search.
  const decoder = new TextDecoder();
  let start = 0;
  const [words, keys, names] = [0, 0, 0].map(() => {
    const from = start;
    start = bytes.indexOf(10, from) + 1;
    return Number(decoder.decode(bytes.subarray(from, start - 1)));
  });
  if (!words || !keys || !names || words + keys + names > bytes.length) throw Error("Invalid lexicon header");
  const offsets = new Uint32Array(words + keys + names + 1);
  offsets[0] = start;
  for (let i = 1; i < offsets.length; i++) {
    offsets[i] = bytes.indexOf(10, offsets[i - 1]) + 1;
    if (!offsets[i]) throw Error("Incomplete lexicon");
  }
  const rows = new Map();
  function row(i) {
    if (rows.has(i)) return rows.get(i);
    const data = JSON.parse(decoder.decode(bytes.subarray(offsets[i], offsets[i + 1] - 1)));
    if (rows.size >= 8192) rows.clear();
    rows.set(i, data);
    return data;
  }
  // What follows `key` in its row, among the sorted rows lo to hi.
  function find(key, lo, hi) {
    while (lo < hi) {
      const mid = (lo + hi) >>> 1, hit = row(mid);
      if (hit[0] === key) return hit.slice(1);
      if (hit[0] < key) lo = mid + 1;
      else hi = mid;
    }
    return [];
  }
  const entries = key => find(key, words, words + keys).map(row);

  const norm = text => text.normalize("NFKC");
  const hira = text => text.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));
  const kata = text => text.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 96));
  // For comparing readings. The model may write a sound another way than the dictionary does:
  // 気遣い きずかい for きづかい, 就職 しゅーしょく for しゅうしょく.
  const long = [/([ぁあかがさざただなはばぱまゃやらゎわ])あ/g, /([ぃいきぎしじちにひびぴみり])い/g,
    /([ぅうくぐすずつぬふぶぷむゅゆる])う/g, /([ぇえけげせぜてでねへべぺめれ])[えい]/g,
    /([ぉおこごそぞとどのほぼぽもょよろを])[おう]/g];
  const sound = text => long.reduce((kana, pair) => kana.replace(pair, "$1ー"),
    hira(text).replace(/づ/g, "ず").replace(/ぢ/g, "じ"));
  // The rules that take an ending off know しよう and いいました, not しよー and いーました as they are
  // heard. え and お have two spellings of a long vowel: せい せえ, こう こお.
  const vowels = "あいうえお", columns = long.map(pair => pair.source.slice(2, pair.source.indexOf("]")));
  const spelled = text => !text.includes("ー") ? [text] : [vowels, "あいういう"].map(ending =>
    text.replace(/([ぁ-ゖ])ー/g, (all, kana) => kana + (ending[columns.findIndex(column => column.includes(kana))] || "ー")));
  // The same word as it sounds after or before another one: 本 ぽん, 袋 ぶくろ, 六 ろっ.
  const plain = "かきくけこさしすせそたしすてとはひふへほはひふへほ", voiced = "がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ";
  const unvoiced = kana => kana.replace(/^./, c => plain[voiced.indexOf(c)] || (c === "ち" ? "し" : c === "つ" ? "す" : c));
  function near(heard, listed) {
    const a = unvoiced(heard), b = unvoiced(listed);
    return a === b || (a.length > 1 && a.length === b.length && a.endsWith("っ") && a.slice(0, -1) === b.slice(0, -1));
  }
  const kinds = { i: /^v1/, g: /^v5/, a: /^adj-i/, n: /^adj-na$/, s: /^vs/, k: /^vk$/, cop: /^cop$/ };
  const copula = new Map([
    ["でした", ["です", "past"]], ["だった", ["だ", "past"]],
    ["ではない", ["だ", "negative"]], ["じゃない", ["だ", "negative"]],
    ["ではなかった", ["だ", "negative", "past"]], ["じゃなかった", ["だ", "negative", "past"]]
  ]);
  function forms(text) {
    // ないで is "without doing" and never the te-form of 凪ぐ.
    const candidates = [{ base: text, path: [] }, ...(/^ないで(?!す|し)/.test(text) ? [] : deinflectWord(text))];
    // A bare stem has no ending for the rule table to take off: 会い (に行く),
    // 食べ (終わる), 行か (なきゃ). Ask what it would be with ます or ない attached.
    for (const [ending, step, label] of [["ます", "polite", "stem"], ["ない", "negative", "nai-stem"]]) {
      for (const c of deinflectWord(text + ending)) {
        if (c.path.length === 1 && c.path[0] === step) candidates.push({ base: c.base, kind: c.kind, path: [label] });
      }
    }
    if (text.length > 2 && text.endsWith("する")) {
      candidates.push({ base: text.slice(0, -2), path: ["plain"], kind: "s" });
    }
    // 来れる for 来られる: said by most, listed by few.
    if (/^来れ/.test(text)) {
      candidates.push(...deinflectWord("来ら" + text.slice(1)).filter(c => c.base === "来る").map(c => ({...c, path: ["potential", ...c.path.slice(1)]})));
    }
    if (copula.has(text)) {
      const [base, ...path] = copula.get(text);
      candidates.push({ base, path, kind: "cop" });
    }
    return candidates;
  }
  const rare = tags => tags && tags.some(t => /^(rK|rk|sK|sk|ik|iK|oK|ok)$/.test(t));
  // What a word in kana is, of several everyday words that sound alike: こと and もの the
  // nouns and not the particles, いる the verb of being and not 要る.
  const usually = {こと: "事", もの: "物", いる: "居る", よい: "良い", いっぱい: "一杯", いたい: "痛い", くる: "来る", とる: "取る", きみ: "君", きのう: "昨日", とこ: "所", ふつう: "普通", いま: "今", なか: "中", うえ: "上", たび: "度", すぎ: "過ぎ", かど: "角", きょう: "今日", せい: "所為", ゆく: "行く", どっか: "何処か", くし: "櫛",
    リス: "栗鼠"};
  // And of what a form in kana is: した is する far more often than a 舌 in kana, いない is
  // いる and not 以内. Forms that are more often something else (いい, いけない) are left out.
  const everyday = {する: "為る", いる: "居る", くれる: "呉れる", ない: "無い", くる: "来る", いう: "言う", いく: "行く", とる: "取る", きく: "聞く", みる: "見る", おる: "居る", しまう: "仕舞う", いただく: "頂く"};
  const isEveryday = (base, spelling, path, text) => everyday[base] === spelling && !/(ぬ|なそう)$/.test(text)
    && (/^(おる|しまう|いただく)$/.test(base) ? path.includes("stem") : base === "くれる" || /^(しろ|こられ)/.test(text)
      || !path.some(step => /^(stem|imperative|potential|want to)/.test(step)));
  const cache = new Map();
  function search(surface, reading) {
    const key = surface + "\0" + reading;
    if (cache.has(key)) return cache.get(key);
    const found = new Map();
    const spoken = spelled(hira(reading)).flatMap(forms);
    for (const {base, path, kind} of forms(surface)) {
      const variants = new Set([base]);
      if (/^[ぁ-ゖー]+$/.test(base)) variants.add(kata(base));
      if (/^[ァ-ヶー]+$/.test(base)) variants.add(hira(base));
      for (const variant of variants) {
        for (const [id, spellings, readings, definitions, ranked] of entries(variant)) {
          const written = spellings.find(k => norm(k[0]) === variant);
          for (const [kana, common, tags, applies] of readings) {
            if (!written && norm(kana) !== variant) continue;
            const spelling = written || spellings.find(k => !applies || applies.includes(k[0]));
            if (applies && written && !applies.includes(written[0])) continue;
            const senses = definitions.filter(([pos, ks, rs]) =>
              (!kind || pos.some(tag => kinds[kind].test(tag))) &&
              (!ks || (written ? ks.includes(written[0]) : spellings.some(k => ks.includes(k[0]) && (!applies || applies.includes(k[0]))))) &&
              (!rs || rs.includes(kana))
            );
            if (!senses.length) continue;
            const [pos,,, misc] = senses[0];
            const kanaWord = !spellings.length || misc.includes("uk") || pos.includes("prt") || rare(spelling?.[2]);
            const headword = written ? written[0] : kanaWord || !spelling ? kana : spelling[0];
            const heard = spoken.filter(r => r.kind === kind && r.path.join() === path.join()).map(r => sound(r.base));
            const matches = !reading || heard.includes(sound(norm(kana)));
            const close = !matches && heard.some(r => near(r, sound(norm(kana))));
            // Reading is a preference, never a hard filter. 行った can be 行く or 行う.
            const usual = common || spelling?.[1];
            const marked = rare(tags) || rare(written?.[2]) || misc.some(t => ["arch","obs","rare"].includes(t));
            let score = (matches ? 50 : close ? 30 : 0) + (usual ? 7 : 0) + (common ? 3 : 0)
              + (variant === base ? 13 : 0) + (kind ? 0 : 12) - (marked ? 15 : 0);
            if (ranked) score += 2;
            // 来た! is a cry, but 来た in a sentence is 来る, and んだ is のだ.
            if (!usual && pos.every(t => t === "int")) score -= 10;
            // A single kana is grammar (た), not a word that is written in kanji (他).
            if (!written && !kanaWord && !kind && /^(.|ます)$/.test(variant)) score -= 6;
            if (pos.some(t => /^(pref|suf|n-pref|n-suf)$/.test(t))) score -= 3;
            if (kana === readings[0][0]) score += 11;
            if (!written && kanaWord) score += 9;
            if (!written && pos.includes("prt")) score += 6;
            if (!kind && !written && spellings.length && usually[variant] === spellings[0][0]) score += 25;
            if (kind && !written && spellings.length && isEveryday(variant, spellings[0][0], path, surface)) score += 20;
            if (!kind && pos.includes("cop")) score += 6;
            const unique = id + "/" + kana;
            if ((found.get(unique)?.score ?? -Infinity) >= score) continue;
            const result = {id, headword, reading: kana, pos, path,
              senses: senses.map(([pos,,,,,en,zh]) => ({pos, en, zh}))};
            // A word shown in kana keeps its usual kanji as a note: つく (吐く).
            if (headword === kana && spelling && !rare(spelling[2])) result.kanji = spelling[0];
            // Combining adjacent tokens must have stronger support than a
            // chance homophone, especially for strings of kana particles.
            const cost = 8 + (usual ? 0 : 5) + (marked ? 12 : 0)
              + (!written && !kanaWord && !kind ? 12 : 0)
              + (variant !== base ? 12 : 0) - (kind ? 2 : 0);
            found.set(unique, {result, score, cost, matches, close, usual, bare: !written && !kanaWord, kanji: spellings.map(k => k[0])});
          }
        }
      }
    }
    const ranked = [...found.values()].sort((a,b) => b.score - a.score);
    // 待った is 待つ before it is the false start of a bout: an everyday verb goes before a rare
    // noun or adverb that is one of its forms.
    const rareForm = ({usual, result: {path, pos}}) => !usual && !path.length
      && pos.some(t => /^(n|adv|adj-f|adj-pn|conj|adj-no)$/.test(t));
    // セミ is the cicada (蝉, also written セミ) before it is "semi-".
    if (/^[ァ-ヶー]{2,}$/.test(surface) && !usually[surface] && ranked[0] && !ranked[0].usual) {
      const own = new Set(ranked.filter(x => x.result.headword === surface).map(x => x.result.id));
      const common = ranked.findIndex(x => x.usual && x.matches && own.has(x.result.id));
      if (common > 0) ranked.unshift({...ranked.splice(common, 1)[0], cost: ranked[0].cost});
    }
    if (ranked.length > 1 && rareForm(ranked[0])) {
      const verb = ranked.findIndex(x => x.usual && x.matches && ranked[0].score - x.score <= 3
        && x.result.path.length && !x.result.path.some(step => /^(imperative|potential|nai-stem|while)/.test(step)));
      if (verb > 0) ranked.unshift({...ranked.splice(verb, 1)[0], cost: ranked[0].cost});
    }
    const hit = {results: ranked.map(x => x.result), best: ranked[0], ranked};
    if (cache.size >= 1024) cache.clear();
    cache.set(key, hit);
    return hit;
  }
  // The surface as a name, read as `reading` says (any reading if it says nothing).
  const nameKinds = ["surname", "place", "station", "given"];
  function named(surface, reading) {
    const row = find(surface, words + keys, words + keys + names), results = [];
    for (let i = 0; i < row.length; i += 2) {
      if (reading && sound(row[i]) !== sound(reading)) continue;
      results.push({id: "name/" + surface + "/" + row[i], headword: surface, reading: row[i],
        pos: nameKinds.filter((_, bit) => row[i + 1] & 1 << bit), path: [], senses: []});
    }
    // Of two spellings of one sound, the one heard first.
    return results.sort((a, b) => (hira(b.reading) === hira(reading)) - (hira(a.reading) === hira(reading)));
  }
  // A name, or a number, where the dictionary's first word is not what was read.
  const firstNames = new Set(["ジョン", "ジョー", "ジル", "マリー", "メアリ", "エリック", "アラン", "サラ"]);
  const honorific = /^(さん|さま|様|氏|君|くん|ちゃん)$/;
  const person = /^[父母兄姉弟妹爺婆嫁犬猫]$|人$/;
  function withNames(surface, reading, {results, ranked: [best]}, next) {
    if (/^\d+$/.test(surface)) return best.matches || best.close ? results : [number(surface, reading), ...results];
    const names = named(surface, reading);
    if (!names.length) return results;
    if (/^[ァ-ヶー]+$/.test(surface)) {
      // トム is not 富む, though バラ is ばら, and ジョン is no Korean dish.
      const {reading: kana, headword, pos} = best.result;
      const foreign = kana !== surface && surface.length > 1 && !(headword === kana && pos.includes("n"))
        && names.some(name => /surname|given/.test(name.pos));
      return foreign || honorific.test(next) || firstNames.has(surface) ? [...names, ...results] : [...results, ...names];
    }
    if (!hasKanji(surface)) return results;
    const called = honorific.test(next) && !person.test(surface) && !(best.usual && surface.endsWith("屋"))
      && names.some(name => /surname|given/.test(name.pos));
    // 上野 うえの is not 上野 こうずけ. But an everyday word is more likely misread (正直 まさなお),
    // so is a word that could only be a given name (一興 いっこう), and one kanji has too many
    // readings to tell (海 かい).
    const other = !best.matches && !best.close && !best.usual && surface.length > 1
      && names.some(name => /surname|place|station/.test(name.pos));
    return called || other ? [...names, ...results] : best.matches ? results : [...results, ...names];
  }
  // Some of the results (among the first few) before the others.
  const first = (results, wanted, among = results.length) => {
    const chosen = results.slice(0, among).filter(wanted);
    return [...chosen, ...results.filter(r => !chosen.includes(r))];
  };
  // The first result with some of its senses before its others.
  const sense = ([top, ...rest], wanted) => top ? [{...top, senses: first(top.senses, wanted)}, ...rest] : [];
  // What a small word in kana means after another word, where the dictionary's first answer is
  // what it means alone. Nothing if the dictionary's order will do.
  const particles = {ます: "aux-v", もん: "prt", ちゃ: "exp", ざる: "aux"};
  function inContext(word, {results, ranked}, top, said, after, adverb) {
    // Before を stands a noun: かたずを飲む is 固唾, not 勝たず.
    if (after === "を" && !hasKanji(word) && results[0]?.path.length) {
      const noun = ranked.find(x => x.matches && !x.result.path.length && x.result.pos.includes("n"))?.result;
      if (noun) return first(results, r => r === noun);
    }
    if (!top) return null;
    const verb = top.pos.some(tag => /^v/.test(tag)), stem = /stem$/.test(top.path.at(-1));
    if (word === "まし") return search("ます", "ます").results.filter(r => r.pos.includes("aux-v"));
    if (particles[word]) return first(results, r => !r.path.length && r.pos.includes(particles[word]));
    // 終わったし is "and besides", not する.
    if (word === "し" && !stem && /[ただいうくすつぬぶむぐる]$/.test(said) && top.pos.some(tag => /^(v|adj|cop|aux|exp)/.test(tag))) {
      return first(results, r => !r.path.length && r.pos.includes("prt"));
    }
    if (word === "な") {
      // 静かな: the な of an adjective is だ, not the な of "don't".
      if (after && (/(そう|よう|みたい)$/.test(said) || top.senses.some(({pos}) => pos.includes("adj-na")))) {
        return [...search("だ", "だ").results.slice(0, 1).map(r => ({...r, path: ["attributive"]})), ...results];
      }
      // Only a verb can be forbidden (行くな). いいな is a wish.
      return verb && /[うくぐすつぬぶむる]$/.test(said) ? null : sense(results, ({en}) => /^(wow|right\?)$/.test(en[0]));
    }
    // 本当さ is no "-ness", 子供でも no "but", あまり mostly "not very" (yet 喜びのあまり).
    if (word === "さ" && !after) return sense(results, ({pos}) => pos.includes("prt"));
    if (word === "でも" || word === "だって") return sense(results, ({pos}) => pos.includes("prt"));
    if ((word === "あまり" || word === "ただ") && said !== "の") return sense(results, ({pos}) => pos.includes("adv"));
    if (word === "そば" && said === "の") return first(results, r => /near by$/.test(r.senses[0].en[0]));
    if (word === "てん") return search("てる", "てる").results;
    // しなければならない is "must", してはならない "must not", 好きにならない just なる.
    if (/^なら(ない|なかった)$|^なりません/.test(word) && !/[にく]$/.test(said)) {
      const must = /(ば|きゃ|くては|くちゃ)$/.test(said) || (said === "は" && adverb);
      const path = {ならない: [], ならなかった: ["past"], なりません: ["polite"]}[word] || ["polite", "past"];
      return [...sense(search("ならない", "ならない").results.filter(r => !r.path.length).slice(0, 1).map(r => ({...r, path})),
        ({en}) => (must ? /^must \.\.\./ : /^must not/).test(en[0])), ...results.filter(r => r.path.length)];
    }
    if (word === "ならない") return first(results, r => r.path.length);
    if (/^いけ(ない|ません)$/.test(word) && /(は|ちゃ)$/.test(said)) return sense(results, ({en}) => /^must not/.test(en[0]));
    if (word === "ん") {
      // Inside a sentence ん is no "yes": it is のだ (怒ってるんだろう), の (頭ん中) or ない (知らん).
      const full = /^(だ|で|じゃ|なら)/.test(after) ? "んだ" : /^(中|とこ|ち)/.test(after) ? "の" : "";
      return [...(full ? search(full, full).results.slice(0, 1) : results.filter(r => r.senses[0].en[0] === "not")),
        ...results.filter(r => !r.pos.includes("int") && r.senses[0].en[0] !== "not")];
    }
    // とやった is やる; やった is a cheer only where it starts.
    if (results[0]?.pos.every(tag => tag === "int")) {
      const done = ranked.find(x => x.usual && x.matches && x.result.path.length
        && !x.result.path.some(step => /^(stem|nai-stem|imperative)/.test(step)))?.result;
      if (done) return first(results, r => r === done);
    }
    return null;
  }
  const number = (surface, reading) => ({id: "number/" + surface, headword: surface, reading, pos: ["num"], path: [], senses: []});
  function lookup(surface, reading = "") {
    const {results} = search(norm(surface), norm(reading));
    return results.length ? results : named(norm(surface), norm(reading));
  }

  // What stands on its own only where nothing takes it: お (お金, not お + 金がない), and the
  // stem of a verb (知らない + と, not 知ら + ないと), most of all one in kana: ある + か, not
  // 歩か. Yet not at any price: 飲ま + ないといけない and 見 + てもいい say what is meant.
  function alone({pos, path: [step]}, surface) {
    return step === "nai-stem" ? (hasKanji(surface) ? 6 : 12) : step === "stem" ? 2 : pos.every(tag => tag === "pref") ? 12 : 0;
  }
  // These mean what the dictionary says only where a clause begins: ところで is "by the way", but
  // 駅のところで is "at the place", and おとなしそうだ is no "that's right".
  const openers = /^(時に|ときに|すると|ところで|それに|そこで|それで|それと|ないし|と言った|そうだ|そうです|んじゃ|いいか)$/;
  // And these are other words written alike: なの + か is no 7日, ここ + に座る no "now".
  const chance = /^(なのか|ここに|いかがです|と言い|ところへ|くるわ|もんか|いいん|いでよ|まったくない|ましたら|ましょ|すみませんでした)$/;
  // Small words that begin no other word: めまい + が + した is no 賀した, そんなこと + する no 糊塗.
  const small = /^([がにとでものへかよなしてだちすたい]|から|まで|だけ|しか|くらい|たい|また|なんか|こと|もの|もん|たん|なん)$/;
  // Kana is read as it is written, whatever it sounds like (は わ, を お, いう ゆー).
  const read = (text, heard) => /^[ぁ-ゖァ-ヶー]+$/.test(text) ? text : text === "言う" ? "いう" : heard;
  // Pick a low-cost partition over short runs of Mecari units. Bound the
  // search window even for long lines. Punctuation and whitespace are barriers.
  function segment(tokens) {
    const units = tokens.map((t, i) => ({
      text: norm(t.surface),
      reading: read(norm(t.surface), norm(t.parts.map(p => p.pron).join(""))),
      boundary: /^[\s\p{P}\p{S}]+$/u.test(t.surface),
      // Do not let e.g. 絵を描く hide 描く. Within one accent phrase
      // fixed expressions such as 気を付ける can still be looked up whole.
      topic: t.surface === "は",
      separate: t.surface === "は" || (/^[がを]$/.test(t.surface)
        && tokens[i + 1]?.parts[0]?.phraseStart !== false)
    }));
    const cuts = [], costs = [];
    costs[units.length] = 0;
    for (let i = units.length - 1; i >= 0; i--) {
      cuts[i] = {start: i, end: i + 1, results: []};
      costs[i] = costs[i + 1] + 25;
      let surface = "", reading = "";
      for (let j = i; j < Math.min(i + 10, units.length); j++) {
        // は belongs to the word before it only in a few (実は, 時には), written with kanji.
        const ending = j > i && units[j].topic && hasKanji(surface);
        if (units[j].boundary || (j > i && (tokens[j].leadingWhitespace ||
            (units[j].separate && !ending) || units[j - 1].separate))) break;
        surface += units[j].text;
        reading += units[j].reading;
        if (j > i && surface.length > 24) break;
        const {results, best, ranked} = search(surface, reading);
        if (!best) {
          // The dictionary has nothing here: a name? Not if it takes several tokens and has
          // hiragana: 丘の上 is a place too, but the text means the hill.
          const called = j > i && /[ぁ-ゖ]/.test(surface) ? []
            : j === i && /^\d[\d.,]*[百千万億兆]*$/.test(surface) ? [number(surface, reading)] : named(surface, reading);
          // Just better than an unknown token (25): words the dictionary can explain stay apart.
          if (called.length && costs[j + 1] + 24 < costs[i]) {
            cuts[i] = {start: i, end: j + 1, results: called};
            costs[i] = costs[j + 1] + 24;
          }
          continue;
        }
        if (j > i && !best.matches) continue;
        if (j > i && (chance.test(surface) || (openers.test(surface) && i > 0 && !units[i - 1].boundary))) continue;
        // 今晩は雨 is no greeting, and 好きでは no form of 好き.
        if (ending && (best.result.pos.includes("int") || best.result.path.length)) continue;
        const cost = costs[j + 1] + best.cost + alone(best.result, surface)
          // に + なった is not 担った.
          + (j > i && best.bare && small.test(units[i].text) && !best.result.pos.includes("exp") && !/^なん[のだでとなら]/.test(surface) ? 12 : 0);
        // On a tie the longer word wins: 動けなく + なった, not 動け + なくなった.
        if (j === i || cost <= costs[i]) {
          cuts[i] = {start: i, end: j + 1, results, ranked};
          costs[i] = cost;
        }
      }
    }
    const groups = [];
    for (let i = 0; i < tokens.length; i = cuts[i].end) groups.push(cuts[i]);
    groups.forEach((group, g) => {
      const text = ({start, end}) => units.slice(start, end).map(u => u.text).join("");
      const next = groups[g + 1], prev = groups[g - 1];
      const word = text(group), before = prev && !units[prev.end - 1].boundary ? prev : null;
      const after = next && !units[next.start].boundary ? text(next) : "";
      const meant = group.ranked && inContext(word, group, before && (before.results[0] || {pos: [], path: [], senses: []}), before ? text(before) : "", after,
        /く$/.test(groups[g - 2] ? text(groups[g - 2]) : ""));
      if (meant) return group.results = meant;
      if (group.ranked) group.results = withNames(word, units.slice(group.start, group.end)
        .map(u => u.reading).join(""), group, next ? text(next) : "");
      // いやな and もっともな are the adjectives 嫌 and 尤も.
      if (after === "な" && !units[next.end]?.boundary && next.end < units.length) {
        group.results = first(group.results, r => r.senses.some(sense => sense.pos.includes("adj-na")), 4);
      }
    });
    groups.forEach((group, g) => setPhrase(units, groups[g - 2], groups[g - 1], group));
    return groups.map(({start, end, results, phrase}) => phrase ? {start, end, results, phrase} : {start, end, results});
  }

  // を and が keep a noun and its verb apart (so 絵を描く does not hide 描く), which
  // leaves the verb of a set phrase on its own: つく in 嘘をつく. If noun + particle +
  // dictionary form is an entry, attach it, and let its spellings (嘘を吐く) say
  // which homophone this is. Evidence only: the verb's own entries all remain.
  const hasKanji = text => /[㐀-鿿々]/.test(text);
  function setPhrase(units, noun, particle, verb) {
    if (!noun || !verb.ranked || particle.end - particle.start !== 1) return;
    const mark = units[particle.start].text;
    if (mark !== "を" && mark !== "が") return;
    const head = units.slice(noun.start, noun.end).map(u => u.text).join("") + mark;
    const tried = new Set();
    for (const {result} of verb.ranked.slice(0, 12)) {
      for (const tail of [result.headword, result.reading]) {
        const key = norm(head + tail);
        if (tried.has(key)) continue;
        tried.add(key);
        const row = entries(key).find(([, , , definitions]) => definitions.some(([pos]) => pos.includes("exp")));
        if (!row) continue;
        verb.phrase = search(key, "").results.find(r => r.id === row[0]);
        const tails = new Set(row[1].filter(k => !rare(k[2])).map(k => norm(k[0])).filter(k => k.includes(mark))
          .map(k => k.slice(k.indexOf(mark) + 1)).filter(hasKanji));
        const named = verb.ranked.filter(x => x.kanji.some(k => tails.has(norm(k))));
        if (named.length) {
          const first = new Set(named.map(x => x.result));
          verb.results = [...first, ...verb.results.filter(r => !first.has(r))];
        }
        return;
      }
    }
  }
  return {lookup, segment};
}
if (typeof module !== "undefined" && module.exports) module.exports = {openLexicon};
