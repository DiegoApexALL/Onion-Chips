import { useCallback, useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import type { Session } from '@supabase/supabase-js'
import { initStore, loadExamples, store, supabase, type StoreMode } from './lib/store'
import { DEFAULT_SETTINGS, type Ingredient, type Recipe, type Settings } from './lib/types'
import { loadPerfil, pode, type Modulo, type Perfil } from './lib/perfil'
import Auth from './pages/Auth'
import Checklist from './pages/Checklist'
import Closings from './pages/Closings'
import Companies from './pages/Companies'
import Contagem from './pages/Contagem'
import Dashboard from './pages/Dashboard'
import Freelas from './pages/Freelas'
import Icon, { type IconName } from './Icon'
import Ingredients from './pages/Ingredients'
import Recipes from './pages/Recipes'
import Users from './pages/Users'

type Tab = 'dashboard' | 'ingredients' | 'recipes' | 'closings' | 'freelas' | 'checklist' | 'contagem' | 'companies' | 'users' | 'soon'
const isApp = Capacitor.isNativePlatform()

interface TabDef { id: Tab; label: string; modulo: Modulo | null; icon: IconName; grupo: string; desc: string }
// modulo null = só o master
const TABS: TabDef[] = [
  { id: 'dashboard', label: 'Painel', modulo: 'custos', icon: 'painel', grupo: 'Custos', desc: 'Visão geral de custos, CMV e preços' },
  { id: 'ingredients', label: 'Ingredientes', modulo: 'custos', icon: 'ingredientes', grupo: 'Custos', desc: 'O que você compra e quanto custa' },
  { id: 'recipes', label: 'Receitas', modulo: 'custos', icon: 'receitas', grupo: 'Custos', desc: 'Custo, preço sugerido e lucro de cada produto' },
  { id: 'closings', label: 'Fechamentos', modulo: 'fechamentos', icon: 'fechamentos', grupo: 'Loja', desc: 'Fechamento de caixa das unidades' },
  { id: 'freelas', label: 'Freelas', modulo: 'freelas', icon: 'freelas', grupo: 'Loja', desc: 'Dias trabalhados, consumos e pagamentos' },
  { id: 'checklist', label: 'Checklist', modulo: 'checklist', icon: 'checklist', grupo: 'Loja', desc: 'Tarefas do dia' },
  { id: 'contagem', label: 'Contagem', modulo: 'contagem', icon: 'contagem', grupo: 'Loja', desc: 'Contagem de estoque' },
  { id: 'companies', label: 'Empresas', modulo: 'notas', icon: 'empresas', grupo: 'Gestão', desc: 'Notas fiscais, compras, custos e resultado' },
  { id: 'users', label: 'Usuários', modulo: null, icon: 'usuarios', grupo: 'Gestão', desc: 'Quem acessa e o que pode fazer' },
]
const PAPEL_NOME = { master: 'Master', gerente: 'Gerente', equipe: 'Equipe' } as const

type Tema = 'auto' | 'light' | 'dark'
function lerTema(): Tema {
  try {
    const t = localStorage.getItem('onion-cost:tema')
    return t === 'light' || t === 'dark' ? t : 'auto'
  } catch {
    return 'auto'
  }
}
function aplicarTema(t: Tema) {
  if (t === 'auto') document.documentElement.removeAttribute('data-theme')
  else document.documentElement.setAttribute('data-theme', t)
  try {
    localStorage.setItem('onion-cost:tema', t)
  } catch {
    /* sem armazenamento: vale só nesta sessão */
  }
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [authReady, setAuthReady] = useState(!supabase)
  const [tab, setTab] = useState<Tab>('dashboard')
  const [ingredients, setIngredients] = useState<Ingredient[]>([])
  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<StoreMode | null>(null)
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const [perfilReady, setPerfilReady] = useState(!supabase)
  const [maisAberto, setMaisAberto] = useState(false)
  const [tema, setTema] = useState<Tema>(lerTema)

  useEffect(() => {
    aplicarTema(tema)
  }, [tema])

  useEffect(() => {
    initStore().then(setMode)
  }, [])

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setAuthReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const reload = useCallback(async () => {
    try {
      const [ing, rec, set] = await Promise.all([store.list('ingredients'), store.list('recipes'), store.getSettings()])
      setIngredients(ing)
      setRecipes(rec)
      setSettings(set)
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])

  const canUse = !supabase || !!session
  const userId = session?.user.id
  useEffect(() => {
    if (!supabase || !userId) return
    setPerfilReady(false)
    loadPerfil(userId)
      .then((p) => setPerfil(p))
      .catch((e) => setError((e as Error).message))
      .finally(() => setPerfilReady(true))
  }, [userId])

  // Sem Supabase (modo local) tudo é liberado
  // Checklist e contagem dependem do banco/login: somem no modo local
  const allowed = TABS.filter((t) => (!supabase ? !['checklist', 'contagem', 'freelas'].includes(t.id) : t.modulo ? pode(perfil, t.modulo) : perfil?.papel === 'master'))
  const visibleTab: Tab = allowed.some((t) => t.id === tab) ? tab : allowed[0]?.id ?? 'soon'

  useEffect(() => {
    if (canUse && mode && (!supabase || pode(perfil, 'custos'))) reload()
  }, [canUse, mode, reload, perfil])

  async function saveSettings(next: Settings) {
    try {
      await store.saveSettings(next)
      setSettings(next)
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function examples() {
    try {
      await loadExamples()
    } catch (e) {
      setError((e as Error).message)
    }
    await reload()
  }

  if (!authReady || !mode) return <div className="center muted">Carregando…</div>
  if (!canUse) return <Auth />
  if (!perfilReady) return <div className="center muted">Carregando…</div>
  if (supabase && (!perfil || !perfil.ativo)) {
    return (
      <div className="center">
        <div className="card auth">
          <h1>🧅 Onion Cost</h1>
          <p>Seu acesso ainda não foi liberado. Peça ao responsável pelo Onion Cost para ativar o seu usuário.</p>
          <button className="ghost" onClick={() => supabase!.auth.signOut()}>Sair</button>
        </div>
      </div>
    )
  }

  const atual = TABS.find((t) => t.id === visibleTab)
  const grupos = [...new Set(allowed.map((t) => t.grupo))]
  // Barra inferior do celular: até 4 atalhos (os mais usados na loja primeiro) + "Mais"
  const PRIORIDADE: Tab[] = ['dashboard', 'closings', 'freelas', 'checklist', 'contagem', 'recipes', 'ingredients', 'companies', 'users']
  const porUso = [...allowed].sort((a, b) => PRIORIDADE.indexOf(a.id) - PRIORIDADE.indexOf(b.id))
  const atalhos = porUso.length <= 5 ? porUso : porUso.slice(0, 4)
  const go = (t: Tab) => {
    setTab(t)
    setMaisAberto(false)
    window.scrollTo({ top: 0 })
  }
  const proximoTema: Record<Tema, Tema> = { auto: 'light', light: 'dark', dark: 'auto' }
  const nomeTema: Record<Tema, string> = { auto: 'Tema automático', light: 'Tema claro', dark: 'Tema escuro' }

  const userCard = (
    <div className="side-user">
      {supabase ? (
        <>
          <span className="avatar small" aria-hidden="true">{(perfil?.nome || '?').slice(0, 1).toUpperCase()}</span>
          <span className="side-user-id">
            <strong>{perfil?.nome || 'Usuário'}</strong>
            <span className="small muted">{perfil ? PAPEL_NOME[perfil.papel] : ''}</span>
          </span>
          <button className="icon-btn" onClick={() => supabase!.auth.signOut()} aria-label="Sair" title="Sair"><Icon name="sair" /></button>
        </>
      ) : (
        <span className="badge">{mode === 'cloud' ? 'Salvo na nuvem' : isApp ? 'Neste celular' : 'Modo local'}</span>
      )}
    </div>
  )

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark">🧅</span> Onion Cost</div>
        <nav className="side-nav" aria-label="Menu">
          {grupos.map((g) => (
            <div key={g} className="side-group">
              <span className="side-group-label">{g}</span>
              {allowed.filter((t) => t.grupo === g).map((t) => (
                <button key={t.id} className={visibleTab === t.id ? 'active' : ''} aria-current={visibleTab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
                  <Icon name={t.icon} /> {t.label}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <button className="side-theme" onClick={() => setTema(proximoTema[tema])} title="Trocar tema">
          <Icon name={tema === 'dark' ? 'lua' : 'sol'} size={18} /> {nomeTema[tema]}
        </button>
        {userCard}
      </aside>

      <header className="mobile-top">
        <div className="brand"><span className="brand-mark">🧅</span> {atual?.label ?? 'Onion Cost'}</div>
        {supabase && (
          <button className="icon-btn" onClick={() => supabase!.auth.signOut()} aria-label="Sair"><Icon name="sair" /></button>
        )}
      </header>

      <main className="content">
        {atual && (
          <div className="page-head">
            <h1>{atual.label}</h1>
            <p className="muted">{atual.desc}</p>
          </div>
        )}
        {error && <div className="alert" role="alert">Erro: {error}</div>}
        {mode === 'local' && !isApp && (
          <div className="hint">Modo de teste: os dados ficam salvos só neste navegador.</div>
        )}
        {visibleTab === 'dashboard' && <Dashboard ingredients={ingredients} recipes={recipes} settings={settings} onSaveSettings={saveSettings} onGo={setTab} onExamples={examples} onRestored={reload} />}
        {visibleTab === 'ingredients' && (
          <Ingredients ingredients={ingredients} recipes={recipes} reload={reload} onError={setError} />
        )}
        {visibleTab === 'recipes' && (
          <Recipes ingredients={ingredients} recipes={recipes} settings={settings} reload={reload} onError={setError} />
        )}
        {visibleTab === 'closings' && <Closings onError={setError} isMaster={!supabase || perfil?.papel === 'master'} />}
        {visibleTab === 'freelas' && perfil && <Freelas perfil={perfil} onError={setError} />}
        {visibleTab === 'checklist' && perfil && <Checklist perfil={perfil} onError={setError} />}
        {visibleTab === 'contagem' && perfil && <Contagem perfil={perfil} onError={setError} />}
        {visibleTab === 'companies' && <Companies onError={setError} />}
        {visibleTab === 'users' && perfil && <Users me={perfil} onError={setError} />}
        {visibleTab === 'soon' && (
          <section className="card empty">
            <h2>Olá{perfil?.nome ? `, ${perfil.nome}` : ''}!</h2>
            <p className="muted">Seu usuário ainda não tem nenhuma área liberada. Peça ao responsável.</p>
          </section>
        )}
      </main>

      {allowed.length > 0 && (
        <nav className="bottom-nav" aria-label="Menu">
          {atalhos.map((t) => (
            <button key={t.id} className={visibleTab === t.id && !maisAberto ? 'active' : ''} onClick={() => go(t.id)}>
              <Icon name={t.icon} size={22} />
              <span>{t.label}</span>
            </button>
          ))}
          {allowed.length > atalhos.length && (
            <button className={maisAberto || !atalhos.some((t) => t.id === visibleTab) ? 'active' : ''} onClick={() => setMaisAberto((x) => !x)} aria-expanded={maisAberto}>
              <Icon name="mais" size={22} />
              <span>Mais</span>
            </button>
          )}
        </nav>
      )}

      {maisAberto && (
        <div className="sheet-backdrop" onClick={() => setMaisAberto(false)}>
          <div className="sheet" role="dialog" aria-label="Mais opções" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-grip" />
            <div className="sheet-grid">
              {allowed.filter((t) => !atalhos.includes(t)).map((t) => (
                <button key={t.id} className={visibleTab === t.id ? 'active' : ''} onClick={() => go(t.id)}>
                  <Icon name={t.icon} size={22} />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
            <button className="side-theme" onClick={() => setTema(proximoTema[tema])}>
              <Icon name={tema === 'dark' ? 'lua' : 'sol'} size={18} /> {nomeTema[tema]}
            </button>
            {userCard}
          </div>
        </div>
      )}
    </div>
  )
}
