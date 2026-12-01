export const STOPWORDS = new Set(
  (
    'ang ng mga sa na at ay si sina ni nina kay kina ito iyon iyan dito doon para nang may mayroon hindi din rin ' +
    'lamang lang pa po kung dahil o isang isa kanilang kanyang nila niya siya sila kami tayo natin namin ating aming ' +
    'ka ko mo ba bilang upang tulad gaya mula hanggang the a an of to in and or is are was were be been by for with ' +
    'as on at that this these those it its from into which who whom what when where how than then also such'
  ).split(' '),
);

import { tokens } from './normalize';

export function contentWords(s: string): string[] {
  return tokens(s).filter((t) => !STOPWORDS.has(t));
}

/** Words that are never good green words for auto-picking (generic definition verbs and fillers). Grading still uses STOPWORDS. */
export const AUTO_HL_STOPWORDS = new Set([
  ...STOPWORDS,
  ...(
    'different substance substances produces produce produced contains contain containing occurs occur occurring process ' +
    'called refers refer referred known used use uses using type types form forms part parts important various certain ' +
    'specific general example examples way ways thing things kind kinds means mean usually often many most more some ' +
    'other another each every can could may might will would should must being having make makes made ' +
    'tumutukoy ginagamit paraan bahagi uri halimbawa tinatawag mahalaga iba ibang ibat lahat bawat maaaring dapat'
  ).split(' '),
]);
