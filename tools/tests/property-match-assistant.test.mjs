import test from 'node:test';
import assert from 'node:assert/strict';
import { matchProperties, roomCount, parseWholeNumber } from '../../property-match-assistant.mjs';

const home = { id: 'base', title: 'شقة', category: 'شقة', price: 1500000, area: 110,
    location: 'المنيا الجديدة', meta: ['٣ غرف نوم'], order: 2 };
const criteria = { budget: 2000000, area: 100, location: 'المنيا الجديدة', rooms: 3 };

test('reads positive Western, Arabic and Persian digits and valid thousands groups', () => {
    for (const input of ['2000000', '٢٬٠٠٠٬٠٠٠', '۲,۰۰۰,۰۰۰', '2 000 000']) assert.equal(parseWholeNumber(input, 2000000), 2000000);
    for (const input of ['2 مليون', '1,2', '-1', '2.5', '0', '', Infinity, '2000001']) assert.equal(parseWholeNumber(input, 2000000), null);
});

test('does not infer rooms from other numbers, partial descriptions or conflicts', () => {
    assert.equal(roomCount(home), 3);
    assert.equal(roomCount({ ...home, meta: [], bullets: ['التقسيم: غرفتان + ريسيبشن'] }), 2);
    assert.equal(roomCount({ ...home, meta: [], bullets: ['إطلالة: غرفتان تطلان على الشارع'] }), null);
    assert.equal(roomCount({ ...home, meta: ['الدور الرابع، ٢ حمام'] }), null);
    assert.equal(roomCount({ ...home, bullets: ['المستوى الثاني: 3 غرف نوم'] }), null);
    assert.equal(roomCount({ ...home, bullets: ['4 غرف نوم'] }), null);
    assert.equal(roomCount({ ...home, category: 'محل' }), null);
});

test('enforces four criteria and excludes unknown total, sold, negotiating and reserved', () => {
    // price = الإجمالي المحسوب في الصفحة، وبيبقى صفر لو الشيت مفيهوش إجمالي.
    const excluded = [ { status: 'sold' }, { status: 'negotiating' }, { isReserved: true }, { price: 0 }, { price: 2000001 },
        { price: undefined }, { area: 99 }, { area: undefined }, { location: 'المنيا' }, { meta: ['4 غرف'] }, { meta: [] } ];
    const rows = excluded.map((row, index) => ({ ...home, ...row, id: `no-${index}` }));
    assert.deepEqual(matchProperties([home, ...rows], criteria).map(row => row.id), ['base']);
});

test('a unit with a payment plan still matches on its computed total, not on the down payment', () => {
    // شقة إجماليها 1,526,000 (مقدم مدفوع 438,300 + أوفر 120,000 + متبقي 967,700)
    const resale = { ...home, id: 'resale', price: 1526000, entry: 558300, paymentPlan: { paid: '438300', offer: '120000', remaining: '967700' } };
    assert.deepEqual(matchProperties([resale], { budget: 1600000 }).map(row => row.id), ['resale']);
    assert.deepEqual(matchProperties([resale], { budget: 1400000 }), []);
});

test('returns up to three unique, ordered matches and no unrelated alternatives', () => {
    const make = (id, area, order) => ({ ...home, id, area, order });
    const rows = [make('a', 110, 1), make('b', 105, 3), make('c', 100, 2), make('c', 100, 2), make('d', 110, 4)];
    assert.deepEqual(matchProperties(rows, criteria).map(row => row.id), ['c', 'b', 'd']);
    assert.deepEqual(matchProperties(rows, { ...criteria, rooms: '4+' }), []);
    assert.deepEqual(matchProperties(rows, {}).map(row => row.id), ['d', 'b', 'c']);
});
