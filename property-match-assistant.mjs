const egp = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2 });
const budgets = [1000000, 2000000, 3000000, 5000000];
const areas = [80, 100, 120, 150];

function ascii(value) {
    return String(value ?? '').replace(/[٠-٩۰-۹]/g, ch => String(ch.charCodeAt(0) % 16)).replace(/٫/g, '.');
}

export function parseWholeNumber(value, max) {
    const text = ascii(value).trim();
    if (!/^(?:\d+|\d{1,3}(?:[,٬ ]\d{3})+)$/.test(text)) return null;
    const number = Number(text.replace(/[,٬ ]/g, ''));
    return Number.isSafeInteger(number) && number > 0 && number <= max ? number : null;
}

// The sheet has no room-count column. Only use explicit, consistent counts.
export function roomCount(unit) {
    if (!['شقة', 'فيلا'].includes(unit.category)) return null;
    const counts = new Set();
    const eligibleDetails = (unit.bullets || []).filter(text => !/إطلال|تطل|تطلان|منور|إمكانية|يمكن|غرفة إضافية/.test(text));
    for (const raw of [...(unit.meta || []), unit.title ?? '', ...eligibleDetails]) {
        const text = ascii(raw).replace(/[\u064B-\u065F\u0670]/g, '');
        // Per-floor descriptions don't tell us the total; avoid guessing.
        if (/كل دور|كل طابق|المستوى|لكل دور|لكل طابق/.test(text)) return null;
        for (const [, n] of text.matchAll(/(?:^|[^\d])([1-9]|1[0-5])\s*غرف(?:ة|ه)?(?![\u0621-\u064A])/g)) counts.add(Number(n));
        if (/غرفت(?:ان|ين)(?![\u0621-\u064A])/.test(text)) counts.add(2);
        if (/غرفة نوم واحدة|غرفة واحدة/.test(text)) counts.add(1);
    }
    return counts.size === 1 ? [...counts][0] : null;
}

function canRecommend(unit) {
    return unit.id && unit.title && (!unit.status || unit.status === 'available') &&
        !unit.isReserved && !unit.isSold;
}

function hasUnclearTotal(unit) {
    const plan = unit.paymentPlan;
    const hasPlan = plan && Object.values(plan).some(value => String(value ?? '').trim());
    const offerText = `${unit.priceText ?? ''} ${unit.title ?? ''} ${(unit.meta || []).join(' ')}`;
    return hasPlan || /مدفوع|المطلوب للدخول|مقدم|أوفر|اوفر|تقسيط|أقساط|اقساط|استكمال|متبقي|متبقى|للقسط/.test(offerText) ||
        (unit.bullets || []).some(line => /أقساط متبقية|الأقساط المستقبلية|استكمال (?:سداد|الأقساط)|الأوفر المطلوب|دفعة استلام|تم سداد|المتبقي على الشركة|نظام الأقساط/.test(line));
}

export function matchProperties(catalog, criteria) {
    const ids = new Set();
    return catalog.filter(canRecommend).map(unit => ({
        ...unit,
        rooms: roomCount(unit),
        unclearTotal: hasUnclearTotal(unit)
    })).filter(unit => {
        if (criteria.location && unit.location !== criteria.location) return false;
        if (criteria.rooms && (criteria.rooms === '4+' ? !(unit.rooms >= 4) : unit.rooms !== criteria.rooms)) return false;
        if (criteria.area && !(unit.area >= criteria.area)) return false;
        if (criteria.budget && (!(unit.price > 0) || unit.price > criteria.budget || unit.unclearTotal)) return false;
        if (ids.has(unit.id)) return false;
        ids.add(unit.id);
        return true;
    }).sort((a, b) => {
        if (criteria.area && a.area !== b.area) return a.area - b.area;
        if (criteria.budget && a.price !== b.price) return a.price - b.price;
        return (b.order || 0) - (a.order || 0);
    }).slice(0, 3);
}

function el(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
}

function button(text, action, className = 'ch-match-choice') {
    const element = el('button', className, text);
    element.type = 'button';
    element.addEventListener('click', action);
    return element;
}

function budgetLabel(num) {
    return `حتى ${egp.format(num / 1000000)} مليون`;
}

const steps = [
    { key: 'budget', label: 'الميزانية', question: 'ميزانيتك لحد كام؟', hint: 'هنحسب إجمالي سعر العقار، مش المقدم أو القسط.', options: budgets.map(n => [n, budgetLabel(n)]), entry: 'اكتب مبلغ بالجنيه', submit: 'تأكيد', max: 100000000000 },
    { key: 'location', label: 'المنطقة', question: 'بتدور على عقار فين؟', hint: 'اختار منطقة من المناطق الموجودة في الكتالوج.' },
    { key: 'rooms', label: 'الغرف', question: 'محتاج كام غرفة؟', hint: 'لو بتدور على محل أو أرض، اختار «مش شرط».', options: [[1, 'غرفة واحدة'], [2, 'غرفتين'], [3, '٣ غرف'], ['4+', '٤ غرف أو أكتر']] },
    { key: 'area', label: 'المساحة', question: 'أقل مساحة تناسبك كام؟', hint: 'هنعرض المساحة دي أو أكبر.', options: areas.map(n => [n, `${egp.format(n)} م²`]), entry: 'اكتب المساحة بالمتر', submit: 'اعرض الترشيحات', max: 20000 }
];

function prettyAnswer(key, value) {
    if (!value) return 'مش شرط';
    if (key === 'budget') return `${egp.format(value)} ج.م`;
    if (key === 'area') return `من ${egp.format(value)} م²`;
    if (key === 'rooms') return value === '4+' ? '٤ غرف أو أكتر' : (value === 1 ? 'غرفة واحدة' : value === 2 ? 'غرفتين' : `${egp.format(value)} غرف`);
    return value;
}

export async function mountAssistant({ dialog, sheetReady, getCatalog, hasCatalogError }) {
    const body = dialog.querySelector('#chMatchBody');
    const handoff = dialog.querySelector('#chMatchHandoff');
    let index = 0;
    let answers = {};
    dialog.addEventListener('ch-match-catalog-updated', () => {
        if (!dialog.open || !body.querySelector('input:focus')) draw();
    });
    dialog.addEventListener('close', () => draw());
    try { await sheetReady; } catch { body.setAttribute('aria-busy', 'false'); showUnavailable(); return; }
    body.setAttribute('aria-busy', 'false');
    draw();

    function showUnavailable() {
        body.replaceChildren(el('p', 'ch-match-bubble', 'الكتالوج مش متاح دلوقتي. كلمنا على واتساب ونقولك إيه المتاح.'));
    }

    function begin() {
        answers = {};
        index = 0;
        draw(true);
    }

    function choose(key, value) {
        answers[key] = value;
        index += 1;
        draw(true);
    }

    function draw(moveFocus = false) {
        const catalog = getCatalog();
        if (hasCatalogError() || !catalog.length) { showUnavailable(); return; }
        body.replaceChildren();
        body.scrollTop = 0;
        handoff.textContent = 'عايز ترشيح أدق؟ كلم فريق كابيتال هوم.';
        const complete = index === steps.length;
        const rail = el('ol', 'ch-match-rail');
        rail.setAttribute('aria-label', 'خطوات الترشيح');
        steps.forEach(({ key, label }, stepIndex) => {
            const item = el('li', stepIndex === index ? 'is-active' : stepIndex < index ? 'is-done' : '');
            if (stepIndex === index) item.setAttribute('aria-current', 'step');
            if (stepIndex < index) {
                item.append(button(label, () => { index = stepIndex; draw(true); }, 'ch-match-edit'));
                item.firstChild.title = `عدّل ${label}: ${prettyAnswer(key, answers[key])}`;
            } else item.append(el('span', '', label));
            rail.append(item);
        });
        body.append(rail);
        const bubble = el('div', 'ch-match-bubble');
        const heading = el('h3', 'ch-match-question');
        heading.tabIndex = -1;
        bubble.append(el('div', 'ch-match-speaker', 'بوت كابيتال هوم'), heading);
        body.append(bubble);
        if (complete) {
            const matches = matchProperties(catalog, answers);
            heading.textContent = matches.length ? 'دي الترشيحات حسب طلبك' : 'مفيش تطابق بالشروط دي';
            bubble.append(el('p', '', matches.length ? 'الأسعار والتوافر للتأكيد مع المكتب.' : 'جرّب تعدّل الشروط، أو كلمنا على واتساب وهنساعدك تدور.'));
            const summary = el('p', 'ch-match-summary', steps.filter(s => answers[s.key]).map(s => prettyAnswer(s.key, answers[s.key])).join(' · ') || 'من أحدث العقارات المتاحة في الكتالوج');
            body.append(summary);
            if (matches.length) {
                const results = el('ul', 'ch-match-results');
                for (const unit of matches) {
                    const item = el('li', 'ch-match-card');
                    const main = el('div', 'ch-match-card-main');
                    const facts = [unit.location, unit.area ? `${egp.format(unit.area)} م²` : '', unit.rooms ? prettyAnswer('rooms', unit.rooms) : ''].filter(Boolean).join(' · ');
                    const price = unit.unclearTotal ? 'السعر ونظام السداد في التفاصيل' : unit.price > 0 ? `${egp.format(unit.price)} ج.م` : 'تواصل لمعرفة السعر';
                    const link = el('a', 'ch-match-details', 'التفاصيل');
                    link.href = unit.url;
                    link.setAttribute('aria-label', `تفاصيل ${unit.title}`);
                    main.append(el('h4', '', unit.title), el('p', 'ch-match-facts', facts), el('p', 'ch-match-price', price));
                    item.append(main, link);
                    results.append(item);
                }
                body.append(results);
            }
        } else {
            const step = steps[index];
            heading.textContent = step.question;
            bubble.append(el('p', '', index === 0 ? 'أهلاً! هسألك ٤ أسئلة وأرشّح لك من العقارات المتاحة. الميزانية للسعر الإجمالي، مش القسط.' : step.hint));
            const choices = el('div', 'ch-match-choices');
            choices.setAttribute('role', 'group');
            choices.setAttribute('aria-label', step.label);
            const options = step.key === 'location' ? [...new Set(catalog.filter(canRecommend).map(unit => unit.location).filter(Boolean))]
                .sort((a, b) => a.localeCompare(b, 'ar')).map(s => [s, s]) : step.options;
            const chosen = Object.hasOwn(answers, step.key);
            for (const [value, label] of [...options, [null, 'مش شرط']]) {
                const option = button(label, () => choose(step.key, value));
                if (chosen && answers[step.key] === value) option.classList.add('is-selected');
                choices.append(option);
            }
            body.append(choices);
            if (step.entry) {
                const form = el('form', 'ch-match-form');
                const input = el('input', 'ch-match-input');
                input.type = 'text';
                input.inputMode = 'numeric';
                input.maxLength = 20;
                input.autocomplete = 'off';
                input.placeholder = step.entry;
                input.setAttribute('aria-label', step.entry);
                if (chosen && answers[step.key]) input.value = String(answers[step.key]);
                const submit = el('button', 'ch-match-submit', step.submit);
                submit.type = 'submit';
                const error = el('p', 'ch-match-error');
                error.id = 'chMatchError';
                error.setAttribute('role', 'alert');
                input.setAttribute('aria-describedby', error.id);
                input.addEventListener('input', () => { error.textContent = ''; input.removeAttribute('aria-invalid'); });
                form.addEventListener('submit', event => {
                    event.preventDefault();
                    const value = parseWholeNumber(input.value, step.max);
                    if (!value) {
                        error.textContent = step.key === 'budget' ? 'اكتب مبلغ صحيح بالجنيه، مثلاً ٢٠٠٠٠٠٠.' : 'اكتب مساحة من ١ إلى ٢٠٠٠٠ متر مربع.';
                        input.setAttribute('aria-invalid', 'true');
                        input.focus();
                        return;
                    }
                    choose(step.key, value);
                });
                form.append(input, submit, error);
                body.append(form);
            }
        }
        const actions = el('div', 'ch-match-actions');
        if (index) actions.append(button('رجوع', () => { index -= 1; draw(true); }, 'ch-match-plain'));
        if (complete) actions.append(button('ابدأ من جديد', begin, 'ch-match-plain'));
        if (actions.childElementCount) body.append(actions);
        if (moveFocus && dialog.open) heading.focus({ preventScroll: true });
    }
}
