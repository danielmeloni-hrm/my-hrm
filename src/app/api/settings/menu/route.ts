import { NextResponse, type NextRequest } from 'next/server'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { normalizzaConfig } from '@/lib/menu-config'

/**
 * Menu personalizzato dell'utente (tabella user_menu_config).
 * GET: configurazione salvata, o null se non c'è.
 * POST: salva { config }. La configurazione viene validata qui: solo
 * pagine esistenti, una volta sola, nomi e icone validi.
 * Tutto con la sessione dell'utente: la RLS limita alla propria riga.
 */

async function clientUtente() {
  const cookieStore = await cookies()
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
          } catch {
            // Il refresh dei cookie può fallire in una route: va bene.
          }
        },
      },
    }
  )
}

/** Tabella non ancora creata: Postgres 42P01 o PostgREST PGRST205. */
function tabellaMancante(error: { code?: string; message?: string } | null) {
  if (!error) return false
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /user_menu_config/.test(error.message ?? '') && /(does not exist|not find|schema cache)/i.test(error.message ?? '')
  )
}

const MESSAGGIO_TABELLA =
  'La tabella del menu non esiste ancora: esegui supabase/menu_personalizzato.sql nel SQL Editor di Supabase.'

export async function GET() {
  const supabase = await clientUtente()
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError || !user) {
    return NextResponse.json({ ok: false, message: 'Utente non autenticato.' }, { status: 401 })
  }

  const { data, error } = await supabase
    .from('user_menu_config')
    .select('config, updated_at')
    .eq('user_id', user.id)
    .maybeSingle()

  if (error) {
    if (tabellaMancante(error)) {
      return NextResponse.json({ ok: true, config: null, tabellaMancante: true, message: MESSAGGIO_TABELLA })
    }
    console.error('Menu, errore lettura:', { message: error.message, code: error.code })
    return NextResponse.json({ ok: false, message: 'Non riesco a leggere il menu.' }, { status: 500 })
  }

  return NextResponse.json({
    ok: true,
    config: data ? normalizzaConfig(data.config) : null,
    updatedAt: data?.updated_at ?? null,
  })
}

export async function POST(request: NextRequest) {
  const supabase = await clientUtente()
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError || !user) {
    return NextResponse.json({ ok: false, message: 'Utente non autenticato.' }, { status: 401 })
  }

  const body = await request.json().catch(() => null)
  const config = normalizzaConfig(body?.config)

  if (!config || config.gruppi.length === 0) {
    return NextResponse.json(
      { ok: false, message: 'Manca almeno una categoria con un nome.' },
      { status: 400 }
    )
  }

  const { error } = await supabase
    .from('user_menu_config')
    .upsert({ user_id: user.id, config }, { onConflict: 'user_id' })

  if (error) {
    if (tabellaMancante(error)) {
      return NextResponse.json(
        { ok: false, tabellaMancante: true, message: MESSAGGIO_TABELLA },
        { status: 409 }
      )
    }
    console.error('Menu, errore salvataggio:', { message: error.message, code: error.code })
    return NextResponse.json({ ok: false, message: 'Non è stato possibile salvare il menu.' }, { status: 500 })
  }

  return NextResponse.json({ ok: true, config })
}

/** Torna al menu predefinito: elimina la riga dell'utente. */
export async function DELETE() {
  const supabase = await clientUtente()
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError || !user) {
    return NextResponse.json({ ok: false, message: 'Utente non autenticato.' }, { status: 401 })
  }

  const { error } = await supabase.from('user_menu_config').delete().eq('user_id', user.id)

  if (error && !tabellaMancante(error)) {
    console.error('Menu, errore ripristino:', { message: error.message, code: error.code })
    return NextResponse.json({ ok: false, message: 'Non è stato possibile ripristinare il menu.' }, { status: 500 })
  }

  return NextResponse.json({ ok: true, config: null })
}
