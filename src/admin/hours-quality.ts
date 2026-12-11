export const hoursReasonLabels: Record<string, string> = {
  weekend: 'Fim de semana',
  in_progress: 'Dia em andamento',
  no_activity: 'Sem atividade informada',
  unobserved: 'Sem observação importada',
  monday_missing: 'Sem Monday importado',
  vr_missing: 'Sem VR importado',
  odd_punches: 'Batidas incompletas',
  running_timer: 'Cronômetro aberto no fechamento',
  zero_base: 'Sem base VR',
  inactive_profile: 'Perfil inativo',
  inactive_account: 'Conta inativa',
  incomplete_activity: 'Atividade com comparação incompleta',
  no_comparison: 'Sem comparação',
  below_limit: 'Dentro do limite de 7%',
}

export const hoursReasons = (reasons: string[]) =>
  reasons.map((reason) => hoursReasonLabels[reason] ?? 'Informações a revisar').join(' · ')

export const hoursStatus = (status: string) =>
  ({
    complete: 'Índice na base conhecida',
    partial: 'Índice parcial',
    no_comparison: 'Sem comparação',
    zero_base: 'Sem base VR',
  })[status] ?? 'Sem comparação'
