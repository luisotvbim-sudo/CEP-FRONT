import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Plus, RefreshCw } from 'lucide-react'
import type { AuthClient } from '../auth/auth-client'
import { errorMessage, type AuthError } from '../auth/auth-client'
import { FormNotice } from '../components/FormNotice'
import { useAction, useQuery } from '../hooks/async'
import type { Identity } from './api'
import { Badge, Empty, Loading, PageHeading, Pagination, QueryError, SearchBox } from './ui'
import { CollaboratorsApi, type Collaborator, type EmploymentType } from './collaborators-api'

const emailKey = (value?: string | null) => value?.trim().toLowerCase() ?? ''
const active = (person: Collaborator) => person.isActive !== false
const typeLabel = (type?: EmploymentType | null) => type === 'clt' ? 'CLT' : type === 'pj' ? 'PJ' : '—'

function ProfilePicker({ api, source, selected, onSelect }: {
  api: CollaboratorsApi
  source: 'monday' | 'vrMais'
  selected: Identity | null
  onSelect(value: Identity): void
}) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const profiles = useQuery(() => api.identities(source, search, page), [api, source, search, page])
  const linked = useQuery(() => profiles.data && !profiles.data.items?.length ? api.identities(source, search, 1, true) : Promise.resolve(null), [api, source, search, profiles.data?.total])
  const label = source === 'monday' ? 'Monday' : 'VR'
  return <section className="admin-panel identity-picker" aria-label={`Perfis ${label}`}>
    <h3>Perfil {label}</h3>
    <SearchBox label={`Buscar perfil ${label}`} onSearch={(value) => { setSearch(value); setPage(1) }} />
    <QueryError error={profiles.error} retry={profiles.reload} />
    {profiles.error && <p role="status">Não foi possível ler os perfis de {label}. Tente novamente ou confira a integração.</p>}
    {selected && !profiles.data?.items?.some((item) => item.id === selected.id) &&
      <p className="identity-option selected">Selecionado: {selected.displayName} · {selected.email}</p>}
    {profiles.pending ? <Loading /> : !profiles.error && !profiles.data?.items?.length ?
      <Empty title="Nenhum perfil disponível"><p>{linked.data?.items?.length ? `Os perfis encontrados no ${label} já estão vinculados. Revise o cadastro existente ou escolha outro perfil.` : linked.pending ? 'Conferindo se há perfis já vinculados…' : search ? `Não encontramos um perfil ativo com ${search} no ${label}. Confira o nome ou e-mail e atualize a integração.` : `A integração ${label} não trouxe perfis ativos. Atualize a integração e tente novamente.`}</p></Empty> :
      <div className="identity-options">{profiles.data?.items?.map((item) =>
        <label className={`identity-option ${selected?.id === item.id ? 'selected' : ''}`} key={item.id}>
          <input type="radio" name={`profile-${source}`} checked={selected?.id === item.id}
            disabled={!item.id || item.isActive !== true || !!item.workforcePersonId}
            onChange={() => onSelect(item)} />
          <span><strong>{item.displayName || '—'}</strong><small>{item.email || '—'}</small></span>
        </label>)}</div>}
    {profiles.data && <Pagination page={page} total={profiles.data.total ?? 0} size={8} onPage={setPage} />}
  </section>
}

function IncludeForm({ api, onDone, onCancel }: { api: CollaboratorsApi; onDone(message: string): void; onCancel(): void }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [type, setType] = useState<EmploymentType | ''>('')
  const [monday, setMonday] = useState<Identity | null>(null)
  const [vr, setVr] = useState<Identity | null>(null)
  const [suggestion, setSuggestion] = useState('')
  const [lookupError, setLookupError] = useState<AuthError | null>(null)
  const [removedPersonId, setRemovedPersonId] = useState<string | null>(null)
  const [reactivateOpen, setReactivateOpen] = useState(false)
  const lookupVersion = useRef(0)
  const action = useAction()

  async function suggestMonday() {
    const address = emailKey(email)
    if (!address || monday) return
    const version = ++lookupVersion.current
    setLookupError(null)
    try {
      const result = await api.identities('monday', address)
      if (version !== lookupVersion.current) return
      const matches = (result.items ?? []).filter((item) => item.isActive && !item.workforcePersonId && emailKey(item.email) === address)
      if (result.total === 1 && matches.length === 1) {
        setMonday(matches[0])
        setSuggestion('Perfil Monday sugerido pelo e-mail. Confira antes de incluir.')
        if (!name.trim() && matches[0].displayName) setName(matches[0].displayName)
      }
    } catch (failure) {
      if (version === lookupVersion.current) setLookupError(errorMessage(failure))
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim() || !email.trim() || !type || !monday?.id || (type === 'clt' && !vr?.id)) return
    void action.run(async () => {
      try {
        await api.include({
          displayName: name.trim(), email: email.trim(), employmentType: type,
          mondayIdentityId: monday.id!,
          ...(type === 'clt' ? { vrMaisIdentityId: vr!.id! } : {}),
        })
      } catch (failure) {
        const problem = errorMessage(failure)
        setRemovedPersonId(problem.code === 'pessoa_removida' ? problem.details?.personId ?? null : null)
        throw failure
      }
      onDone('Colaborador incluído. O convite foi colocado na fila de envio.')
    })
  }
  return <form className="collaborator-form" onSubmit={submit}>
    <div className="admin-panel">
      <h2>Incluir colaborador</h2>
      <div className="form-grid">
        <div><label htmlFor="collaborator-name">Nome</label><input id="collaborator-name" required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><label htmlFor="collaborator-email">E-mail</label><input id="collaborator-email" type="email" required maxLength={320} value={email} onBlur={() => void suggestMonday()} onChange={(e) => { lookupVersion.current++; setEmail(e.target.value); setSuggestion(''); setReactivateOpen(false); setRemovedPersonId(null); action.clear() }} /></div>
      </div>
      <fieldset className="unframed employment-options">
        <legend>Tipo de contrato</legend>
        <label><input type="radio" name="employmentType" value="clt" checked={type === 'clt'} onChange={() => setType('clt')} /> CLT</label>
        <label><input type="radio" name="employmentType" value="pj" checked={type === 'pj'} onChange={() => { setType('pj'); setVr(null) }} /> PJ</label>
      </fieldset>
      {suggestion && <p role="status" className="inline-info">{suggestion}</p>}
      <FormNotice error={lookupError} />
    </div>
    <div className="two-columns">
      <ProfilePicker api={api} source="monday" selected={monday} onSelect={(item) => { setMonday(item); if (!name.trim() && item.displayName) setName(item.displayName); if (!email.trim() && item.email) setEmail(item.email) }} />
      {type === 'clt' && <ProfilePicker api={api} source="vrMais" selected={vr} onSelect={setVr} />}
    </div>
    <div className="admin-panel">
      <FormNotice error={action.error} />
      {removedPersonId && <section className="reactivate-offer" aria-label="Reativar cadastro">
        {!reactivateOpen ? <button type="button" className="secondary-button" onClick={() => setReactivateOpen(true)}>Reativar {name.trim() || 'colaborador'}</button> : <>
          <p>Reativar {name.trim() || 'este colaborador'} com o cadastro e os perfis anteriores?</p>
          <div className="form-actions"><button type="button" className="secondary-button" disabled={action.pending} onClick={() => setReactivateOpen(false)}>Cancelar</button>
            <button type="button" className="primary-button compact" disabled={action.pending} onClick={() => void action.run(async () => { await api.reactivate(removedPersonId); onDone('Colaborador reativado.') })}>Confirmar reativação</button></div>
        </>}
      </section>}
      <div className="form-actions">
        <button type="button" className="secondary-button" onClick={onCancel} disabled={action.pending}>Cancelar</button>
        <button type="submit" className="primary-button compact" disabled={action.pending || !name.trim() || !email.trim() || !type || !monday?.id || (type === 'clt' && !vr?.id)}>
          {action.pending ? 'Incluindo…' : 'Incluir e enviar convite'}
        </button>
      </div>
    </div>
  </form>
}

export function CollaboratorsPage({ client }: { client: AuthClient }) {
  const [api] = useState(() => new CollaboratorsApi(client))
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [showRemoved, setShowRemoved] = useState(false)
  const [mode, setMode] = useState<'list' | 'include'>('list')
  const [selected, setSelected] = useState<{ kind: 'remove' | 'type' | 'resend' | 'reactivate'; person: Collaborator } | null>(null)
  const [nextType, setNextType] = useState<EmploymentType | ''>('')
  const [vr, setVr] = useState<Identity | null>(null)
  const [notice, setNotice] = useState('')
  const action = useAction()
  const list = useQuery(() => api.list(search, page, showRemoved), [api, search, page, showRemoved])
  const invitations = useQuery(() => api.invitations(), [api])
  const confirmation = useRef<HTMLElement>(null)
  useEffect(() => { if (selected) confirmation.current?.focus() }, [selected])

  function complete(message: string) {
    setSelected(null)
    setMode('list')
    setNotice(message)
    list.reload()
    invitations.reload()
  }
  function status(person: Collaborator) {
    if (!active(person)) return 'Removido'
    if (person.userId || person.invitationAcceptedAt) return 'Ativo'
    return 'Convite pendente'
  }
  function submitChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected?.person.id || !nextType || (nextType === 'clt' && !vr?.id)) return
    void action.run(async () => {
      await api.changeType(selected.person.id!, {
        employmentType: nextType,
        ...(nextType === 'clt' ? { vrMaisIdentityId: vr!.id! } : {}),
      })
      complete('Tipo atualizado.')
    })
  }
  return <>
    <PageHeading title="Colaboradores" description="Consulte e cuide dos cadastros da equipe."
      action={mode === 'list' ? <button className="primary-button compact" onClick={() => { setNotice(''); setMode('include') }}><Plus size={17} /> Incluir colaborador</button> : undefined} />
    {notice && <p className="success-notice" role="status">{notice}</p>}
    {mode === 'include' ? <IncludeForm api={api} onDone={complete} onCancel={() => setMode('list')} /> : <>
      {selected && <section ref={confirmation} tabIndex={-1} className="admin-panel" aria-label={selected.kind === 'remove' ? 'Confirmar remoção' : selected.kind === 'type' ? 'Trocar tipo' : selected.kind === 'reactivate' ? 'Confirmar reativação' : 'Reenviar convite'}>
        {selected.kind === 'remove' && <>
          <h2>Remover {selected.person.displayName}</h2>
          <p>{selected.person.displayName} perde o acesso e sai dos relatórios. O histórico fica guardado.</p>
          <FormNotice error={action.error} />
          <div className="form-actions"><button className="secondary-button" disabled={action.pending} onClick={() => setSelected(null)}>Cancelar</button>
            <button className="primary-button compact" disabled={action.pending} onClick={() => void action.run(async () => { await api.remove(selected.person.id!); complete('Colaborador removido.') })}>Confirmar remoção</button></div>
        </>}
        {selected.kind === 'type' && <form onSubmit={submitChange}>
          <h2>Trocar tipo de {selected.person.displayName}</h2>
          <fieldset className="unframed employment-options"><legend>Novo tipo</legend>
            <label><input type="radio" name="newType" value="clt" checked={nextType === 'clt'} onChange={() => setNextType('clt')} /> CLT</label>
            <label><input type="radio" name="newType" value="pj" checked={nextType === 'pj'} onChange={() => { setNextType('pj'); setVr(null) }} /> PJ</label>
          </fieldset>
          {nextType === 'clt' && <ProfilePicker api={api} source="vrMais" selected={vr} onSelect={setVr} />}
          <FormNotice error={action.error} />
          <div className="form-actions"><button type="button" className="secondary-button" disabled={action.pending} onClick={() => setSelected(null)}>Cancelar</button>
            <button className="primary-button compact" disabled={action.pending || !nextType || nextType === selected.person.employmentType || (nextType === 'clt' && !vr?.id)}>Salvar tipo</button></div>
        </form>}
        {selected.kind === 'reactivate' && <>
          <h2>Reativar {selected.person.displayName}</h2>
          <p>{selected.person.displayName} volta a acessar o CEP Horas com o cadastro anterior.</p>
          <FormNotice error={action.error} />
          <div className="form-actions"><button className="secondary-button" disabled={action.pending} onClick={() => setSelected(null)}>Cancelar</button>
            <button className="primary-button compact" disabled={action.pending} onClick={() => void action.run(async () => { await api.reactivate(selected.person.id!); complete('Colaborador reativado.') })}>Confirmar reativação</button></div>
        </>}
        {selected.kind === 'resend' && <>
          <h2>Reenviar convite</h2><p>Enviar outro convite para {selected.person.email}?</p>
          <FormNotice error={action.error} />
          <div className="form-actions"><button className="secondary-button" disabled={action.pending} onClick={() => setSelected(null)}>Cancelar</button>
            <button className="primary-button compact" disabled={action.pending} onClick={() => void action.run(async () => { await api.resendInvitation(selected.person.invitationId!); complete('Convite colocado na fila de envio.') })}>Confirmar reenvio</button></div>
        </>}
      </section>}
      <div className="admin-panel">
        <div className="panel-toolbar"><SearchBox label="Buscar colaborador" onSearch={(value) => { setSearch(value); setPage(1) }} /><label><input type="checkbox" checked={showRemoved} onChange={(event) => { setShowRemoved(event.target.checked); setPage(1) }} /> Mostrar removidos</label>
          <button className="secondary-button" onClick={list.reload}><RefreshCw size={16} /> Atualizar</button></div>
        <QueryError error={list.error} retry={list.reload} />
        <QueryError error={invitations.error} retry={invitations.reload} />
        {list.pending ? <Loading /> : !list.error && !list.data?.items?.length ?
          <Empty title="Nenhum colaborador encontrado"><p>Tente outro nome ou e-mail.</p></Empty> :
          !list.error && <><p className="table-scroll-hint">Deslize para ver mais colunas.</p><div className="table-scroll"><table><thead><tr><th>Nome</th><th>E-mail</th><th>Tipo</th><th>Situação</th><th>Ações</th></tr></thead>
            <tbody>{list.data?.items?.map((person) => {
              const state = status(person)
              const invitation = invitations.data?.find((item) => item.id === person.invitationId)
              const canResend = state === 'Convite pendente' && !!person.invitationId && !!invitation && !invitation.acceptedAt && !invitation.revokedAt
              return <tr key={person.id}><td><strong>{person.displayName || '—'}</strong></td><td>{person.email || '—'}</td>
                <td title={person.employmentType ? undefined : 'Tipo ainda não informado pela API'}>{typeLabel(person.employmentType)}</td>
                <td><Badge tone={state === 'Ativo' ? 'good' : state === 'Removido' ? 'neutral' : 'warning'}>{state}</Badge></td>
                <td><div className="collaborator-actions">
                  {active(person) && <><button className="text-button" onClick={() => { action.clear(); setNextType(''); setVr(null); setSelected({ kind: 'type', person }) }}>Trocar tipo</button>
                    <button className="text-button" onClick={() => { action.clear(); setSelected({ kind: 'remove', person }) }}>Remover</button></>}
                  {canResend && <button className="text-button" onClick={() => { action.clear(); setSelected({ kind: 'resend', person }) }}>Reenviar convite</button>}
                  {!active(person) && <button className="text-button" onClick={() => { action.clear(); setSelected({ kind: 'reactivate', person }) }}>Reativar</button>}
                </div></td></tr>
            })}</tbody></table></div></>}
        {list.data && <Pagination page={page} total={list.data.total ?? 0} size={20} onPage={setPage} />}
      </div>
    </>}
  </>
}
