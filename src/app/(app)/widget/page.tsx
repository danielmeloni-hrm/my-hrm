import { redirect } from 'next/navigation'

/** La pagina dei widget ora sta in Impostazioni › Widget. */
export default function WidgetRedirect() {
  redirect('/settings/widget')
}
