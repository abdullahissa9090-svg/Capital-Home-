import test from 'node:test';
import assert from 'node:assert/strict';
import {
    toNumber,
    parsePercent,
    parseYears,
    parseFrequency,
    planFor,
    installments
} from '../../installment-calculator.mjs';

test('reads prices in Western, Arabic and thousands-grouped forms', () => {
    assert.equal(toNumber(2332000), 2332000);
    assert.equal(toNumber('2,332,000'), 2332000);
    assert.equal(toNumber('٢٬٣٣٢٬٠٠٠'), 2332000);
    assert.equal(toNumber('2805000.00'), 2805000);
    for (const bad of ['', null, undefined, 'مليون', '٢ مليون', '-5', 'abc', Infinity]) assert.equal(toNumber(bad), null);
});

test('reads the down payment percent only when it is a real percent', () => {
    assert.equal(parsePercent('15%'), 15);
    assert.equal(parsePercent('٢٥ %'), 25);
    assert.equal(parsePercent(25), 25);
    for (const bad of ['', '0%', '100%', 'كاش', null]) assert.equal(parsePercent(bad), null);
});

test('reads installment years from the sheet strings', () => {
    assert.equal(parseYears('5 سنوات'), 5);
    assert.equal(parseYears('3سنوات'), 3);
    assert.equal(parseYears('٨ سنوات'), 8);
    assert.equal(parseYears('2.5 سنوات'), 2.5);
    assert.equal(parseYears('18 شهر'), null);
    assert.equal(parseYears('بعد 6 شهور'), null);
    assert.equal(parseYears(''), null);
    assert.equal(parseYears('20 سنة'), null);
});

test('reads the payment frequency used by compounds and malls', () => {
    assert.equal(parseFrequency('ربع سنوي'), 4);
    assert.equal(parseFrequency('كل 3 شهور'), 4);
    assert.equal(parseFrequency('كل ٣ شهور'), 4);
    assert.equal(parseFrequency('نصف سنوي'), 2);
    assert.equal(parseFrequency('شهري'), 12);
    assert.equal(parseFrequency('سنوي'), 1);
    assert.equal(parseFrequency('كاش بخصم'), null);
});

test('uses the sheet plan when the unit has one', () => {
    const compound = planFor({ total: '2332000', down: '349800', percent: '15%', years: '5 سنوات', frequency: 'ربع سنوي' });
    assert.deepEqual(compound, { total: 2332000, down: 349800, years: 5, frequency: 4, percent: 15, assumed: false });

    // مقدم بالنسبة بس (مبلغ مش مكتوب)
    assert.deepEqual(planFor({ total: 2805000, percent: 25, years: '3 سنوات', frequency: 'كل 3 شهور' }),
        { total: 2805000, down: 701250, years: 3, frequency: 4, percent: 25, assumed: false });
});

test('falls back to sensible starting values when the sheet plan is free text', () => {
    // Club Town: الشيت بيقول "مقدم 5% + 5% بعد 3 شهور، تقسيط حتى 8 سنوات" في عمود
    // نظام السداد، ومدة التقسيط ونسبة المقدم فاضيين.
    const clubTown = planFor({
        total: '2999000', down: '', percent: '',
        years: '', frequency: 'مقدم 5% + 5% بعد 3 شهور، تقسيط حتى 8 سنوات، رسوم حجز 2% من سعر الوحدة'
    });
    assert.deepEqual(clubTown, { total: 2999000, down: 299900, years: 8, frequency: 4, percent: 10, assumed: true });
    assert.equal(installments(clubTown).count, 32);

    // مفيش أي كلام عن المدة: بنبدأ بـ 5 سنين
    const bare = planFor({ total: 1000000, frequency: '' });
    assert.deepEqual(bare, { total: 1000000, down: 100000, years: 5, frequency: 4, percent: 10, assumed: true });
});

test('needs a total price and rejects a down payment that covers the whole unit', () => {
    assert.equal(planFor({ total: '', down: 100000, years: '5 سنوات' }), null);
    assert.equal(planFor({ total: 'مليون', down: 100000 }), null);
    assert.equal(planFor(null), null);
    const full = planFor({ total: 500000, down: 500000, percent: 100, years: '5 سنوات' });
    assert.equal(full.assumed, true);
    assert.equal(full.down, 50000);
});

test('splits the remaining amount into equal interest-free installments', () => {
    const plan = installments({ total: 2332000, down: 349800, years: 5, frequency: 4 });
    assert.equal(plan.remaining, 1982200);
    assert.equal(plan.count, 20);
    assert.equal(Math.round(plan.perPayment), 99110);
    assert.equal(Math.round(plan.monthly), 33037);

    const mall = installments({ total: 2805000, down: 701250, years: 3, frequency: 4 });
    assert.equal(mall.count, 12);
    assert.equal(Math.round(mall.perPayment), 175313);

    const monthly = installments({ total: 1200000, down: 200000, years: 4, frequency: 12 });
    assert.equal(monthly.count, 48);
    assert.equal(Math.round(monthly.perPayment), 20833);
});
