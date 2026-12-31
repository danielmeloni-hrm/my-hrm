import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'

/**
 * Solo lato server: l'utente della richiesta è un account HRM con email
 * confermata? (stessa regola di dashboard e Knowledge). Le route /api
 * non passano dal middleware: ognuna lo controlla da sé.
 */

const DOMINI_HRM = ['hrm.group']

export async function statoUtenteHrm(): Promise<200 | 401 | 403> {
  const cookieStore = await cookies()
  const supabase = createServerClient(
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
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()
  if (error || !user) return 401
  const dominio = user.email?.split('@')[1]?.toLowerCase()
  if (!user.email_confirmed_at || !dominio || !DOMINI_HRM.includes(dominio)) return 403
  return 200
}
