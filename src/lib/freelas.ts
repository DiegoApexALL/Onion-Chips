// Freelas: períodos de pagamento, cálculo do valor a pagar e acesso ao banco (supabase/freelas.sql).
import { supabase } from './store'

export type Periodicidade = 'semanal' | 'mensal'

export interface Freelancer {
  id: string
  unit_id: string
  nome: string
  telefone: string | null
  pix: string | null
  periodicidade: Periodicidade
  valor_diaria: number
  ativo: boolean
  obs: string | null
}
export interface Dia { id: string; freelancer_id: string; data: string; valor_diaria: number; pagamento_id: string | null; lancado_por_nome: string | null }
export interface Consumo {
  id: string
  freelancer_id: string
  data: string
  item_id: string | null
  descricao: string
  quantidade: number
  valor_unit: number
  total: number
  pagamento_id: string | null
  lancado_por_nome: string | null
}
export interface ItemConsumo { id: string; nome: string; preco: number; ordem: number; ativo: boolean }
export interface Pagamento {
  id: string
  freelancer_id: string
  inicio: string
  fim: string
  dias: number
  valor_dias: number
  valor_consumos: number
  total: number
  obs: string | null
  pago_em: string
  pago_por_nome: string | null
}

// ---------- Datas (AAAA-MM-DD, sem fuso) ----------
const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const fromIso = (iso: string) => new Date(`${iso}T12:00:00`)
export const addDias = (iso: string, n: number) => {
  const d = fromIso(iso)
  d.setDate(d.getDate() + n)
  return toIso(d)
}

export interface Periodo { inicio: string; fim: string; dias: string[] }

/** Semana de segunda a domingo que contém a data. */
export function semana(iso: string): Periodo {
  const dow = fromIso(iso).getDay() // 0 = domingo
  const inicio = addDias(iso, dow === 0 ? -6 : 1 - dow)
  const dias = Array.from({ length: 7 }, (_, i) => addDias(inicio, i))
  return { inicio, fim: dias[6], dias }
}

/** Mês da data, do dia 1 ao último dia. */
export function mes(iso: string): Periodo {
  const d = fromIso(iso)
  const inicio = toIso(new Date(d.getFullYear(), d.getMonth(), 1, 12))
  const fim = toIso(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12))
  const dias: string[] = []
  for (let x = inicio; x <= fim; x = addDias(x, 1)) dias.push(x)
  return { inicio, fim, dias }
}

export const periodo = (p: Periodicidade, iso: string) => (p === 'semanal' ? semana(iso) : mes(iso))

/** Período seguinte (+1) ou anterior (−1). */
export function mover(p: Periodicidade, atual: Periodo, passo: 1 | -1): Periodo {
  if (p === 'semanal') return semana(addDias(atual.inicio, 7 * passo))
  const d = fromIso(atual.inicio)
  return mes(toIso(new Date(d.getFullYear(), d.getMonth() + passo, 1, 12)))
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export function nomePeriodo(p: Periodicidade, per: Periodo): string {
  const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
  if (p === 'semanal') return `${dm(per.inicio)} a ${dm(per.fim)}`
  const d = fromIso(per.inicio)
  return `${MESES[d.getMonth()]} de ${d.getFullYear()}`
}

// ---------- Cálculo ----------
export interface Resumo { dias: number; valorDias: number; consumos: number; total: number }
export function resumo(dias: Dia[], consumos: Consumo[]): Resumo {
  const valorDias = round2(dias.reduce((s, d) => s + Number(d.valor_diaria), 0))
  const valorConsumos = round2(consumos.reduce((s, c) => s + Number(c.total), 0))
  return { dias: dias.length, valorDias, consumos: valorConsumos, total: round2(valorDias - valorConsumos) }
}
export const round2 = (n: number) => Math.round(n * 100) / 100

/** "6,50" ou "6.50" → 6.5; vazio ou inválido → NaN */
export function parseValor(s: string): number {
  const t = s.trim().replace(/^R\$\s*/i, '')
  if (!t) return NaN
  const n = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t)
  return Number.isFinite(n) && n >= 0 ? n : NaN
}

// ---------- Banco ----------
const db = () => supabase!

export interface DadosPeriodo { dias: Dia[]; consumos: Consumo[]; pagamentos: Pagamento[] }

export async function carregarPeriodo(ids: string[], per: Periodo): Promise<DadosPeriodo> {
  if (!ids.length) return { dias: [], consumos: [], pagamentos: [] }
  const [d, c, p] = await Promise.all([
    db().from('freela_dias').select('*').in('freelancer_id', ids).gte('data', per.inicio).lte('data', per.fim),
    db().from('freela_consumos').select('*').in('freelancer_id', ids).gte('data', per.inicio).lte('data', per.fim).order('data').order('created_at'),
    db().from('freela_pagamentos').select('*').in('freelancer_id', ids).lte('inicio', per.fim).gte('fim', per.inicio),
  ])
  const err = d.error ?? c.error ?? p.error
  if (err) throw err
  return { dias: (d.data ?? []) as Dia[], consumos: (c.data ?? []) as Consumo[], pagamentos: (p.data ?? []) as Pagamento[] }
}

/** Erros do banco em português para a tela. */
export function mensagem(e: unknown): string {
  const m = (e as { message?: string })?.message ?? String(e)
  if (/freela|does not exist|schema cache/i.test(m) && /relation|schema cache|does not exist/i.test(m)) {
    return 'As tabelas de freelas ainda não existem no banco (supabase/freelas.sql).'
  }
  if (/row-level security|violates/i.test(m)) return 'Você não tem permissão para fazer isso.'
  return m
}
