/*
 * Vendored from @johnmorrisdotca/jisho 2.12.0, dist/deinflect.js (MIT, see jisho-LICENSE.txt).
 * Only change: the ES module export is replaced by a plain function plus a CommonJS
 * guard at the end, so the same file loads in a classic worker, a <script> and Node.
 */
/**
 * Deinflection: the dictionary forms a conjugated word could come from, and the path from there to it. 食べなかった is the
 * negative and then the past of 食べる. A rule table of a few hundred endings (written out from a few dozen templates) does the
 * walking, in no data and no network: it only proposes. Which proposals are real is for the dictionary to say, by the kind of
 * word each would have to be (see `kinds` of a `Word`), and `findInflected` and `inflectedOf` ask it.
 *
 * Covered: godan and ichidan verbs, する (and a noun with する, 勉強した) and 来る (in kanji and kana), い adjectives, and な
 * adjectives with だ, です and ではない; in the polite, negative, past, te, conditional, volitional, potential, passive,
 * causative and causative-passive forms, with want-to (たい), looks-like (そう), too-much (すぎる), easy-to and hard-to, while
 * (ながら) and the commonest verbs a te-form leads (ている, てしまう, ておく, てみる, ていく, てくる, てくれる, てあげる, てもらう),
 * and chains of them. Also covered: plain imperatives, the negatives 〜ず（に） and 〜ぬ, and irregular ます forms of five honorific and
 * polite verbs. The guides give the sources and the limits of these rules.
 */
const MAX_STEPS = 6;
const rule = (from, to, [, labels, needs = ""], gives, only) => ({
    from,
    to,
    path: labels.split(","),
    needs,
    gives,
    only,
});
const POLITE = [
    ["ます", "polite"],
    ["ました", "polite,past"],
    ["ません", "polite,negative"],
    ["ませんでした", "polite,negative,past"],
    ["ましょう", "polite,volitional"],
    ["まして", "polite,te"],
];
/** The endings that follow a verb's stem (食べ-, 書き-). */
const STEM = [
    ...POLITE,
    ["たい", "want to", "a"],
    ["そう", "looks like"],
    ["すぎる", "too much", "i"],
    ["やすい", "easy to", "a"],
    ["にくい", "hard to", "a"],
    ["ながら", "while"],
    ["なさい", "polite command"],
];
/** The te-form of a verb leads a helper verb, which itself conjugates: 食べていた is 食べて + いる, past. */
const HELPERS = [
    ["ている", "て", "continuous", "i"],
    ["てる", "て", "continuous", "i"],
    ["でいる", "で", "continuous", "i"],
    ["でる", "で", "continuous", "i"],
    ["てしまう", "て", "completed", "g"],
    ["ちゃう", "て", "completed", "g"],
    ["でしまう", "で", "completed", "g"],
    ["じゃう", "で", "completed", "g"],
    ["ておく", "て", "prepared", "g"],
    ["とく", "て", "prepared", "g"],
    ["でおく", "で", "prepared", "g"],
    ["どく", "で", "prepared", "g"],
    ["てみる", "て", "try", "i"],
    ["でみる", "で", "try", "i"],
    ["ていく", "て", "go on", "g"],
    ["でいく", "で", "go on", "g"],
    ["てくる", "て", "come", "k"],
    ["でくる", "で", "come", "k"],
    ["てくれる", "て", "given to me", "i"],
    ["でくれる", "で", "given to me", "i"],
    ["てあげる", "て", "given to another", "i"],
    ["であげる", "で", "given to another", "i"],
    ["てもらう", "て", "received", "g"],
    ["でもらう", "で", "received", "g"],
    ["てください", "て", "request", ""],
    ["でください", "で", "request", ""],
];
const NEGATIVE = ["ない", "negative", "a"];
const LITERARY_NEGATIVES = [
    ["ず", "negative"],
    ["ずに", "negative"],
    ["ぬ", "negative"],
];
function verbRules(verb, gives, only) {
    const make = (from, to, template) => rule(from, to, template, gives, only);
    const literaryNegativeStem = verb.literaryNegativeStem ?? verb.a;
    return [
        ...STEM.map((template) => make(verb.i + template[0], verb.to, template)),
        make(verb.a + NEGATIVE[0], verb.to, NEGATIVE),
        ...LITERARY_NEGATIVES.map((template) => make(literaryNegativeStem + template[0], verb.to, template)),
        ...verb.voices.map((template) => make(template[0], verb.to, template)),
        make(verb.ba, verb.to, ["", "ba-conditional"]),
        make(verb.volitional, verb.to, ["", "volitional"]),
        ...verb.imperative.map((ending) => make(ending, verb.to, ["", "imperative"])),
        make(verb.te, verb.to, ["", "te", "t"]),
        make(verb.ta, verb.to, ["", "past"]),
        make(`${verb.ta}ら`, verb.to, ["", "tara-conditional"]),
        make(`${verb.ta}り`, verb.to, ["", "tari"]),
    ];
}
/** Each godan ending with the kana of its rows: the dictionary form, the い, あ, え and お rows, and the te and past endings. */
const GODAN = [
    ["う", "い", "わ", "え", "お", "って", "った"],
    ["く", "き", "か", "け", "こ", "いて", "いた"],
    ["ぐ", "ぎ", "が", "げ", "ご", "いで", "いだ"],
    ["す", "し", "さ", "せ", "そ", "して", "した"],
    ["つ", "ち", "た", "て", "と", "って", "った"],
    ["ぬ", "に", "な", "ね", "の", "んで", "んだ"],
    ["ぶ", "び", "ば", "べ", "ぼ", "んで", "んだ"],
    ["む", "み", "ま", "め", "も", "んで", "んだ"],
    ["る", "り", "ら", "れ", "ろ", "って", "った"],
];
/** An ichidan stem ends in an え or い row kana, or in a kanji: this keeps 取る and 帰る from being read as 取れる's and 帰れる's ichidan kin. */
const ICHIDAN_STEM = /[㐀-鿿々いきぎしじちぢにひびぴみりえけげせぜてでねへべぺめれイキギシジチヂニヒビピミリエケゲセゼテデネヘベペメレ]る$/;
/** 行く is the one godan verb whose te and past endings are not its row's. */
const IKU = /[行い]く$/;
/** The kana of 来る, only where no kanji comes before it (持ってきた), because after a kanji 行きます is 行く and never 行くる. */
const KANA_KURU = /(?:^|[^㐀-鿿々])くる$/;
const godanRules = GODAN.flatMap(([to, i, a, e, o, te, ta]) => verbRules({
    to,
    i,
    a,
    voices: [
        [`${a}れる`, "passive", "i"],
        [`${a}せる`, "causative", "i"],
        [`${a}せられる`, "causative,passive", "i"],
        [`${a}される`, "causative,passive", "i"],
        [`${e}る`, "potential", "i"],
    ],
    ba: `${e}ば`,
    volitional: `${o}う`,
    imperative: [e],
    te,
    ta,
}, "g"));
const ichidanRules = verbRules({
    to: "る",
    i: "",
    a: "",
    voices: [
        ["られる", "potential or passive", "i"],
        ["れる", "potential", "i"],
        ["させる", "causative", "i"],
        ["させられる", "causative,passive", "i"],
    ],
    ba: "れば",
    volitional: "よう",
    imperative: ["ろ", "よ"],
    te: "て",
    ta: "た",
}, "i", ICHIDAN_STEM);
/** する, as the verb itself (愛した is 愛する) and as the noun that takes it (勉強した is 勉強). */
const SURU = {
    to: "する",
    i: "し",
    a: "し",
    literaryNegativeStem: "せ",
    voices: [
        ["される", "passive", "i"],
        ["させる", "causative", "i"],
        ["させられる", "causative,passive", "i"],
    ],
    ba: "すれば",
    volitional: "しよう",
    imperative: ["しろ", "せよ"],
    te: "して",
    ta: "した",
};
const suruRules = [...verbRules(SURU, "s"), ...verbRules({ ...SURU, to: "" }, "s")];
/** 来る in kanji (来ない) and in kana (こない, 持ってきた). */
const KURU = [
    [
        {
            to: "来る",
            i: "来",
            a: "来",
            voices: [
                ["来られる", "potential or passive", "i"],
                ["来させる", "causative", "i"],
                ["来させられる", "causative,passive", "i"],
            ],
            ba: "来れば",
            volitional: "来よう",
            imperative: ["来い"],
            te: "来て",
            ta: "来た",
        },
        undefined,
    ],
    [
        {
            to: "くる",
            i: "き",
            a: "こ",
            voices: [
                ["こられる", "potential or passive", "i"],
                ["こさせる", "causative", "i"],
                ["こさせられる", "causative,passive", "i"],
            ],
            ba: "くれば",
            volitional: "こよう",
            imperative: ["こい"],
            te: "きて",
            ta: "きた",
        },
        KANA_KURU,
    ],
];
const kuruRules = KURU.flatMap(([verb, only]) => verbRules(verb, "k", only));
/** These verbs take い before ます where other godan verbs ending in る take り. */
const POLITE_I = /^(?:いらっしゃる|おっしゃる|仰る|なさる|為さる|くださる|下さる|ござる|御座る)$/;
const politeIRules = POLITE.map((template) => rule(`い${template[0]}`, "る", template, "g", POLITE_I));
/** The i-adjective, whose endings follow the stem (高-). */
const adjectiveRules = [
    ["かった", "past"],
    ["かったら", "tara-conditional"],
    ["かったり", "tari"],
    ["くない", "negative", "a"],
    ["くて", "te"],
    ["く", "adverbial"],
    ["ければ", "ba-conditional"],
    ["そう", "looks like"],
    ["すぎる", "too much", "i"],
    ["いです", "polite"],
    ["かったです", "past,polite"],
    ["くないです", "negative,polite"],
    ["くありません", "negative,polite"],
    ["くありませんでした", "negative,past,polite"],
]
    .map((template) => rule(template[0], "い", template, "a"))
    .concat([rule("なさそう", "ない", ["", "looks like"], "a")]);
/** The na-adjective, which takes the copula and does not conjugate itself (静かだった). */
const naRules = [
    ["だ", "plain"],
    ["です", "polite"],
    ["だった", "past"],
    ["でした", "polite,past"],
    ["だったら", "tara-conditional"],
    ["ではない", "negative"],
    ["じゃない", "negative"],
    ["ではなかった", "negative,past"],
    ["じゃなかった", "negative,past"],
    ["ではありません", "polite,negative"],
    ["じゃありません", "polite,negative"],
    ["ではありませんでした", "polite,negative,past"],
    ["じゃありませんでした", "polite,negative,past"],
].map((template) => rule(template[0], "", template, "n"));
const helperRules = HELPERS.map(([ending, to, labels, needs]) => rule(ending, to, ["", labels, needs], "t"));
/** 行く: って and った are its te and past endings, where the く row has いて and いた. */
const ikuRules = [
    ["って", "te", "t"],
    ["った", "past"],
    ["ったら", "tara-conditional"],
    ["ったり", "tari"],
].map((template) => rule(template[0], "く", template, "g", IKU));
const RULES = [
    ...godanRules,
    ...ichidanRules,
    ...adjectiveRules,
    ...suruRules,
    ...kuruRules,
    ...naRules,
    ...helperRules,
    ...ikuRules,
    ...politeIRules,
];
const BY_LAST = new Map();
for (const one of RULES) {
    const last = one.from.slice(-1);
    BY_LAST.set(last, [...(BY_LAST.get(last) ?? []), one]);
}
/**
 * The dictionary forms a written word could be conjugated from, with the path from each to the word: the endings are taken off one
 * at a time, outermost first, as a learner does, so 食べなかった is the past of 食べない, which is the negative of 食べる. This
 * only proposes, from endings alone, so it also proposes forms that are no word (食べなかう); the dictionary says which are real,
 * by the kind of word each must be. `findInflected` and `inflectedOf` ask it. A form is proposed once, by the shortest path that
 * reaches it. Nothing here fetches, and it never throws.
 *
 * @param text - A written word, made plain (`normalizeText`): kana, or kana and kanji.
 * @returns The proposals, shortest path first, none for a word no ending fits.
 * @example
 * ```ts
 * import { deinflect } from "@johnmorrisdotca/jisho/deinflect";
 *
 * console.log(deinflect("食べなかった").filter((one) => one.base === "食べる")); // [{ base: "食べる", kind: "i", path: ["negative", "past"] }]
 * ```
 */
function deinflect(text) {
    if (typeof text !== "string" || text === "")
        return [];
    const found = [];
    const seen = new Set([`${text}\0`]);
    let frontier = [{ text, type: "", path: [] }];
    for (let step = 0; step < MAX_STEPS && frontier.length > 0; step++) {
        const next = [];
        for (const state of frontier) {
            for (const one of BY_LAST.get(state.text.slice(-1)) ?? []) {
                if (!state.text.endsWith(one.from) || (state.type !== "" && !one.needs.includes(state.type)))
                    continue;
                const base = state.text.slice(0, state.text.length - one.from.length) + one.to;
                const key = `${base}\0${one.gives}`;
                if (base.length < (one.to === "" ? 1 : 2) || seen.has(key) || (one.only !== undefined && !one.only.test(base)))
                    continue;
                seen.add(key);
                const path = [...one.path, ...state.path];
                next.push({ text: base, type: one.gives, path });
                if (one.gives !== "t")
                    found.push({ base, kind: one.gives, path });
            }
        }
        frontier = next;
    }
    return found;
}
if (typeof module !== "undefined" && module.exports) module.exports = { deinflect: deinflect };
