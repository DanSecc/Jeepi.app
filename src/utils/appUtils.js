// src/utils/appUtils.js
import { useState } from "react";

const fmt = (v) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v || 0);

function parseCurrency(raw) {
  if (typeof raw === "number") return raw;
  const s = String(raw ?? "").trim()
    .replace(/R\$\s?/g, "").replace(/\s/g, "").replace(/\./g, "").replace(",", ".");
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

function parseCurrencyStrict(raw) {
  if (typeof raw === "number") return raw;
  const s = String(raw ?? "").trim()
    .replace(/R\$\s?/g, "").replace(/\s/g, "").replace(/\./g, "").replace(",", ".");
  if (s === "" || s === "-") throw new Error("Valor monetário vazio");
  const n = Number(s);
  if (!Number.isFinite(n)) throw new Error(`Não é um número válido: "${raw}"`);
  return n;
}

function parseCurrencyOptional(raw) {
  const s = String(raw ?? "").trim().replace(/R\$\s?/g, "").replace(/\s/g, "");
  if (s === "" || s === "-") return 0;
  const normalized = s.replace(/\./g, "").replace(",", ".");
  const n = Number(normalized);
  if (!Number.isFinite(n)) throw new Error(`Não é um número válido: "${raw}"`);
  if (n < 0) throw new Error("Valor negativo");
  return n;
}

function parseDate(raw) {
  const s = String(raw ?? "").trim();
  if (!s) throw new Error(`Data vazia`);
  const dmyMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmyMatch) {
    const [, dd, mm, yyyy] = dmyMatch;
    const d = parseInt(dd, 10), m = parseInt(mm, 10), y = parseInt(yyyy, 10);
    if (m < 1 || m > 12) throw new Error(`Mês inválido (${mm}) em "${raw}"`);
    if (d < 1 || d > 31) throw new Error(`Dia inválido (${dd}) em "${raw}"`);
    const date = new Date(y, m - 1, d);
    if (date.getMonth() !== m - 1 || date.getDate() !== d) throw new Error(`Data inexistente: "${raw}"`);
    return `${yyyy}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
  }
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const [, yyyy, mm, dd] = isoMatch;
    const date = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
    if (date.getMonth() !== Number(mm) - 1 || date.getDate() !== Number(dd)) throw new Error(`Data inexistente: "${raw}"`);
    return `${yyyy}-${mm}-${dd}`;
  }
  throw new Error(`Formato de data não reconhecido: "${raw}" (esperado DD/MM/AAAA)`);
}

const fmtPct = (v) => `${(v || 0).toFixed(1)}%`;
const today = () => new Date().toISOString().slice(0, 10);
const MONTHS   = ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
const QUARTERS = ["Q1 (Jan–Mar)","Q2 (Abr–Jun)","Q3 (Jul–Set)","Q4 (Out–Dez)"];

function useCurrencyInput(init = 0) {
  const [raw, setRaw] = useState(
    init === 0 ? "" : Number(init).toLocaleString("pt-BR", { minimumFractionDigits: 2 })
  );
  const value = parseCurrency(raw);
  const onChange = (e) => {
    const digits = e.target.value.replace(/\D/g, "");
    if (!digits) { setRaw(""); return; }
    const num = parseInt(digits, 10) / 100;
    setRaw(num.toLocaleString("pt-BR", { minimumFractionDigits: 2 }));
  };
  const setValue = (num) => {
    if (!num && num !== 0) { setRaw(""); return; }
    setRaw(Number(num).toLocaleString("pt-BR", { minimumFractionDigits: 2 }));
  };
  return { raw, value, onChange, reset: () => setRaw(""), setValue };
}

export {
  fmt,
  parseCurrency,
  parseCurrencyStrict,
  parseCurrencyOptional,
  parseDate,
  fmtPct,
  today,
  MONTHS,
  QUARTERS,
  useCurrencyInput,
};
