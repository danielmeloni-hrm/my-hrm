'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { toast } from '@/lib/toast'
import { ALTEZZA_PREDEFINITA, configIniziale, normalizzaConfig, nuovoId, type ConfigDashboard } from '@/lib/widget-dashboard'

/**
 * Dashboard personale: lettura e salvataggio con la sessione dell'utente
 * (RLS: solo la propria riga). Le modifiche si salvano da sole dopo un
 * attimo di pausa.
 */

const supabase = createClient()

export function useWidgetDashboard() {
  const [config, setConfig] = useState<ConfigDashboard | null>(null)
  const [stato, setStato] = useState<'carico' | 'ok' | 'manca' | 'errore'>('carico')
  const [salvataggio, setSalvataggio] = useState<'fermo' | 'in_corso' | 'errore'>('fermo')
  const userId = useRef<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    let attivo = true
    ;(async () => {
      const { data: u, error: errUtente } = await supabase.auth.getUser()
      if (!attivo) return
      if (errUtente || !u.user) {
        setStato('errore')
        return
      }
      userId.current = u.user.id
      const { data, error } = await supabase
        .from('user_widget_dashboard')
        .select('config')
        .eq('user_id', u.user.id)
        .maybeSingle()
      if (!attivo) return
      if (error) {
        if (error.code === '42P01' || error.code === 'PGRST205') {
          setStato('manca')
          setConfig(configIniziale())
          return
        }
        console.error('Dashboard widget, errore lettura:', error.message)
        setStato('errore')
        return
      }
      const letta = data ? normalizzaConfig(data.config) : null
      setConfig(letta && letta.schede.length > 0 ? letta : configIniziale())
      setStato('ok')
    })()
    return () => {
      attivo = false
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  const salva = useCallback(
    (nuova: ConfigDashboard) => {
      if (stato !== 'ok' || !userId.current) return
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(async () => {
        setSalvataggio('in_corso')
        const { error } = await supabase
          .from('user_widget_dashboard')
          .upsert({ user_id: userId.current, config: nuova }, { onConflict: 'user_id' })
        if (error) {
          console.error('Dashboard widget, errore salvataggio:', error.message)
          setSalvataggio('errore')
          toast(`Dashboard non salvata: ${error.message}`, 'error')
          return
        }
        setSalvataggio('fermo')
      }, 600)
    },
    [stato]
  )

  /** Modifica la configurazione e la salva. */
  const aggiorna = useCallback(
    (fn: (c: ConfigDashboard) => ConfigDashboard) => {
      setConfig((prima) => {
        if (!prima) return prima
        const nuova = normalizzaConfig(fn(prima), true) ?? prima
        // Si salva la versione ripulita (nomi senza spazi in più, mai vuoti).
        salva(normalizzaConfig(nuova) ?? nuova)
        return nuova
      })
    },
    [salva]
  )

  /** Aggiunge un widget in fondo a un'area (o crea "Da sistemare" nella prima scheda). */
  const aggiungiWidget = useCallback(
    (widget: string, schedaId?: string, areaId?: string) => {
      aggiorna((c) => {
        const schede = c.schede.length ? c.schede : configIniziale().schede
        const s = schede.find((x) => x.id === schedaId) ?? schede[0]
        let a = s.aree.find((x) => x.id === areaId) ?? s.aree[0]
        const nuoveAree = [...s.aree]
        if (!a) {
          a = { id: nuovoId('a'), titolo: 'Da sistemare', widget: [] }
          nuoveAree.push(a)
        }
        const area = { ...a, widget: [...a.widget, { key: nuovoId('w'), widget, larghezza: 6, altezza: ALTEZZA_PREDEFINITA }] }
        return {
          schede: schede.map((x) =>
            x.id === s.id ? { ...x, aree: nuoveAree.map((y) => (y.id === area.id ? area : y)) } : x
          ),
        }
      })
    },
    [aggiorna]
  )

  return { config, stato, salvataggio, aggiorna, aggiungiWidget }
}
