// حاسبة التقسيط — بتظهر على وحدات الكمبوندات والمولات بس.
//
// ليه بس دول؟ لأن دي الوحدات اللي في الشيت لها شروط سداد منظمة:
// سعر إجمالي + مقدم (مبلغ أو نسبة) + مدة + نظام سداد. الوحدات الريسيل
// في الشيت الرئيسي معظمها من غير أقساط، واللي فيه أقساط نصه حر مش
// أرقام مكتملة، فمينفعش نبني عليها حساب يطلع رقم غلط.

const money = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const PHONE = '201555086599';

const FREQUENCIES = [
    { perYear: 12, label: 'شهري', unit: 'الشهر', every: 'كل شهر' },
    { perYear: 4, label: 'كل 3 شهور', unit: 'الـ3 شهور', every: 'كل 3 شهور' },
    { perYear: 2, label: 'نصف سنوي', unit: '6 شهور', every: 'كل 6 شهور' },
    { perYear: 1, label: 'سنوي', unit: 'السنة', every: 'كل سنة' }
];

const DOWN_CHIPS = [5, 10, 15, 20, 25, 30];
const YEAR_CHIPS = [2, 3, 4, 5, 6, 7, 8];

function ascii(value) {
    return String(value ?? '')
        .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
        .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
        .replace(/٫/g, '.');
}

// "2,332,000" أو 2332000 أو "٢٬٣٣٢٬٠٠٠" → رقم
export function toNumber(value) {
    if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
    const text = ascii(value).replace(/[٬,]/g, '').trim();
    if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
    const num = Number(text);
    return Number.isFinite(num) && num >= 0 ? num : null;
}

// "15%" أو 15 أو "٢٥ %" → 15 / 25
export function parsePercent(value) {
    const num = toNumber(ascii(value).replace(/%/g, '').trim());
    return num !== null && num > 0 && num < 100 ? num : null;
}

// "5 سنوات" / "3سنوات" / "٨ سنوات" / "8 years" → 5 / 3 / 8
export function parseYears(value) {
    const text = ascii(value).trim();
    if (!text) return null;
    const match = text.match(/(\d+(?:\.\d+)?)/);
    if (!match) return null;
    const years = Number(match[1]);
    if (!Number.isFinite(years) || years <= 0 || years > 15) return null;
    // "18 شهر" مش سنوات — بنرفضه لو مفيش كلمة سنة
    if (/شهر|شهور|months?/i.test(text) && !/سن(ة|وات)|سنين|years?/i.test(text)) return null;
    return years;
}

// المدة من نص حر زي "تقسيط حتى 8 سنوات": بناخد أكتر رقم جنبه كلمة سنة،
// عشان أرقام زي "مقدم 5%" أو "بعد 3 شهور" متتلخبطش معاها.
export function yearsFromText(value) {
    const text = ascii(value);
    const found = [...text.matchAll(/(\d+(?:\.\d+)?)\s*(?:سنوات|سنتين|سنه|سنة|سنين|years?)/g)]
        .map((match) => Number(match[1]))
        .filter((years) => years > 0 && years <= 15);
    return found.length ? Math.max(...found) : null;
}

// "ربع سنوي" / "كل 3 شهور" / "كل ٣ شهور" / "شهري" / "نصف سنوي" / "سنوي"
export function parseFrequency(value) {
    const text = ascii(value).toLowerCase();
    if (!text.trim()) return null;
    if (/نصف\s*سنوي|كل\s*6\s*شهور|كل\s*ست\s*شهور|semi/i.test(text)) return 2;
    if (/ربع\s*سنوي|كل\s*3\s*شهور|كل\s*تلات\s*شهور|كل\s*ثلاث\s*شهور|quarter/i.test(text)) return 4;
    if (/شهري|شهرية|كل\s*شهر|monthly/i.test(text)) return 12;
    if (/سنوي|سنوية|كل\s*سنة|سنويا|سنويًا|annual|yearly/i.test(text)) return 1;
    return null;
}

// بترجّع خطة السداد اللي نفع نبني عليها الحاسبة، أو null لو الوحدة
// ملهاش سعر إجمالي.
//
// لو الشيت فيه شروط سداد منظمة (مقدم ومدة ونظام) بنبدأ بيها. ولو الشيت
// كاتب الخطة كنص حر (زي "مقدم 5% + 5% بعد 3 شهور، تقسيط حتى 8 سنوات")
// بناخد منها المدة لو مكتوبة، والباقي بيبدأ بقيم افتراضية والزائر بيغيّرها.
// في الحالتين الزائر هو اللي بيحدد المقدم والمدة، والأرقام تقديرية.
export function planFor(unit) {
    if (!unit) return null;
    const total = toNumber(unit.total);
    if (!total || total <= 0) return null;

    const planText = String(unit.frequency || '');
    let assumed = false;

    let percent = parsePercent(unit.percent);
    let down = toNumber(unit.down);
    if (down === null && percent) down = Math.round((total * percent) / 100);
    if (down === null || down < 0 || down >= total) {
        down = Math.round(total * 0.1);
        percent = 10;
        assumed = true;
    }

    let years = parseYears(unit.years);
    if (!years) {
        years = yearsFromText(planText) || 5;
        assumed = true;
    }

    let frequency = parseFrequency(planText);
    if (!frequency) {
        frequency = 4;
        assumed = true;
    }

    return {
        total,
        down,
        years,
        frequency,
        percent: percent || Math.round((down / total) * 100),
        assumed
    };
}

// أقساط متساوية بدون فوائد: (الإجمالي - المقدم) ÷ عدد الأقساط
export function installments({ total, down, years, frequency }) {
    const remaining = Math.max(total - down, 0);
    const count = Math.max(Math.round(years * frequency), 1);
    const perPayment = remaining / count;
    const monthly = remaining / Math.max(Math.round(years * 12), 1);
    return { remaining, count, perPayment, monthly };
}

function frequencyInfo(perYear) {
    return FREQUENCIES.find((f) => f.perYear === perYear) || FREQUENCIES[1];
}

function moneyText(num) {
    return `${money.format(Math.round(num))} جنيه`;
}

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
}

function chip(label, onClick) {
    const button = el('button', 'ch-inst-chip', label);
    button.type = 'button';
    button.addEventListener('click', onClick);
    return button;
}

let dialog = null;
let active = null;
let started = false;

function buildDialog() {
    const root = el('dialog', 'ch-inst');
    root.dir = 'rtl';
    root.setAttribute('aria-labelledby', 'chInstTitle');
    root.innerHTML = `
        <div class="ch-inst-head">
            <span class="ch-inst-mark" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2.5" width="16" height="19" rx="3"/><path d="M8 6.5h8M8 11h2m4 0h2M8 15.5h2m4 0h2"/></svg>
            </span>
            <div class="ch-inst-headtext">
                <h2 id="chInstTitle">حاسبة التقسيط</h2>
                <p class="ch-inst-sub" id="chInstSub"></p>
            </div>
            <button type="button" class="ch-inst-close" aria-label="إغلاق الحاسبة">×</button>
        </div>
        <div class="ch-inst-body">
            <div class="ch-inst-total"><span>إجمالي سعر الوحدة</span><strong id="chInstTotal"></strong></div>
            <section class="ch-inst-group">
                <h3>المقدم</h3>
                <div class="ch-inst-chips" id="chInstPercents" role="group" aria-label="نسبة المقدم"></div>
                <label class="ch-inst-field"><span>أو اكتب المقدم بالجنيه</span>
                    <input id="chInstDown" type="text" inputmode="numeric" autocomplete="off" maxlength="15">
                </label>
                <p class="ch-inst-hint" id="chInstDownHint"></p>
            </section>
            <section class="ch-inst-group">
                <h3>مدة التقسيط</h3>
                <div class="ch-inst-chips" id="chInstYears" role="group" aria-label="مدة التقسيط بالسنين"></div>
            </section>
            <section class="ch-inst-group">
                <h3>نظام السداد</h3>
                <div class="ch-inst-chips" id="chInstFreq" role="group" aria-label="نظام السداد"></div>
            </section>
            <p class="ch-inst-note" id="chInstNote">حساب تقديري بأقساط متساوية وبدون فوائد، ومش شامل وديعة الصيانة ولا رسوم الحجز. التأكيد النهائي مع فريق كابيتال هوم.</p>
        </div>
        <div class="ch-inst-foot">
            <div class="ch-inst-result" aria-live="polite">
                <span class="ch-inst-result-label" id="chInstLabel"></span>
                <strong class="ch-inst-amount" id="chInstAmount"></strong>
                <dl class="ch-inst-facts">
                    <div><dt>عدد الأقساط</dt><dd id="chInstCount"></dd></div>
                    <div><dt>المتبقي بعد المقدم</dt><dd id="chInstRemaining"></dd></div>
                    <div id="chInstMonthlyWrap"><dt>يعادل شهرياً</dt><dd id="chInstMonthly"></dd></div>
                </dl>
            </div>
            <a class="ch-inst-wa" id="chInstWa" target="_blank" rel="noopener noreferrer">💬 ابعت الأرقام على واتساب</a>
        </div>
    `;
    root.querySelector('.ch-inst-close').addEventListener('click', () => root.close());
    root.addEventListener('click', (event) => {
        if (event.target === root) root.close();
    });
    root.querySelector('#chInstDown').addEventListener('input', (event) => {
        if (!active) return;
        const value = toNumber(event.target.value);
        if (value === null || value >= active.total) return;
        active.down = value;
        active.percent = Math.round((value / active.total) * 100);
        render();
    });
    return root;
}

function render() {
    if (!active) return;
    const { total, down, years, frequency, title, code } = active;
    const result = installments({ total, down, years, frequency });
    const info = frequencyInfo(frequency);

    dialog.querySelector('#chInstSub').textContent = title || '';
    dialog.querySelector('#chInstNote').textContent = active.assumed
        ? 'الوحدة دي شروط سدادها مش مسجلة بالتفصيل، فبنحسب على اللي تختاره. الأرقام تقديرية بأقساط متساوية وبدون فوائد، ومش شاملة وديعة الصيانة ولا رسوم الحجز، والتأكيد النهائي مع فريق كابيتال هوم.'
        : 'حساب تقديري بأقساط متساوية وبدون فوائد، ومش شامل وديعة الصيانة ولا رسوم الحجز. التأكيد النهائي مع فريق كابيتال هوم.';
    dialog.querySelector('#chInstTotal').textContent = moneyText(total);

    const percents = dialog.querySelector('#chInstPercents');
    percents.replaceChildren(
        ...DOWN_CHIPS.map((p) =>
            chip(`${p}%`, () => {
                active.down = Math.round((total * p) / 100);
                active.percent = p;
                render();
            })
        )
    );
    [...percents.children].forEach((node, index) => {
        if (DOWN_CHIPS[index] === active.percent) node.classList.add('is-on');
    });

    const input = dialog.querySelector('#chInstDown');
    if (document.activeElement !== input) input.value = money.format(Math.round(down));
    dialog.querySelector('#chInstDownHint').textContent =
        `المقدم ${moneyText(down)} = ${active.percent}% من سعر الوحدة`;

    const yearsBox = dialog.querySelector('#chInstYears');
    const yearOptions = YEAR_CHIPS.includes(years) ? YEAR_CHIPS : [...YEAR_CHIPS, years].sort((a, b) => a - b);
    yearsBox.replaceChildren(
        ...yearOptions.map((y) =>
            chip(y === 1 ? 'سنة' : `${y} سنوات`, () => {
                active.years = y;
                render();
            })
        )
    );
    [...yearsBox.children].forEach((node, index) => {
        if (yearOptions[index] === years) node.classList.add('is-on');
    });

    const freqBox = dialog.querySelector('#chInstFreq');
    freqBox.replaceChildren(
        ...FREQUENCIES.map((f) =>
            chip(f.label, () => {
                active.frequency = f.perYear;
                render();
            })
        )
    );
    [...freqBox.children].forEach((node, index) => {
        if (FREQUENCIES[index].perYear === frequency) node.classList.add('is-on');
    });

    dialog.querySelector('#chInstLabel').textContent = `القسط ${info.every}`;
    dialog.querySelector('#chInstAmount').textContent = `≈ ${moneyText(result.perPayment)}`;
    dialog.querySelector('#chInstCount').textContent = `${result.count} قسط`;
    dialog.querySelector('#chInstRemaining').textContent = moneyText(result.remaining);
    const monthlyWrap = dialog.querySelector('#chInstMonthlyWrap');
    if (frequency === 12) {
        monthlyWrap.hidden = true;
    } else {
        monthlyWrap.hidden = false;
        dialog.querySelector('#chInstMonthly').textContent = moneyText(result.monthly);
    }

    const lines = [
        'مرحبا كابيتال هوم، حسبت التقسيط على الموقع:',
        `الوحدة: ${title}${code ? ` (كود ${code})` : ''}`,
        `إجمالي السعر: ${moneyText(total)}`,
        `المقدم: ${moneyText(down)}`,
        `المتبقي: ${moneyText(result.remaining)} على ${years} سنوات (${result.count} قسط)`,
        `القسط ${info.every}: ${moneyText(result.perPayment)}`,
        'عايز أعرف التفاصيل.'
    ];
    dialog.querySelector('#chInstWa').href =
        `https://wa.me/${PHONE}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function openCalculator(payload) {
    const plan = planFor(payload);
    if (!plan) return false;
    if (!dialog) {
        dialog = buildDialog();
        document.body.append(dialog);
    }
    active = { ...plan, title: String(payload.title || '').trim(), code: String(payload.code || '').trim() };
    render();
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    return true;
}

function decodePayload(raw) {
    const text = String(raw || '');
    if (!text) return null;
    try {
        const binary = atob(text);
        const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
        return JSON.parse(new TextDecoder().decode(bytes));
    } catch (error) {
        try {
            return JSON.parse(text);
        } catch (fallback) {
            return null;
        }
    }
}

export function initInstallmentCalculator() {
    if (started) return;
    started = true;
    document.addEventListener('click', (event) => {
        const target = event.target instanceof Element ? event.target.closest('[data-ch-inst]') : null;
        if (!target) return;
        event.preventDefault();
        const payload = decodePayload(target.getAttribute('data-ch-inst'));
        if (!payload || !openCalculator(payload)) {
            window.location.href = `https://wa.me/${PHONE}?text=${encodeURIComponent('مرحبا كابيتال هوم، عايز أعرف نظام التقسيط.')}`;
        }
    });
}

if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initInstallmentCalculator);
    else initInstallmentCalculator();
}
