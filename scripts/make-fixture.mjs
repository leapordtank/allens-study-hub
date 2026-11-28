// Regenerates tests/fixtures/mini.reviewpack.json (tiny, made-up content).
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const id = (k, t, p) => createHash('sha1').update(`${k}|${t}|${p}`, 'utf8').digest('hex').slice(0, 12);
const card = (lesson, kind, term, prompt, alts) => ({ id: id(kind, term, prompt), lesson, kind, term, prompt, ...(alts ? { alts } : {}) });
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const kkkDef = 'Lihim na samahang itinatag upang makamit ang kalayaan mula sa Espanya.';
const tejDef = 'Pulong kung saan nahalal si Emilio Aguinaldo bilang pangulo ng rebolusyonaryong pamahalaan.';
const tanaga = 'Maikling tula na may apat na taludtod at pitong pantig bawat taludtod.';
const pack = {
  format: 'reviewpack',
  version: 1,
  id: 'mini-araling-panlipunan',
  title: 'Mini Reviewer: Kasaysayan at Panitikan',
  subject: 'Araling Panlipunan',
  created: '2026-11-01T08:00:00.000Z',
  lessons: [
    {
      id: 'L1',
      title: 'Aralin 1: Ang Katipunan',
      keyTerms: ['Katipunan', 'Andrés Bonifacio', 'Tejeros Convention', 'Señor Santo Niño'],
      blocks: [
        { type: 'h2', text: 'Mga Pangunahing Konsepto (3)' },
        { type: 'p', text: 'Ang **Katipunan** ay itinatag noong **1892** sa Tondo. Ito ay *lihim* na samahan na may __tatlong__ antas ng kasapi.' },
        { type: 'note', text: 'Tandaan: si **Bonifacio** ang Supremo.' },
        { type: 'list', items: [ { text: 'Katipon', level: 0 }, { text: 'Kawal', level: 0 }, { text: 'may password na **Anak ng Bayan**', level: 1 }, { text: 'Bayani', level: 0 } ] },
        { type: 'defs', items: [
          { term: 'Katipunan (KKK)', def: [ { type: 'p', text: kkkDef } ] },
          { term: 'Tejeros Convention (1897)', def: [ { type: 'p', text: tejDef } ] },
        ] },
        { type: 'table', firstCol: true, head: [ [ { type: 'p', text: 'Pinuno' } ], [ { type: 'p', text: 'Ginampanan' } ] ], rows: [
          [ [ { type: 'p', text: 'Andrés Bonifacio' } ], [ { type: 'p', text: 'Supremo ng Katipunan' } ] ],
          [ [ { type: 'p', text: 'Emilio Jacinto' } ], [ { type: 'p', text: 'Utak ng Katipunan, sumulat ng Kartilya' } ] ],
        ] },
        { type: 'image', src: 'img1', width: 120 },
        { type: 'side', text: [ { type: 'p', text: 'Ang watawat ng Katipunan ay pula na may puting **K**.' } ], images: ['img1'] },
        { type: 'row', cols: [ [ { type: 'p', text: '**Unang yugto:** pagtatatag' } ], [ { type: 'p', text: '**Ikalawang yugto:** himagsikan' } ] ] },
      ],
    },
    {
      id: 'L2',
      title: 'Lesson 2: Philippine Literature',
      keyTerms: [],
      blocks: [
        { type: 'h2', text: 'Forms of early poetry (2):' },
        { type: 'list', items: [ { text: 'Tanaga', level: 0 }, { text: 'Bugtong', level: 0 } ] },
        { type: 'p', text: 'Other old forms include the Alamat, a story that explains how something began.' },
        { type: 'defs', items: [ { term: 'Tanaga', def: [ { type: 'p', text: tanaga } ] } ] },
      ],
    },
  ],
  cards: [
    card('L1', 'D', 'Katipunan (KKK)', kkkDef),
    card('L1', 'D', 'Tejeros Convention (1897)', tejDef),
    card('L1', 'Q', 'Andrés Bonifacio', 'Sino ang tinaguriang Ama ng Katipunan?', ['Bonifacio', 'Supremo']),
    card('L1', 'D', 'Señor Santo Niño', 'Imaheng ibinigay ni Magellan kay Reyna Juana sa Cebu noong 1521.'),
    card('L2', 'D', 'Tanaga', tanaga),
    card('L2', 'D', 'Epiko', 'Mahabang tulang pasalaysay tungkol sa kabayanihan ng pangunahing tauhan.'),
    card('L2', 'Q', 'Biag ni Lam-ang', 'What is the famous Ilocano epic?'),
    card('L2', 'D', 'Bugtong', 'A riddle in verse that describes something for the reader to guess.'),
  ],
  images: { img1: PNG },
};
writeFileSync(new URL('../tests/fixtures/mini.reviewpack.json', import.meta.url), JSON.stringify(pack, null, 2) + '\n');
writeFileSync(
  new URL('../tests/fixtures/quizlet.tsv', import.meta.url),
  [
    'Emilio Aguinaldo\tSino ang nahalal na pangulo sa Tejeros Convention?',
    'Alamat\tKuwentong nagpapaliwanag kung paano nagsimula ang isang bagay.',
    'Dalit\tTula na may apat na taludtod at walong pantig bawat taludtod.',
  ].join('\n') + '\n',
);
console.log('ok');
