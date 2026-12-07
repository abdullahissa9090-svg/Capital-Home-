'use strict';
// التأكد إن الكود موجود فعلاً في الشيتات (قراءة بس، من السيرفر).
//
// بيقبل ٤ أنواع من الأكواد، بنفس الترتيب:
//   1) كود عقار من شيت الوحدات الرئيسي (A52، duplex-170 ...)
//   2) كود مول من شيت المولات (Malls)
//   3) كود كمبوند من شيت الكمبوندات (Compounds) زي telal_diarco
//   4) كود وحدة جوه كمبوند من شيت CompoundUnits
// عشان لوحة الصور تقدر ترفع صور لأي حاجة من دول من نفس المكان.

const DEFAULT_SHEET_ID = '1ghSjffYNF3HaeokjO6kQTTAoL0o7AKZkyUbkJihqmSs';

function gvizUrl() {
  if (process.env.SHEET_GVIZ_URL) return process.env.SHEET_GVIZ_URL;
  const id = process.env.SHEET_ID || DEFAULT_SHEET_ID;
  return `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:json&gid=0&headers=1`;
}

// نفس قواعد تنقية الـ id اللي في الموقع (index.html)
function sanitizeId(v) { return String(v).replace(/[^\w\-. \u0600-\u06FF]/g, ''); }

function isValidId(id) {
  return typeof id === 'string' && id.length >= 1 && id.length <= 60 && sanitizeId(id) === id && id.trim() === id;
}

function cellText(cell) {
  if (!cell) return '';
  if (cell.v !== null && cell.v !== undefined) return String(cell.v);
  return cell.f !== null && cell.f !== undefined ? String(cell.f) : '';
}

// نفس منطق قراءة العناوين اللي في الموقع: (id) أو عنوان إنجليزي بسيط زي gallery
function resolveColumnKey(label) {
  const raw = String(label || '').trim();
  if (!raw) return null;
  const parenMatch = raw.match(/\(([a-zA-Z]+)\)/);
  if (parenMatch) return parenMatch[1].toLowerCase();
  if (/^[a-zA-Z][a-zA-Z0-9]*$/.test(raw)) return raw.toLowerCase();
  return null;
}

function buildGvizUrlFor(sheetId, tab) {
  return `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(tab)}&headers=1`;
}

// بيقرأ تاب واحد ويرجّع {map, rows, get}. بيرمي sheet_unreachable لو الشيت مش راضي يرد.
async function readTab(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) { const e = new Error('sheet_unreachable'); e.code = 'sheet_unreachable'; throw e; }
    const text = await res.text();
    const start = text.indexOf('{'), end = text.lastIndexOf('}');
    const data = JSON.parse(text.substring(start, end + 1));
    const cols = (data.table && data.table.cols) || [];
    const rows = (data.table && data.table.rows) || [];
    const map = {};
    cols.forEach((c, i) => {
      const k = resolveColumnKey(c && c.label);
      if (k && !(k in map)) map[k] = i;
    });
    const get = (r, k) => (map[k] === undefined ? '' : cellText(r && r.c && r.c[map[k]]));
    return { map, rows, get };
  } finally {
    clearTimeout(timer);
  }
}

async function findInMainSheet(id) {
  let tab;
  try {
    tab = await readTab(gvizUrl());
  } catch (e) {
    if (e.code === 'sheet_unreachable') throw e;
    const err = new Error('sheet_unreachable'); err.code = 'sheet_unreachable'; throw err;
  }
  if (tab.map.id === undefined) { const e = new Error('sheet_unreachable'); e.code = 'sheet_unreachable'; throw e; }
  for (const r of tab.rows) {
    if (sanitizeId(tab.get(r, 'id')) === id) {
      return {
        id,
        kind: 'property',
        title: tab.get(r, 'title'),
        category: tab.get(r, 'category'),
        priceText: tab.get(r, 'pricetext'),
        status: tab.get(r, 'status')
      };
    }
  }
  return null;
}

// المولات: شيت منفصل (تاب Malls). لو التاب مش موجود أو فيه مشكلة، بنعتبر
// الكود مش موجود بس (من غير ما نبوّظ البحث في العقارات).
const DEFAULT_MALLS_SHEET_ID = '1XrIuB5KGnmM8e-q5FkrsSUhpq75soZpu6Qq_p9uRvk8';

async function findMallById(id) {
  try {
    const sheetId = process.env.MALLS_SHEET_ID || DEFAULT_MALLS_SHEET_ID;
    const tab = await readTab(buildGvizUrlFor(sheetId, 'Malls'));
    if (tab.map.id === undefined || tab.map.name === undefined) return null;
    for (const r of tab.rows) {
      if (sanitizeId(tab.get(r, 'id')) === id && tab.get(r, 'name').trim()) {
        return {
          id,
          kind: 'mall',
          title: tab.get(r, 'name'),
          category: '',
          priceText: '',
          status: tab.get(r, 'status') === 'sold' ? 'sold' : ''
        };
      }
    }
    return null;
  } catch (e) {
    return null;
  }
}

// الكمبوندات: شيت منفصل (تاب Compounds + تاب CompoundUnits). نفس فكرة المولات:
// أي مشكلة في الشيت معناها "الكود مش موجود"، مش خطأ بيكسر الصفحة.
const DEFAULT_COMPOUNDS_SHEET_ID = '1C_hv-dtuI4hBhfP9n0K4C3cATAFACdHcYrKNJfud3BM';

function compoundsSheetId() {
  return process.env.COMPOUNDS_SHEET_ID || DEFAULT_COMPOUNDS_SHEET_ID;
}

async function findCompoundById(id) {
  try {
    const tab = await readTab(buildGvizUrlFor(compoundsSheetId(), 'Compounds'));
    if (tab.map.id === undefined || tab.map.name === undefined) return null;
    for (const r of tab.rows) {
      if (sanitizeId(tab.get(r, 'id')) === id && tab.get(r, 'name').trim()) {
        return {
          id,
          kind: 'compound',
          title: tab.get(r, 'name'),
          category: '',
          priceText: tab.get(r, 'pricefromtext'),
          status: tab.get(r, 'status')
        };
      }
    }
    return null;
  } catch (e) {
    return null;
  }
}

// 2332000 -> "2,332,000 جنيه" (نفس شكل السعر على الموقع)
function formatMoney(raw) {
  const text = String(raw || '').trim();
  if (!text) return '';
  const num = Number(text.replace(/[^\d.]/g, ''));
  if (!text.match(/^[\d.,\s]+$/) || !isFinite(num) || !num) return text;
  return num.toLocaleString('en-US') + ' جنيه';
}

async function findCompoundUnitById(id) {
  try {
    const tab = await readTab(buildGvizUrlFor(compoundsSheetId(), 'CompoundUnits'));
    if (tab.map.id === undefined || tab.map.title === undefined) return null;
    for (const r of tab.rows) {
      if (sanitizeId(tab.get(r, 'id')) === id && tab.get(r, 'title').trim()) {
        const parentId = sanitizeId(tab.get(r, 'compoundid'));
        let parentTitle = '';
        if (parentId) {
          const parent = await findCompoundById(parentId);
          if (parent) parentTitle = parent.title;
        }
        return {
          id,
          kind: 'compound_unit',
          title: tab.get(r, 'title'),
          category: '',
          priceText: formatMoney(tab.get(r, 'totalprice')),
          status: tab.get(r, 'status'),
          parentId,
          parentTitle
        };
      }
    }
    return null;
  } catch (e) {
    return null;
  }
}

async function findPropertyById(id) {
  const property = await findInMainSheet(id);
  if (property) return property;
  const mall = await findMallById(id);
  if (mall) return mall;
  const compound = await findCompoundById(id);
  if (compound) return compound;
  return findCompoundUnitById(id);
}

module.exports = { findPropertyById, isValidId, sanitizeId, compoundsSheetId };
