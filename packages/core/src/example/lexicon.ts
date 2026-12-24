/**
 * The words of Talori, an invented language. Any likeness to words of real languages is an accident.
 * The English glosses are what the texts in texts.ts are written with.
 */

export type WordKind = 'noun' | 'verb' | 'adjective' | 'small' | 'name' | 'place';

export interface LexiconWord {
  word: string;
  gloss: string;
  kind: WordKind;
  /** Where the plural is no ending but a word of its own, as in English "mice". */
  plural?: string;
}

const NOUNS = `
kuma grandmother, apo grandfather, nela mother, daru father, pilu child/pelir, suri sister, beko brother, velo friend,
ŋemi neighbour, tiku teacher, lafo farmer, rabo miller, oshta fisher, hirto shepherd, dunela weaver, kelmi baker,
gorum smith, melöki healer, lodara singer, benu guest, tireli traveller, vema woman, horu man, lushi girl, taku boy,
ŋoru person/ŋarim, baltu elder,
tala house, hevi river, velka hill, mira view, sole sun, lunö moon, meru lake, dosha forest, taro field, gemo stone,
haldu mountain, riva road, arko bridge, kabu village, teŋa market, iola sky, tisi star, feru wind, losha rain, hönu snow,
numa cloud, aivu water, pira fire, doma ground, oketa tree, lefi leaf, simela flower, hirba grass, rodu root, semu seed,
nuri night, diru day, ruvi morning, veska evening, hilma winter, sovara summer, tavil spring, gosta autumn, anu year,
mösha month, setu week, temi time, buruŋ valley, sholu shore, kivi island, vadeŋ well, öra air,
porsha door, fenti window, tavlo table, sikla chair, lega bed, kosela kitchen, tevu roof, murta wall, hortu garden,
rabosh mill, skolu school, bakun boat, retiŋ net, vagoru cart, lampi lamp, shemo candle, kesta basket, poti pot, kuperi cup,
noshi knife, lusi spoon, takana blanket, vesti coat, hapu hat, shuri shoe, sako bag, korda rope, klevi key, belar bell,
hamöri hammer, övela oven, tegel wheel, papiri paper, buku book, ledu letter, vordi word, talori language, nomi name,
ta'ori story, sirana song, dansu dance, lodu voice, dora slumber, sholemi dream, shana joy, travu work, festa feast,
gavo gift, lerna lesson, soluri answer, kuselu question, numeri number, bildu picture, tafel board, pena pen,
lebo bread, farun flour, saluŋ salt, meli honey, milku milk, kashel cheese, buteri butter, ovo egg, ösha fish, supa soup,
omela apple, pirun pear, bero berry, uŋela onion, karota carrot, fabu bean, kapusha cabbage, nöti nut, olivu oil, tea'i tea,
doshu dough, tasha taste, funil bottom, topi top, halvu half,
lisu fox/lösen, vuko wolf, orsum bear, hanu horse, vashka cow, shefi sheep, kosö goat, hundi dog, mishka cat, avio bird,
kokora hen, köla crow, goshi goose, bina bee, fromi ant, rana frog, museti mouse,
dimu smoke, leva light, ora hour, gormu body, bukashi corner, neva sorrow,
mano hand, kapo head, oku eye, orela ear, pede foot, koru heart, haru hair, ventu belly, kelesh back`;

const VERBS = `
mira see, sira sing, dora sleep, vena come, go'a go, kana walk, kura run, sheda sit, stava stand, lora speak, tela tell,
rida laugh, plora cry, manŋa eat, biba drink, kosha cook, bakesa bake, misha mix, lava wash, seka cut, fila fill,
versa pour, varma warm, kula cool, hetö wait, serka search, tröva find, pera lose, dona give, prena take, porta carry,
meta put, apela call, kona know, pensa think, lerne learn, lesa read, skrive write, konta count, mala paint, helpe help,
bilda build, repara mend, köpa buy, venda sell, arbe grow, planta plant, reköla gather, ame love, fure fear, vola fly,
nata swim, pleva rain-down, ventö blow, brila shine, abre open, klosa close, komensa begin, fina end, resta stay,
partö leave, retura return, köre drive, tira pull, posha push, lifta lift, hana hang, dansa dance-about, doŋa play,
ushi hear, ava have, vesha wear, tena hold, gira turn, sume add, dova must, vuraga labour, poshe can, ditö shout, sterö lie-down,
visö visit, invita invite, danke thank, promesa promise, sembla seem, vive live`;

const ADJECTIVES = `
lepu soft, teru deep, granu big, shiko small, novi new, stara old, bela beautiful, hela bright, tuma dark, varmu warm-hot,
fredi cold, loŋu long, korte short, alta high, basho low, rapo quick, lente slow, dulö sweet, salne salty, freska fresh,
sushu dry, möre wet, tarde late, erlu early, plenö full, vuda empty, forta strong, fulu tired, gela happy, triŋu sad,
kalma quiet, sprela loud, bona good, mala'u bad, röda red, verö green, bluno blue, geltu yellow, blanka white, nerö black,
ripo ripe, tule whole, prosho near, veite far, klara clear, lesu easy, duro hard, preti ready, dreda dear`;

const SMALL = `
ile and, ano or, ma'u but, lo'i because, oru by, supe under, tave behind, hola over, medi between, fora before, nalu after,
tego until, mölu very, sulo only, retu again, semi always, nesemi never, imö now, diruma today, erish yesterday,
manelu tomorrow, heti here, dasu there, koshi where, kiro who, kelu what, kuven when, kerö why, keshem how, sa this, da that,
tudo all, molta many, aliku some, oni every, ti'a yes, noi no, mi I, tu you, ela she, elo he, eta it, noma we, ti'o there-is,
ti'ot there-was, vo is, vot was, nevo is-not, nevot was-not, elano they, si if, komu like, tosto soon, haste maybe, meshu together, sölu alone, so so, ŋa oh, hei hey,
hapa one, vedu two, tiri three, kelva four, mishö five, sheku six, hepti seven, ogu eight, nivu nine, desho ten, sadel hundred,
po for, sen without, alo then, tanto so-much, prima first, sekun second, plu more, nekiro nobody, neku nothing, sha'i too, vele please, dalo from, tilu while`;

const NAMES = `Sena, Tomi, Noreka, Ruŋo, Belu, Tishe, Halvar, Imöle, Daveka, Oshin, Merilu, Kaleŋ, Pirelo, Ansha, Volumi, Ureti`;
const PLACES = `Sorem, Lumare, Hevidoro, Öshtel, Kabuŋa, Talavir`;

function read(list: string, kind: WordKind): LexiconWord[] {
  return list
    .trim()
    .split(/,\s*/)
    .map((item) => {
      const [word = '', rest = word] = item.split(' ');
      const [gloss = '', plural] = rest.split('/');
      return { word, gloss, kind, ...(plural && { plural }) };
    });
}

export const LEXICON: readonly LexiconWord[] = [
  ...read(NOUNS, 'noun'),
  ...read(VERBS, 'verb'),
  ...read(ADJECTIVES, 'adjective'),
  ...read(SMALL, 'small'),
  ...read(NAMES, 'name'),
  ...read(PLACES, 'place'),
];
