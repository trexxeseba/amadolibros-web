import test from 'node:test';
import assert from 'node:assert/strict';
import { BOOK_EDITORIAL_SEO_FICHAS_11 as batch } from '../_shared/book-editorial-seo-fichas-11.js';
import {
  applyBookEnrichment, getBookEnrichmentByIsbn, validateBookEnrichment,
} from '../_shared/book-enrichment-registry.js';
import { renderPage } from '../libro/[[path]].js';
import { enrichAutomaticProductShowcaseHtml } from '../libro/_middleware.js';

// Muestra cerrada de la revisión, sin datos de ventas ni stock.
const listings = {
  '9781644732168': ['MLU623339357', 'MLU672387542'],
  '9781644733868': ['MLU619513945', 'MLU651487542'],
  '9788433030474': ['MLU889461694', 'MLU660197052'],
  '9788490736616': ['MLU626113781', 'MLU704330060'],
  '9781572818125': ['MLU616490991', 'MLU658014388'],
  '9781646710096': ['MLU616480816', 'MLU651963792'],
  '9788490736920': ['MLU638337827', 'MLU674749248'],
  '9789875384040': ['MLU649248038', 'MLU602129384'],
  '9786070767302': ['MLU649115108', 'MLU605348073'],
  '9789500211796': ['MLU631748561'],
  '9782813230560': ['MLU716947876'],
  '9789501229165': ['MLU636005026'],
  '9789501229264': ['MLU636144756'],
  '9780738765235': ['MLU624123456', 'MLU649277094'],
  '9788428510448': ['MLU642491937', 'MLU642504807'],
  '9789504970514': ['MLU890891968', 'MLU603034141'],
  '9789875389083': ['MLU653973242', 'MLU635286284'],
  '9781414314785': ['MLU714393780', 'MLU714484676'],
  '9782813231123': ['MLU641791253'],
  '9788419510310': ['MLU716280014'],
  '9786073915632': ['MLU735491828', 'MLU720440084'],
  '9781572819207': ['MLU632431699', 'MLU640663250'],
  '9781572819672': ['MLU693619436', 'MLU644725123'],
  '9780738702438': ['MLU704243544'],
  '9788865277256': ['MLU716481196'],
  '9780738773209': ['MLU636117778', 'MLU670646778'],
  '9788417851941': ['MLU748350162', 'MLU748532034'],
  '9780738770734': ['MLU616383978', 'MLU728151830'],
  '9788865272909': ['MLU606114193', 'MLU669098102'],
  '9780738776149': ['MLU695702472'],
  '9781585160792': ['MLU1396919342', 'MLU706390244'],
  '9789504979111': ['MLU671349770', 'MLU670490040'],
  '9789500217262': ['MLU677997343', 'MLU1067876690'],
  '9789504643227': ['MLU884651710', 'MLU636873977'],
  '9781646710553': ['MLU665229344', 'MLU635057453'],
  '9781572817562': ['MLU699860286'],
  '9781087701400': ['MLU684400296'],
  '9781572818286': ['MLU637386841', 'MLU673191642'],
  '9788883955112': ['MLU656688918', 'MLU658014470'],
  '9781382020114': ['MLU631842884', 'MLU657988496'],
  '9788499285191': ['MLU670599210', 'MLU676386490'],
  '9789501203998': ['MLU625795835', 'MLU609571751'],
  '9789508085948': ['MLU651588120', 'MLU602142393'],
  '9789875385184': ['MLU628149827', 'MLU620772010'],
  '9780738774039': ['MLU632164299', 'MLU649728908'],
  '9798890980076': ['MLU1500605274'],
  '9780738745589': ['MLU672629546'],
  '9789501263060': ['MLU620434837', 'MLU889916620'],
  '9788883956805': ['MLU687316092'],
  '9788865275368': ['MLU629906319', 'MLU655488148'],
  '9780738753829': ['MLU659044342', 'MLU669925228'],
  '9788883950667': ['MLU659086406', 'MLU659658760'],
  '9780738746340': ['MLU650041302', 'MLU658092488'],
  '9789876672719': ['MLU753327880', 'MLU753431710'],
  '9780738772318': ['MLU645376151', 'MLU701238892'],
  '9798400501166': ['MLU1488611636'],
  '9788419510174': ['MLU716306076'],
  '9780738770185': ['MLU612067843', 'MLU653391150'],
  '9782813223357': ['MLU614578502', 'MLU652705508'],
  '9788419510334': ['MLU1225099344', 'MLU1225099346'],
  '9781646711079': ['MLU700753876'],
  '9788886131896': ['MLU636092499', 'MLU669549984'],
  '9788419510549': ['MLU806562594'],
  '9788865277058': ['MLU697091906', 'MLU697790560'],
  '9781430082149': ['MLU717691346', 'MLU718492532'],
  '9781433607936': ['MLU886146536', 'MLU638651941'],
  '9781786272058': ['MLU672631172', 'MLU674681610'],
  '9789875385627': ['MLU925905782'],
  '9789874890276': ['MLU924951504', 'MLU853018912'],
  '9781316503515': ['MLU673139902', 'MLU672531382'],
  '9781646710478': ['MLU695372374', 'MLU703813298'],
  '9781535908177': ['MLU1465966704'],
  '9788445019658': ['MLU731475248'],
  '9780738745107': ['MLU659034538'],
  '9788417851729': ['MLU664788142'],
  '9781646712168': ['MLU704256416', 'MLU704427610'],
  '9780738773766': ['MLU844968398', 'MLU845098368'],
  '9788865274859': ['MLU611809082', 'MLU654449586'],
  '9780190312305': ['MLU730286918', 'MLU713198970'],
  '9788491133537': ['MLU732307030', 'MLU732060242'],
  '9788428554756': ['MLU717979840', 'MLU717868960'],
  '9780738776156': ['MLU699834588', 'MLU700573106'],
  '9788497008761': ['MLU680114114', 'MLU680126892'],
  '9780738758770': ['MLU659019892', 'MLU884443686'],
  '9780764367731': ['MLU700697868'],
  '9788865274385': ['MLU620629688'],
  '9788419510280': ['MLU716650328'],
  '9789875388017': ['MLU629952475', 'MLU623147404'],
  '9788478693597': ['MLU685691252', 'MLU685639468'],
  '9789501205763': ['MLU648520289', 'MLU648520287'],
  '9781644738276': ['MLU636049223', 'MLU669972586'],
  '9788419510709': ['MLU692803291'],
  '9788419510495': ['MLU806848328'],
  '9788419510631': ['MLU1504833430'],
  '9781572813458': ['MLU644234684'],
  '9780738752303': ['MLU684997234', 'MLU660272016'],
  '9788865277041': ['MLU1396919356', 'MLU666642446'],
  '9781572815612': ['MLU635078253', 'MLU669938488'],
  '9788418672903': ['MLU640786285', 'MLU640799107'],
  '9788418672910': ['MLU640787807', 'MLU687680460'],
  '9780738700229': ['MLU659046350', 'MLU669870222'],
  '9781572818798': ['MLU672656450', 'MLU673152818'],
  '9781644735688': ['MLU756370408', 'MLU756448350'],
  '9780880795838': ['MLU634981681', 'MLU665229240'],
  '9789501271072': ['MLU636005032', 'MLU620556919'],
  '9788883950063': ['MLU711247298'],
  '9781572819948': ['MLU793265102'],
  '9780880793575': ['MLU802300316'],
  '9780738704135': ['MLU710156678'],
  '9780738761169': ['MLU646484971'],
  '9788865272022': ['MLU668859536'],
  '9780738746371': ['MLU659006700'],
  '9781572814738': ['MLU1472000744'],
  '9789502324104': ['MLU657811244', 'MLU479179437'],
  '9789500212205': ['MLU636056326', 'MLU625367329'],
  '9788478696574': ['MLU646962711', 'MLU641923479'],
  '9789502327273': ['MLU653796994', 'MLU645314230'],
  '9788449343254': ['MLU655192793', 'MLU655257953'],
  '9788491104346': ['MLU681840616', 'MLU681814716'],
  '9789505185047': ['MLU693412534', 'MLU611399788'],
  '9789504648611': ['MLU898499934', 'MLU898331020'],
  '9780008368944': ['MLU1505128778', 'MLU672214352'],
  '9789875389120': ['MLU661906379', 'MLU661945203'],
  '9789875386815': ['MLU679816936', 'MLU629520009'],
  '9788449341045': ['MLU664514038', 'MLU656087118'],
  '9789875387898': ['MLU651538670', 'MLU651588038'],
  '9789504978435': ['MLU681235564', 'MLU681261802'],
  '9789501229196': ['MLU1402663510', 'MLU672491824'],
  '9789504963394': ['MLU687316272', 'MLU687215616'],
  '9789875380912': ['MLU654820514', 'MLU616445949'],
  '9789501206029': ['MLU648500857', 'MLU1066612562'],
  '9789875382107': ['MLU631915563', 'MLU633665464'],
  '9789501260915': ['MLU672284648', 'MLU670936298'],
  '9789500216074': ['MLU804533346', 'MLU804520354'],
  '9789504963875': ['MLU826887636', 'MLU826913530'],
  '9789504974581': ['MLU651601054', 'MLU625094336'],
  '9789500217286': ['MLU1285365438', 'MLU1067850460'],
  '9789504975960': ['MLU635435677', 'MLU888292640'],
  '9789500210720': ['MLU636069232', 'MLU629104106'],
  '9789875389595': ['MLU758552074', 'MLU759071818'],
  '9789500209984': ['MLU811995286', 'MLU811085448'],
  '9789504975083': ['MLU658079418', 'MLU614831882'],
  '9789504974185': ['MLU676028176', 'MLU638666615'],
  '9789501298109': ['MLU658217380', 'MLU659625406'],
};

function page(item) {
  const html = renderPage(item, 'prueba', false, '', '', []);
  return enrichAutomaticProductShowcaseHtml(html, item.id);
}

const base = {
  title: 'Título del catálogo', author: 'Autor del catálogo', status: 'active',
  condition: 'new', price: 1000, available_quantity: 1, currency_id: 'UYU',
  pictures: ['https://example.com/portada.jpg'], publisher: 'Sello original',
};

test('SEO 11 verifica 144 ISBN, fuentes y textos distintos', () => {
  assert.equal(batch.length, 144);
  assert.equal(new Set(batch.map(entry => entry.isbn)).size, 144);
  assert.equal(new Set(batch.map(entry => entry.editorial.meta_description)).size, 144);
  const ids = Object.values(listings).flat();
  assert.equal(ids.length, 250);
  assert.equal(new Set(ids).size, 250);
  for (const record of batch) {
    const { isbn, editorial, provenance } = record;
    assert.ok(validateBookEnrichment(record), isbn);
    assert.ok(listings[isbn].includes(record.sample_listing_id));
    assert.equal(getBookEnrichmentByIsbn(isbn).editorial, editorial);
    assert.ok(provenance.some(s => s.isbn === isbn && s.type === 'publisher' &&
      s.relationship === 'exact_edition' && s.provider && new URL(s.url).protocol === 'https:'));
    assert.ok(editorial.meta_description.length >= 80 && editorial.meta_description.length <= 170);
    assert.ok(editorial.decision_copy.length >= 80);
    assert.deepEqual(record.facts, {});
  }
});

test('SEO 11 presenta las 250 fichas y mantiene cada descripción previa sin duplicar el bloque', () => {
  for (const { isbn, editorial } of batch) {
    for (const id of listings[isbn]) {
      const description = 'Texto aportado por la librería para esta publicación en particular.';
      const item = { ...base, id, isbn, description, canonical: '/libro/' + id };
      const enriched = applyBookEnrichment(item);
      for (const key of Object.keys(item)) assert.deepEqual(enriched[key], item[key], id + '.' + key);
      const html = page(enriched);
      assert.equal(html.split(description + '</p>').length, 2, id);
      assert.equal((html.match(/class="editorial-enrichment"/g) || []).length, 1, id);
      assert.ok(html.includes('<meta name="description" content="' +
        editorial.meta_description.replaceAll('&', '&amp;') + '">'), id);
      assert.ok(html.includes('<title>' + editorial.seo_title.replaceAll('&', '&amp;') +
        ' | Amado Libros</title>'), id);
      assert.doesNotMatch(html, /class="product-showcase"/, id);
    }
  }
});

test('SEO 11 completa textos vacíos o repetidos sin crear una segunda descripción', () => {
  for (const { isbn, sample_listing_id: id, editorial } of batch) {
    for (const description of ['', base.title, editorial.paragraphs[0]]) {
      const result = applyBookEnrichment({ ...base, id, isbn, description });
      assert.equal(result.description, [editorial.meta_description, editorial.decision_copy].join('\n\n'));
      assert.deepEqual(applyBookEnrichment(result), result);
      assert.doesNotMatch(page(result), /class="book-description"/, isbn);
    }
  }
});
