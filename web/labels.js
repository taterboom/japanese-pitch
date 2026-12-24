/*
 * Display names for dictionary tags: [Chinese, English]. Interface languages
 * other than Chinese use the English column, as the definitions do.
 * POS: JMdict part-of-speech codes, and what a name can name (shared/lookup.js). PATH: the inflection steps shared/lookup.js
 * reports between a dictionary form and the word in the sentence.
 */
window.LABELS = {
  POS: {
    "n": ["名词", "noun"], "n-adv": ["副词性名词", "adverbial noun"], "n-t": ["时间名词", "time noun"],
    "n-suf": ["名词后缀", "noun suffix"], "n-pref": ["名词前缀", "noun prefix"],
    "n-pr": ["专名", "proper noun"], "adj-i": ["い形容词", "i-adjective"], "adj-ix": ["い形容词", "i-adjective"],
    "adj-na": ["な形容词", "na-adjective"], "adj-no": ["の修饰", "no-adjective"],
    "adj-pn": ["连体词", "pre-noun adjective"], "adj-t": ["タル形容词", "taru adjective"],
    "adv": ["副词", "adverb"], "adv-to": ["副词", "adverb"],
    "conj": ["接续词", "conjunction"], "cop": ["系词", "copula"],
    "num": ["数词", "numeral"], "ctr": ["量词", "counter"], "pn": ["代词", "pronoun"],
    "v1": ["一段动词", "ichidan verb"], "v5": ["五段动词", "godan verb"],
    "vs": ["サ变动词", "suru verb"], "vk": ["カ变动词", "kuru verb"],
    "vi": ["自动词", "intransitive"], "vt": ["他动词", "transitive"],
    "aux": ["助动词", "auxiliary"], "aux-v": ["补助动词", "auxiliary verb"],
    "aux-adj": ["补助形容词", "auxiliary adjective"], "prt": ["助词", "particle"],
    "exp": ["惯用表达", "expression"], "int": ["感叹词", "interjection"],
    "pref": ["接头词", "prefix"], "suf": ["接尾词", "suffix"], "unc": ["未分类", "unclassified"],
    "surname": ["姓", "surname"], "place": ["地名", "place name"],
    "station": ["车站", "station"], "given": ["名字", "given name"]
  },
  PATH: {
    "polite": ["敬体", "polite"], "negative": ["否定", "negative"], "past": ["过去", "past"],
    "volitional": ["意志形", "volitional"], "te": ["て形", "te-form"], "tari": ["たり形", "tari-form"],
    "tara-conditional": ["たら形", "tara conditional"], "ba-conditional": ["ば形", "ba conditional"],
    "want to": ["愿望", "want to"], "looks like": ["样态", "looks like"], "too much": ["过度", "too much"],
    "easy to": ["容易", "easy to"], "hard to": ["难以", "hard to"], "while": ["同时进行", "while"],
    "polite command": ["礼貌命令", "polite command"], "continuous": ["持续", "continuous"],
    "completed": ["完成", "completed"], "prepared": ["预先做", "done in advance"], "try": ["尝试", "try"],
    "go on": ["ていく", "go on"], "come": ["てくる", "come to"],
    "given to me": ["てくれる", "done for me"], "given to another": ["てあげる", "done for someone"],
    "received": ["てもらう", "have it done"], "request": ["请求", "request"],
    "passive": ["被动", "passive"], "causative": ["使役", "causative"], "potential": ["可能", "potential"],
    "potential or passive": ["可能或被动", "potential or passive"],
    "imperative": ["命令形", "imperative"], "adverbial": ["副词用法", "adverbial"], "plain": ["普通形", "plain"],
    "attributive": ["连体形", "attributive"], "stem": ["连用形", "verb stem"], "nai-stem": ["未然形", "negative stem"]
  }
};
