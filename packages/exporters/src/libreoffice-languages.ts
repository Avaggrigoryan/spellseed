/**
 * How LibreOffice sees a language. It compares the language of a text with the languages of a
 * dictionary letter by letter, so "cy" does nothing for a text marked "cy-GB", and a language that
 * is not in its menus cannot be chosen at all unless an extension registers it.
 */

/**
 * The languages in the menus of LibreOffice 24.2 (svtools/inc/langtab.hrc, resolved through
 * i18nlangtag/source/isolang/isolang.cxx). Later ones only add to the comfort: a language we
 * register although LibreOffice has it by then is not listed twice.
 */
const IN_MENUS = `
  af-NA af-ZA ak-GH am-ET an-ES apt-IN ar ar-AE ar-BH ar-DJ ar-DZ ar-EG ar-ER ar-IL ar-IQ ar-JO ar-KM ar-KW
  ar-LB ar-LY ar-MA ar-MR ar-OM ar-PS ar-QA ar-SA ar-SD ar-SO ar-SY ar-TD ar-TN ar-YE art-Cyrl-x-interslv
  art-Latn-x-interslv as-IN ast-ES av-RU axk-CF axk-CG az-AZ az-Cyrl-AZ be-BY beq-CG bg-BG bkw-CG bm-ML bn-BD
  bn-IN bo-CN bo-IN br-FR brx-IN bs-BA buc-YT bvx-CG bzd-CR ca-ES ca-ES-valencia cjp-CR ckb-IQ ckb-IR cop-EG
  crk-Cans-CA crk-Latn-CA cs-CZ csb-PL cu-RU cv-RU cy-GB da-DK dde-CG de-AT de-BE de-CH de-DE de-LI de-LU
  dgo-IN dsb-DE dv-MV dz-BT ebo-CG ee-GH el-GR emk-Latn-GN en-AU en-BS en-BW en-BZ en-CA en-DK en-GB
  en-GB-oxendict en-GH en-GM en-HK en-IE en-IL en-IN en-JM en-KE en-LK en-MU en-MW en-MY en-NA en-NG en-NZ
  en-PH en-TT en-US en-ZA en-ZM en-ZW eo es-AR es-BO es-CL es-CO es-CR es-CU es-DO es-EC es-ES es-GT es-HN
  es-MX es-NI es-PA es-PE es-PR es-PY es-SV es-UY es-VE et-EE eu-ES fa-IR fi-FI fj-FJ fkv-NO fo-FO fon-BJ
  fr-BE fr-BF fr-BJ fr-CA fr-CH fr-CI fr-FR fr-LU fr-MC fr-ML fr-MU fr-NE fr-SN fr-TG frp-CH frp-FR frp-IT
  fur-IT fy-NL ga-IE gcf-GP gd-GB gl-ES grc-GR gsc-FR gu-IN gug-PY gym-PA ha-Latn-GH ha-Latn-NG haw-US he-IL
  hi-IN hil-PH hr-HR hsb-DE ht-HT hu-HU hu-Hung-HU hy-AM hy-IR hy-RU hyw-AM ia id-ID ie ilo-PH is-IS it-CH
  it-IT iyx-CG ja-JP jbo ka-GE kaa-Latn-UZ kab-DZ kbd-RU kca-RU ki-KE kk-KZ kkw-CG kl-GL km-KH kmr-Latn-SY
  kmr-Latn-TR kn-IN kng-CG ko-KR koi-RU kok-IN kpv-RU ks-Arab ks-Deva-IN ksf-CM ktu-CD ktz-NA kum-RU kw-GB
  ky-CN ky-KG la-VA lb-LU ldi-CG lg-UG lgr-SB lif-NP lij-IT liv-RU lld-IT ln-CD lo-LA lt-LT ltg-LV lv-LV
  mai-IN mdf-RU mdw-CG mfe-MU mhr-RU mi-NZ min-ID mk-MK mkw-CG ml-IN mn-MN mn-Mong-MN mnc-CN mni-IN mos-BF
  mr-IN mrj-RU ms-Arab-BN ms-Arab-MY ms-BN ms-MY mt-MT my-MM myv-RU nb-NO nds-DE ne-IN ne-NP ngz-CG nhr-BW
  nio-RU njx-CG njy-CG nl-BE nl-NL nn-NO nog-RU nqo-GN nr-ZA nso-ZA ny-MW oc-ES-aranes oc-FR olo-RU om-ET
  or-IN pa-IN pap-AN pap-AW pap-BQ pap-CW pdc-US pdt-CA pi-Latn pi-Thai pjt-AU pl-PL plt-MG pt-AO pt-BR pt-MZ
  pt-PT pui-CO puu-CG quh-BO qul-BO quz-EC rhg-Rhog-MM rm-CH ro-MD ro-RO ru-RU rue-SK rue-UA rw-RW sa-IN
  sat-IN sc-IT sd-Arab-PK sd-Deva-IN sdc-IT sdh-IQ sdh-IR sdj-CG sdn-IT se-FI se-NO se-SE sg-CF shs-CA si-LK
  sid-ET sjd-RU sje-SE sjo-CN sk-SK skr-PK sl-SI sma-NO sma-SE smj-NO smj-SE smn-FI sms-FI so-SO sq-AL sr-CS
  sr-Latn sr-Latn-CS sr-Latn-ME sr-Latn-RS sr-ME sr-RS src-IT sro-IT ss-ZA st-LS st-ZA sun-ID sv-FI sv-SE
  sw-KE sw-TZ swb-YT szl-PL ta-IN te-IN tek-CG tet-ID tet-TL tg-TJ th-TH ti-ER ti-ET tk-TM tl-PH tlh tn-BW
  tn-ZA tpi-PG tr-TR ts-ZA tsa-CG tt-RU ty-PF tyx-CG udm-RU ug-CN uk-UA ur-IN ur-PK uz-Cyrl-UZ uz-UZ ve-ZA
  vec-IT vep-RU vi-VN vif-CG vro-EE wa-BE xcl-AM xh-ZA xku-CG yaf-CD yi-IL yi-US yo-NG yom-CG yrk-RU zh-CN
  zh-HK zh-MO zh-SG zh-TW zu-ZA
`.trim().split(/\s+/);

/** The menus LibreOffice sorts languages into, by the script of the text. */
export type LibreOfficeMenu = 'western' | 'asian' | 'complex';

export interface LibreOfficeLanguage {
  /** Every tag the dictionary is announced for. */
  locales: string[];
  /** The tag to add to the menus, or null when LibreOffice has the language already. */
  register: string | null;
  menu: LibreOfficeMenu;
}

/** As LibreOffice's own break iterator answers; every script not named here is "complex". */
const WESTERN = new Set([
  'Armn', 'Cans', 'Cher', 'Copt', 'Cprt', 'Cyrl', 'Geor', 'Glag', 'Goth', 'Grek', 'Hung', 'Ital', 'Latn', 'Ogam',
  'Osma', 'Runr', 'Shaw',
]);
const ASIAN = new Set(['Bopo', 'Hang', 'Hani', 'Hira', 'Kana', 'Kits', 'Tang', 'Yiii']);

/** Where LibreOffice's menu says something else than the likely script of the tag. */
const MENU_SCRIPT: Record<string, string> = { 'sr-ME': 'Cyrl' };

function parse(tag: string): Intl.Locale {
  return new Intl.Locale(tag);
}

/** True for tags of nothing but language, script and region. */
function isPlain(locale: Intl.Locale): boolean {
  return [locale.language, locale.script, locale.region].filter((part) => part !== undefined).join('-') === locale.toString();
}

/** Languages that LibreOffice lists under a narrower code. */
const NARROWER: Record<string, readonly string[]> = { mg: ['plt'], ku: ['kmr', 'ckb'] };

/** `script` is the ISO 15924 code of the letters the dictionary is really written in. */
export function libreOfficeLanguage(tag: string, script: string): LibreOfficeLanguage {
  const menu = WESTERN.has(script) ? 'western' : ASIAN.has(script) ? 'asian' : 'complex';
  let own = parse(tag);
  // "az" for a text in Arabic letters would end up in the menu for Latin ones, where it is of no use.
  const usual = own.maximize().script;
  if (own.script === undefined && usual !== undefined && usual !== script && !ASIAN.has(script)) {
    own = new Intl.Locale(own, { script });
  }
  const full = own.maximize();
  const codes = [own.language, ...(NARROWER[own.language] ?? [])];
  const matches = IN_MENUS.filter((known) => {
    const other = parse(known);
    if (!codes.includes(other.language)) return false;
    if (!isPlain(own) || !isPlain(other)) {
      // "ca-valencia" is what LibreOffice calls "ca-ES-valencia".
      const anywhere = own.region === undefined && other.region !== undefined;
      return own.toString() === (anywhere ? other.toString().replace(`-${other.region!}`, '') : other.toString());
    }
    return (MENU_SCRIPT[known] ?? other.maximize().script) === full.script && (own.region === undefined || own.region === other.region);
  });

  // LibreOffice knows more languages than it lists (Igbo, Wolof, Fula, Manx and others). One of those is
  // only added to the menus when it is registered with a region, so the usual one goes with the name.
  const region = isPlain(own) && own.region === undefined && /^[A-Z]{2}$/.test(full.region ?? '') ? full.region : undefined;
  const complete = region === undefined ? own : new Intl.Locale(own, { region });
  const names = [tag, own.toString(), ...(region === undefined || tag.includes('-') ? [] : [`${tag}-${region}`]), complete.toString()];
  return {
    locales: [...new Set(matches.length > 0 ? [tag, own.toString(), ...matches] : names)],
    register: matches.length > 0 ? null : complete.toString(),
    menu,
  };
}
