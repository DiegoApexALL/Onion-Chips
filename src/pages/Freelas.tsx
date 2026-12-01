import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import ConfirmButton from '../ConfirmButton'
import Icon from '../Icon'
import { money } from '../lib/cost'
import { DIAS, dataCurta, hoje } from '../lib/datas'
import {
  carregarPeriodo, mensagem, mover, nomePeriodo, parseValor, periodo, resumo,
  type Consumo, type DadosPeriodo, type Dia, type Freelancer, type ItemConsumo, type Pagamento, type Periodicidade, type Periodo,
} from '../lib/freelas'
import type { Perfil } from '../lib/perfil'
import { supabase } from '../lib/store'

interface Unit { id: string; nome: string }
type Aba = 'lancar' | 'cadastro' | 'itens' | 'historico'

const db = () => supabase!
const vazio: DadosPeriodo = { dias: [], consumos: [], pagamentos: [] }
const iniciais = (nome: string) => nome.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')

export default function Freelas({ perfil, onError }: { perfil: Perfil; onError: (m: string | null) => void }) {
  const isMaster = perfil.papel === 'master'
  const podeLancar = isMaster || (perfil.papel === 'gerente' && perfil.modulos.includes('freelas'))
  const [aba, setAba] = useState<Aba>('lancar')
  const [units, setUnits] = useState<Unit[]>([])
  const [unitId, setUnitId] = useState('')
  const [freelas, setFreelas] = useState<Freelancer[]>([])
  const [itens, setItens] = useState<ItemConsumo[]>([])
  const [loading, setLoading] = useState(true)

  const carregarBase = useCallback(async () => {
    try {
      const [u, f, i] = await Promise.all([
        db().from('units').select('id, nome').order('nome'),
        db().from('freelancers').select('*').order('nome'),
        db().from('freela_itens').select('*').order('ordem').order('nome'),
      ])
      const err = u.error ?? f.error ?? i.error
      if (err) throw err
      setUnits((u.data ?? []) as Unit[])
      setFreelas(((f.data ?? []) as Freelancer[]).map((x) => ({ ...x, valor_diaria: Number(x.valor_diaria) })))
      setItens(((i.data ?? []) as ItemConsumo[]).map((x) => ({ ...x, preco: Number(x.preco) })))
      onError(null)
    } catch (e) {
      onError(mensagem(e))
    } finally {
      setLoading(false)
    }
  }, [onError])

  useEffect(() => {
    carregarBase()
  }, [carregarBase])

  const abas: { id: Aba; label: string; show: boolean }[] = [
    { id: 'lancar', label: 'Lançamentos', show: true },
    { id: 'cadastro', label: 'Freelas', show: isMaster },
    { id: 'itens', label: 'Itens de consumo', show: podeLancar },
    { id: 'historico', label: 'Pagamentos', show: true },
  ]

  if (loading) return <div className="card muted">Carregando…</div>

  return (
    <>
      <div className="toolbar">
        <nav className="segmented" aria-label="Seções de freelas">
          {abas.filter((a) => a.show).map((a) => (
            <button key={a.id} className={aba === a.id ? 'on' : ''} onClick={() => setAba(a.id)}>
              {a.label}
            </button>
          ))}
        </nav>
        {units.length > 1 && (
          <label className="inline-select">
            <Icon name="loja" size={16} />
            <select value={unitId} onChange={(e) => setUnitId(e.target.value)} aria-label="Unidade">
              <option value="">Todas as unidades</option>
              {units.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
            </select>
          </label>
        )}
      </div>

      {aba === 'lancar' && (
        <Lancamentos
          freelas={freelas.filter((f) => f.ativo && (!unitId || f.unit_id === unitId))}
          units={units}
          itens={itens.filter((i) => i.ativo)}
          perfil={perfil}
          podeLancar={podeLancar}
          isMaster={isMaster}
          onError={onError}
          onCadastrar={isMaster ? () => setAba('cadastro') : undefined}
        />
      )}
      {aba === 'cadastro' && isMaster && (
        <Cadastro freelas={freelas.filter((f) => !unitId || f.unit_id === unitId)} units={units} unitId={unitId} onSaved={carregarBase} onError={onError} />
      )}
      {aba === 'itens' && <Itens itens={itens} onSaved={carregarBase} onError={onError} />}
      {aba === 'historico' && <Historico freelas={freelas.filter((f) => !unitId || f.unit_id === unitId)} units={units} isMaster={isMaster} onError={onError} />}
    </>
  )
}

// ---------------------------------------------------------------- Lançamentos

function Lancamentos({ freelas, units, itens, perfil, podeLancar, isMaster, onError, onCadastrar }: {
  freelas: Freelancer[]
  units: Unit[]
  itens: ItemConsumo[]
  perfil: Perfil
  podeLancar: boolean
  isMaster: boolean
  onError: (m: string | null) => void
  onCadastrar?: () => void
}) {
  const temMensal = freelas.some((f) => f.periodicidade === 'mensal')
  const temSemanal = freelas.some((f) => f.periodicidade === 'semanal')
  const [tipo, setTipo] = useState<Periodicidade>('semanal')
  const tipoAtivo: Periodicidade = tipo === 'mensal' && !temMensal && temSemanal ? 'semanal' : tipo === 'semanal' && !temSemanal && temMensal ? 'mensal' : tipo
  const [per, setPer] = useState<Periodo>(() => periodo('semanal', hoje()))
  const [dados, setDados] = useState<DadosPeriodo>(vazio)

  useEffect(() => {
    setPer(periodo(tipoAtivo, hoje()))
  }, [tipoAtivo])

  const lista = useMemo(() => freelas.filter((f) => f.periodicidade === tipoAtivo), [freelas, tipoAtivo])
  const ids = useMemo(() => lista.map((f) => f.id), [lista])

  const recarregar = useCallback(async () => {
    try {
      setDados(await carregarPeriodo(ids, per))
      onError(null)
    } catch (e) {
      onError(mensagem(e))
    }
  }, [ids, per, onError])

  useEffect(() => {
    recarregar()
  }, [recarregar])

  if (!freelas.length) {
    return (
      <section className="card empty">
        <div className="empty-icon"><Icon name="freelas" size={28} /></div>
        <h2>Nenhum freela cadastrado</h2>
        <p className="muted">Cadastre as pessoas que trabalham como freela, com a diária e se recebem por semana ou por mês.</p>
        {onCadastrar && <div className="actions center-actions"><button className="primary" onClick={onCadastrar}><Icon name="mais1" size={18} /> Cadastrar freela</button></div>}
      </section>
    )
  }

  const totais = lista.map((f) => {
    const r = resumo(dados.dias.filter((d) => d.freelancer_id === f.id), dados.consumos.filter((c) => c.freelancer_id === f.id))
    const pago = dados.pagamentos.some((p) => p.freelancer_id === f.id && p.inicio === per.inicio && p.fim === per.fim)
    return { ...r, pago }
  })
  const aPagar = totais.filter((t) => !t.pago).reduce((s, t) => s + t.total, 0)
  const pago = totais.filter((t) => t.pago).reduce((s, t) => s + t.total, 0)
  const nomeUnit = (id: string) => units.find((u) => u.id === id)?.nome ?? ''

  return (
    <>
      <section className="card period-bar">
        {temSemanal && temMensal && (
          <nav className="segmented small" aria-label="Tipo de pagamento">
            <button className={tipoAtivo === 'semanal' ? 'on' : ''} onClick={() => setTipo('semanal')}>Semanal</button>
            <button className={tipoAtivo === 'mensal' ? 'on' : ''} onClick={() => setTipo('mensal')}>Mensal</button>
          </nav>
        )}
        <div className="period-nav">
          <button className="icon-btn" onClick={() => setPer(mover(tipoAtivo, per, -1))} aria-label="Período anterior"><Icon name="voltar" /></button>
          <div className="period-label">
            <span className="eyebrow">{tipoAtivo === 'semanal' ? 'Semana' : 'Mês'}</span>
            <strong className="cap">{nomePeriodo(tipoAtivo, per)}</strong>
          </div>
          <button className="icon-btn" onClick={() => setPer(mover(tipoAtivo, per, 1))} aria-label="Próximo período"><Icon name="avancar" /></button>
        </div>
        {(hoje() < per.inicio || hoje() > per.fim) && (
          <button className="link small" onClick={() => setPer(periodo(tipoAtivo, hoje()))}>Voltar para hoje</button>
        )}
      </section>

      <div className="kpis">
        <Kpi icon="carteira" label="A pagar" value={money(aPagar)} tone="accent" />
        <Kpi icon="calendario" label="Diárias" value={String(totais.reduce((s, t) => s + t.dias, 0))} />
        <Kpi icon="copo" label="Consumos" value={money(totais.reduce((s, t) => s + t.consumos, 0))} />
        <Kpi icon="check" label="Já pago" value={money(pago)} tone="pos" />
      </div>

      {!lista.length && <section className="card muted">Nenhum freela {tipoAtivo} nesta unidade.</section>}

      <div className="freela-list">
        {lista.map((f) => (
          <FreelaCard
            key={f.id}
            f={f}
            unidade={units.length > 1 ? nomeUnit(f.unit_id) : ''}
            per={per}
            dias={dados.dias.filter((d) => d.freelancer_id === f.id)}
            consumos={dados.consumos.filter((c) => c.freelancer_id === f.id)}
            pagamentos={dados.pagamentos.filter((p) => p.freelancer_id === f.id)}
            itens={itens}
            perfil={perfil}
            podeLancar={podeLancar}
            isMaster={isMaster}
            onChanged={recarregar}
            onError={onError}
          />
        ))}
      </div>
    </>
  )
}

function Kpi({ icon, label, value, tone }: { icon: 'carteira' | 'calendario' | 'copo' | 'check'; label: string; value: string; tone?: 'accent' | 'pos' }) {
  return (
    <div className={`card kpi${tone ? ` kpi-${tone}` : ''}`}>
      <span className="kpi-icon"><Icon name={icon} size={18} /></span>
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">{value}</span>
    </div>
  )
}

function FreelaCard({ f, unidade, per, dias, consumos, pagamentos, itens, perfil, podeLancar, isMaster, onChanged, onError }: {
  f: Freelancer
  unidade: string
  per: Periodo
  dias: Dia[]
  consumos: Consumo[]
  pagamentos: Pagamento[]
  itens: ItemConsumo[]
  perfil: Perfil
  podeLancar: boolean
  isMaster: boolean
  onChanged: () => Promise<void>
  onError: (m: string | null) => void
}) {
  const [busy, setBusy] = useState(false)
  const [addConsumo, setAddConsumo] = useState(false)
  const [armPay, setArmPay] = useState(false)
  const pagamento = pagamentos.find((p) => p.inicio === per.inicio && p.fim === per.fim)
  const travado = (data: string) => pagamentos.some((p) => data >= p.inicio && data <= p.fim)
  const pagoParcial = !pagamento && pagamentos.length > 0
  const r = resumo(dias, consumos)
  const hj = hoje()
  const editavel = podeLancar && !pagamento

  async function run(fn: () => PromiseLike<{ error: unknown }>) {
    setBusy(true)
    try {
      const { error } = await fn()
      if (error) throw error
      onError(null)
      await onChanged()
    } catch (e) {
      onError(mensagem(e))
    } finally {
      setBusy(false)
    }
  }

  function toggleDia(data: string) {
    const d = dias.find((x) => x.data === data)
    if (d) run(() => db().from('freela_dias').delete().eq('id', d.id))
    else run(() => db().from('freela_dias').insert({ freelancer_id: f.id, data, valor_diaria: f.valor_diaria, lancado_por_nome: perfil.nome }))
  }

  useEffect(() => {
    if (!armPay) return
    const t = setTimeout(() => setArmPay(false), 4000)
    return () => clearTimeout(t)
  }, [armPay])

  const marcados = new Set(dias.map((d) => d.data))

  return (
    <article className={`card freela${pagamento ? ' freela-pago' : ''}`}>
      <header className="freela-head">
        <span className="avatar" aria-hidden="true">{iniciais(f.nome)}</span>
        <div className="freela-id">
          <h3>{f.nome}</h3>
          <span className="small muted">
            {money(f.valor_diaria)} por dia{unidade ? ` · ${unidade}` : ''}{f.pix ? ` · Pix ${f.pix}` : ''}
          </span>
        </div>
        {pagamento ? <span className="chip chip-ok"><Icon name="check" size={13} /> Pago</span> : r.dias > 0 ? <span className="chip chip-low">Em aberto</span> : null}
      </header>

      {f.periodicidade === 'semanal' ? (
        <div className="week" role="group" aria-label="Dias trabalhados">
          {per.dias.map((d) => {
            const on = marcados.has(d)
            const futuro = d > hj
            return (
              <button
                key={d}
                className={`day${on ? ' on' : ''}${d === hj ? ' today' : ''}`}
                disabled={!editavel || busy || futuro || travado(d)}
                aria-pressed={on}
                onClick={() => toggleDia(d)}
                title={futuro ? 'Dia ainda não chegou' : on ? 'Trabalhou (toque para desmarcar)' : 'Toque para marcar que trabalhou'}
              >
                <span className="day-name">{DIAS[new Date(`${d}T12:00:00`).getDay()]}</span>
                <span className="day-num">{d.slice(8, 10)}</span>
                <span className="day-mark">{on ? <Icon name="check" size={14} /> : null}</span>
              </button>
            )
          })}
        </div>
      ) : (
        <Calendario per={per} marcados={marcados} hj={hj} disabled={(d) => !editavel || busy || d > hj || travado(d)} onToggle={toggleDia} />
      )}

      <div className="consumos">
        <div className="row-between">
          <span className="section-label"><Icon name="copo" size={16} /> Consumos na loja</span>
          {editavel && !addConsumo && (
            <button className="ghost small" onClick={() => setAddConsumo(true)}><Icon name="mais1" size={16} /> Consumo</button>
          )}
        </div>
        {addConsumo && (
          <NovoConsumo
            itens={itens}
            per={per}
            travado={travado}
            busy={busy}
            onCancel={() => setAddConsumo(false)}
            onAdd={(c) => run(() => db().from('freela_consumos').insert({ ...c, freelancer_id: f.id, lancado_por_nome: perfil.nome }))}
          />
        )}
        {consumos.length ? (
          <ul className="consumo-list">
            {consumos.map((c) => (
              <li key={c.id}>
                <span className="muted small">{dataCurta(c.data)}</span>
                <span className="grow">{Number(c.quantidade) !== 1 ? `${Number(c.quantidade).toLocaleString('pt-BR')}× ` : ''}{c.descricao}</span>
                <span className="num neg">− {money(Number(c.total))}</span>
                {editavel && !travado(c.data) && (
                  <button className="icon-btn small" aria-label={`Apagar ${c.descricao}`} disabled={busy} onClick={() => run(() => db().from('freela_consumos').delete().eq('id', c.id))}>
                    <Icon name="x" size={16} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          !addConsumo && <p className="small muted no-margin">Nada consumido neste período.</p>
        )}
      </div>

      <footer className="freela-total">
        <dl>
          <dt>{r.dias} {r.dias === 1 ? 'diária' : 'diárias'}</dt>
          <dd>{money(r.valorDias)}</dd>
          <dt>Consumos</dt>
          <dd className="neg">− {money(r.consumos)}</dd>
        </dl>
        <div className="pay-row">
          <div>
            <span className="eyebrow">{pagamento ? 'Pago' : 'A pagar'}</span>
            <div className={`big-money${r.total < 0 ? ' neg' : ''}`}>{money(pagamento ? Number(pagamento.total) : r.total)}</div>
            {pagamento && (
              <span className="small muted">
                em {new Date(pagamento.pago_em).toLocaleDateString('pt-BR')}{pagamento.pago_por_nome ? ` por ${pagamento.pago_por_nome}` : ''}
              </span>
            )}
            {pagoParcial && <span className="small muted">Parte deste período já foi paga em outro fechamento.</span>}
          </div>
          {isMaster && (pagamento ? (
            <ConfirmButton label="Desfazer pagamento" title="Os dias e consumos voltam a ficar editáveis" onConfirm={() => run(() => db().rpc('freela_desfazer_pagamento', { p_pagamento: pagamento.id }))} />
          ) : (
            !pagoParcial && (r.dias > 0 || r.consumos > 0) && (
              <button
                className={armPay ? 'primary armed-pay' : 'primary'}
                disabled={busy}
                onClick={() => (armPay ? (setArmPay(false), run(() => db().rpc('freela_pagar', { p_freela: f.id, p_inicio: per.inicio, p_fim: per.fim }))) : setArmPay(true))}
              >
                <Icon name="check" size={18} /> {armPay ? `Confirmar ${money(r.total)}?` : 'Marcar como pago'}
              </button>
            )
          ))}
        </div>
      </footer>
    </article>
  )
}

function Calendario({ per, marcados, hj, disabled, onToggle }: {
  per: Periodo
  marcados: Set<string>
  hj: string
  disabled: (d: string) => boolean
  onToggle: (d: string) => void
}) {
  const primeiro = new Date(`${per.inicio}T12:00:00`).getDay()
  const vazios = (primeiro + 6) % 7 // semana começa na segunda
  return (
    <div className="month" role="group" aria-label="Dias trabalhados no mês">
      {['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((d) => <span key={d} className="month-head">{d}</span>)}
      {Array.from({ length: vazios }, (_, i) => <span key={`v${i}`} />)}
      {per.dias.map((d) => {
        const on = marcados.has(d)
        return (
          <button key={d} className={`mday${on ? ' on' : ''}${d === hj ? ' today' : ''}`} disabled={disabled(d)} aria-pressed={on} onClick={() => onToggle(d)}>
            {Number(d.slice(8, 10))}
          </button>
        )
      })}
    </div>
  )
}

function NovoConsumo({ itens, per, travado, busy, onAdd, onCancel }: {
  itens: ItemConsumo[]
  per: Periodo
  travado: (d: string) => boolean
  busy: boolean
  onAdd: (c: { data: string; item_id: string | null; descricao: string; quantidade: number; valor_unit: number }) => void
  onCancel: () => void
}) {
  const hj = hoje()
  const padrao = hj >= per.inicio && hj <= per.fim ? hj : per.fim < hj ? per.fim : per.inicio
  const [data, setData] = useState(padrao)
  const [avulso, setAvulso] = useState(!itens.length)
  const [desc, setDesc] = useState('')
  const [valor, setValor] = useState('')
  const [qtd, setQtd] = useState('1')
  const dataOk = data >= per.inicio && data <= per.fim && data <= hj && !travado(data)
  const v = parseValor(valor)
  const q = parseValor(qtd)

  function addAvulso(e: FormEvent) {
    e.preventDefault()
    if (!desc.trim() || !Number.isFinite(v) || !Number.isFinite(q) || q <= 0 || !dataOk) return
    onAdd({ data, item_id: null, descricao: desc.trim(), quantidade: q, valor_unit: v })
    setDesc('')
    setValor('')
    setQtd('1')
  }

  return (
    <div className="consumo-add">
      <div className="row-between">
        <label className="inline-label small">
          Dia
          <input type="date" value={data} min={per.inicio} max={per.fim < hj ? per.fim : hj} onChange={(e) => setData(e.target.value)} />
        </label>
        <button className="icon-btn small" onClick={onCancel} aria-label="Fechar"><Icon name="x" size={16} /></button>
      </div>
      {!dataOk && <p className="small neg no-margin">Escolha um dia deste período que já passou e não foi pago.</p>}
      {itens.length > 0 && (
        <div className="item-chips">
          {itens.map((i) => (
            <button
              key={i.id}
              className="item-chip"
              disabled={busy || !dataOk}
              onClick={() => onAdd({ data, item_id: i.id, descricao: i.nome, quantidade: 1, valor_unit: i.preco })}
            >
              <span>{i.nome}</span>
              <strong>{money(i.preco)}</strong>
            </button>
          ))}
          <button className={`item-chip outline${avulso ? ' on' : ''}`} onClick={() => setAvulso((x) => !x)}>
            <span>Outro item</span>
            <strong>…</strong>
          </button>
        </div>
      )}
      {avulso && (
        <form className="avulso" onSubmit={addAvulso}>
          <label className="grow">
            Item
            <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Ex.: Sorvete" />
          </label>
          <label className="w-qtd">
            Qtd.
            <input inputMode="decimal" value={qtd} onChange={(e) => setQtd(e.target.value)} className={qtd && !Number.isFinite(q) ? 'invalid' : ''} />
          </label>
          <label className="w-valor">
            Valor (R$)
            <input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" className={valor && !Number.isFinite(v) ? 'invalid' : ''} />
          </label>
          <button className="primary" disabled={busy || !desc.trim() || !Number.isFinite(v) || !Number.isFinite(q) || q <= 0 || !dataOk}>Lançar</button>
        </form>
      )}
      {itens.length > 0 && <p className="small muted no-margin">Toque no item para lançar 1 unidade no dia escolhido.</p>}
    </div>
  )
}

// ---------------------------------------------------------------- Cadastro (master)

interface DraftF { id?: string; nome: string; unit_id: string; periodicidade: Periodicidade; valor_diaria: string; telefone: string; pix: string; obs: string; ativo: boolean }

function Cadastro({ freelas, units, unitId, onSaved, onError }: {
  freelas: Freelancer[]
  units: Unit[]
  unitId: string
  onSaved: () => Promise<void>
  onError: (m: string | null) => void
}) {
  const novo = (): DraftF => ({ nome: '', unit_id: unitId || units[0]?.id || '', periodicidade: 'semanal', valor_diaria: '', telefone: '', pix: '', obs: '', ativo: true })
  const [draft, setDraft] = useState<DraftF | null>(null)
  const [busy, setBusy] = useState(false)
  const v = draft ? parseValor(draft.valor_diaria) : NaN
  const set = <K extends keyof DraftF>(k: K, val: DraftF[K]) => setDraft((d) => (d ? { ...d, [k]: val } : d))

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!draft || !draft.nome.trim() || !draft.unit_id || !Number.isFinite(v)) return
    setBusy(true)
    const row = {
      nome: draft.nome.trim(), unit_id: draft.unit_id, periodicidade: draft.periodicidade, valor_diaria: v,
      telefone: draft.telefone.trim() || null, pix: draft.pix.trim() || null, obs: draft.obs.trim() || null, ativo: draft.ativo,
    }
    const { error } = draft.id ? await db().from('freelancers').update(row).eq('id', draft.id) : await db().from('freelancers').insert(row)
    setBusy(false)
    if (error) return onError(mensagem(error))
    onError(null)
    setDraft(null)
    await onSaved()
  }

  async function apagar(id: string) {
    const { error } = await db().from('freelancers').delete().eq('id', id)
    if (error) return onError(mensagem(error))
    setDraft(null)
    await onSaved()
  }

  if (draft) {
    return (
      <form className="card form-grid" onSubmit={salvar}>
        <h2 className="full">{draft.id ? 'Editar freela' : 'Novo freela'}</h2>
        <label className="full">
          Nome
          <input value={draft.nome} onChange={(e) => set('nome', e.target.value)} autoFocus required />
        </label>
        <label>
          Unidade
          <select value={draft.unit_id} onChange={(e) => set('unit_id', e.target.value)} required>
            {units.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
          </select>
        </label>
        <label>
          Valor da diária (R$)
          <input inputMode="decimal" value={draft.valor_diaria} onChange={(e) => set('valor_diaria', e.target.value)} placeholder="0,00" required className={draft.valor_diaria && !Number.isFinite(v) ? 'invalid' : ''} />
        </label>
        <fieldset className="full choice">
          <legend>Recebe</legend>
          <div className="segmented">
            <button type="button" className={draft.periodicidade === 'semanal' ? 'on' : ''} onClick={() => set('periodicidade', 'semanal')}>Por semana</button>
            <button type="button" className={draft.periodicidade === 'mensal' ? 'on' : ''} onClick={() => set('periodicidade', 'mensal')}>Por mês</button>
          </div>
          <span className="small muted">{draft.periodicidade === 'semanal' ? 'Fechamento de segunda a domingo.' : 'Fechamento do dia 1 ao último dia do mês.'}</span>
        </fieldset>
        <label>
          Telefone
          <input value={draft.telefone} onChange={(e) => set('telefone', e.target.value)} inputMode="tel" />
        </label>
        <label>
          Chave Pix
          <input value={draft.pix} onChange={(e) => set('pix', e.target.value)} />
        </label>
        <label className="full">
          Observações
          <input value={draft.obs} onChange={(e) => set('obs', e.target.value)} />
        </label>
        <label className="check full">
          <input type="checkbox" checked={draft.ativo} onChange={(e) => set('ativo', e.target.checked)} />
          Ativo (aparece nos lançamentos)
        </label>
        {draft.id && <p className="full small muted no-margin">Mudar a diária vale para os próximos dias marcados; os dias já lançados mantêm o valor da época.</p>}
        <div className="full actions">
          {draft.id && <span className="grow"><ConfirmButton label="Excluir" title="Apaga também os dias, consumos e pagamentos dele" onConfirm={() => apagar(draft.id!)} /></span>}
          <button type="button" className="ghost" onClick={() => setDraft(null)}>Cancelar</button>
          <button className="primary" disabled={busy || !draft.nome.trim() || !Number.isFinite(v)}>Salvar</button>
        </div>
      </form>
    )
  }

  return (
    <section className="card">
      <div className="row-between">
        <h2 className="no-margin">Freelas cadastrados</h2>
        <button className="primary" onClick={() => setDraft(novo())} disabled={!units.length}><Icon name="mais1" size={18} /> Novo freela</button>
      </div>
      {!units.length && <p className="muted">Cadastre uma unidade em Fechamentos antes de cadastrar freelas.</p>}
      {freelas.length ? (
        <ul className="people">
          {freelas.map((f) => (
            <li key={f.id}>
              <button
                className="person"
                onClick={() => setDraft({ id: f.id, nome: f.nome, unit_id: f.unit_id, periodicidade: f.periodicidade, valor_diaria: String(f.valor_diaria).replace('.', ','), telefone: f.telefone ?? '', pix: f.pix ?? '', obs: f.obs ?? '', ativo: f.ativo })}
              >
                <span className="avatar" aria-hidden="true">{iniciais(f.nome)}</span>
                <span className="grow">
                  <strong>{f.nome}</strong>
                  <span className="small muted block">{units.find((u) => u.id === f.unit_id)?.nome}{f.obs ? ` · ${f.obs}` : ''}</span>
                </span>
                <span className="chip">{f.periodicidade === 'semanal' ? 'Semanal' : 'Mensal'}</span>
                <span className="num strong">{money(f.valor_diaria)}<span className="small muted">/dia</span></span>
                {!f.ativo && <span className="chip chip-high">Inativo</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Nenhum freela ainda.</p>
      )}
    </section>
  )
}

// ---------------------------------------------------------------- Itens de consumo

function Itens({ itens, onSaved, onError }: { itens: ItemConsumo[]; onSaved: () => Promise<void>; onError: (m: string | null) => void }) {
  const [nome, setNome] = useState('')
  const [preco, setPreco] = useState('')
  const [edit, setEdit] = useState<{ id: string; nome: string; preco: string } | null>(null)
  const p = parseValor(preco)

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!nome.trim() || !Number.isFinite(p)) return
    const { error } = await db().from('freela_itens').insert({ nome: nome.trim(), preco: p, ordem: itens.length + 1 })
    if (error) return onError(mensagem(error))
    setNome('')
    setPreco('')
    await onSaved()
  }
  async function salvarEdit(e: FormEvent) {
    e.preventDefault()
    if (!edit) return
    const v = parseValor(edit.preco)
    if (!edit.nome.trim() || !Number.isFinite(v)) return
    const { error } = await db().from('freela_itens').update({ nome: edit.nome.trim(), preco: v }).eq('id', edit.id)
    if (error) return onError(mensagem(error))
    setEdit(null)
    await onSaved()
  }
  async function alternar(i: ItemConsumo) {
    const { error } = await db().from('freela_itens').update({ ativo: !i.ativo }).eq('id', i.id)
    if (error) return onError(mensagem(error))
    await onSaved()
  }

  return (
    <section className="card">
      <h2>Itens de consumo</h2>
      <p className="muted small">O que os freelas costumam pegar na loja, com o preço que será descontado. Na hora de lançar é só tocar no item.</p>
      <form className="avulso" onSubmit={add}>
        <label className="grow">
          Item
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Refrigerante lata" />
        </label>
        <label className="w-valor">
          Preço (R$)
          <input inputMode="decimal" value={preco} onChange={(e) => setPreco(e.target.value)} placeholder="0,00" className={preco && !Number.isFinite(p) ? 'invalid' : ''} />
        </label>
        <button className="primary" disabled={!nome.trim() || !Number.isFinite(p)}><Icon name="mais1" size={18} /> Adicionar</button>
      </form>
      {itens.length ? (
        <ul className="item-list">
          {itens.map((i) =>
            edit?.id === i.id ? (
              <li key={i.id}>
                <form className="avulso grow" onSubmit={salvarEdit}>
                  <input className="grow" value={edit.nome} onChange={(e) => setEdit({ ...edit, nome: e.target.value })} aria-label="Nome" />
                  <input className="w-valor" inputMode="decimal" value={edit.preco} onChange={(e) => setEdit({ ...edit, preco: e.target.value })} aria-label="Preço" />
                  <button className="primary small">Salvar</button>
                  <button type="button" className="ghost small" onClick={() => setEdit(null)}>Cancelar</button>
                </form>
              </li>
            ) : (
              <li key={i.id} className={i.ativo ? '' : 'off'}>
                <span className="grow">{i.nome}{!i.ativo && <span className="small muted"> · oculto</span>}</span>
                <span className="num strong">{money(i.preco)}</span>
                <button className="icon-btn small" aria-label={`Editar ${i.nome}`} onClick={() => setEdit({ id: i.id, nome: i.nome, preco: String(i.preco).replace('.', ',') })}><Icon name="editar" size={16} /></button>
                <button className="ghost small" onClick={() => alternar(i)}>{i.ativo ? 'Ocultar' : 'Mostrar'}</button>
              </li>
            ),
          )}
        </ul>
      ) : (
        <p className="muted">Nenhum item ainda. Cadastre os mais comuns (refrigerante, água, lanche…).</p>
      )}
    </section>
  )
}

// ---------------------------------------------------------------- Histórico de pagamentos

function Historico({ freelas, units, isMaster, onError }: { freelas: Freelancer[]; units: Unit[]; isMaster: boolean; onError: (m: string | null) => void }) {
  const [pags, setPags] = useState<Pagamento[] | null>(null)
  const ids = useMemo(() => freelas.map((f) => f.id), [freelas])

  useEffect(() => {
    if (!ids.length) return setPags([])
    db().from('freela_pagamentos').select('*').in('freelancer_id', ids).order('pago_em', { ascending: false }).limit(200)
      .then(({ data, error }) => {
        if (error) onError(mensagem(error))
        else setPags((data ?? []) as Pagamento[])
      })
  }, [ids, onError])

  if (!pags) return <div className="card muted">Carregando…</div>
  const nome = (id: string) => freelas.find((f) => f.id === id)?.nome ?? '—'
  const unidade = (id: string) => units.find((u) => u.id === freelas.find((f) => f.id === id)?.unit_id)?.nome ?? ''
  const total = pags.reduce((s, p) => s + Number(p.total), 0)

  return (
    <section className="card">
      <div className="row-between">
        <h2 className="no-margin">Pagamentos feitos</h2>
        {pags.length > 0 && <span className="small muted">{pags.length} pagamento(s) · {money(total)}</span>}
      </div>
      {pags.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Freela</th><th>Período</th><th className="num">Diárias</th><th className="num">Consumos</th><th className="num">Pago</th><th>Quando</th></tr>
            </thead>
            <tbody>
              {pags.map((p) => (
                <tr key={p.id}>
                  <td><strong>{nome(p.freelancer_id)}</strong>{units.length > 1 && <div className="small muted">{unidade(p.freelancer_id)}</div>}</td>
                  <td>{dataCurta(p.inicio)} a {dataCurta(p.fim)}</td>
                  <td className="num">{p.dias} · {money(Number(p.valor_dias))}</td>
                  <td className="num neg">− {money(Number(p.valor_consumos))}</td>
                  <td className="num strong">{money(Number(p.total))}</td>
                  <td className="small muted">{new Date(p.pago_em).toLocaleDateString('pt-BR')}{p.pago_por_nome ? ` · ${p.pago_por_nome}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">Nenhum pagamento marcado ainda.{isMaster ? ' Em Lançamentos, use “Marcar como pago” no fim de cada semana ou mês.' : ''}</p>
      )}
    </section>
  )
}
