import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import ThemeProvider from "@/components/ThemeProvider";
import { THEME_INIT_SCRIPT } from "@/lib/theme-script";
import { NAV_INIT_SCRIPT } from "@/lib/nav-mode-script";

/*
 * Font del design system HRM Group, inclusi nel progetto (src/fonts, licenza
 * OFL) invece di arrivare da Google Fonts: Google serve alcuni font con URL
 * "fonts.gstatic.com/l/font?kit=…&skey=…" che Turbopack (Next 16.1) non
 * riesce a risolvere, e il build su Vercel si fermava. Così il build non
 * dipende più dalla rete. Solo il sottoinsieme "latin", che copre l'italiano.
 * next/font/local li espone come variabili CSS; globals.css le collega a
 * --font-sans, --font-serif e --font-mono di docs/design/tokens.css.
 */
const bricolage = localFont({
  // Variabile: peso 200–800 e dimensione ottica 12–96.
  src: "../fonts/bricolage-grotesque/BricolageGrotesque-latin-opsz-wght.woff2",
  weight: "200 800",
  style: "normal",
  variable: "--font-bricolage",
  display: "swap",
  fallback: ["Helvetica Neue", "system-ui", "sans-serif"],
});

const newsreader = localFont({
  src: "../fonts/newsreader/Newsreader-latin-400-italic.woff2",
  weight: "400",
  style: "italic",
  variable: "--font-newsreader",
  display: "swap",
  fallback: ["Times New Roman", "Georgia", "serif"],
});

const jetbrainsMono = localFont({
  // Variabile: peso 100–800.
  src: "../fonts/jetbrains-mono/JetBrainsMono-latin-wght.woff2",
  weight: "100 800",
  style: "normal",
  variable: "--font-jetbrains",
  display: "swap",
  fallback: ["ui-monospace", "SF Mono", "Menlo", "monospace"],
});

export const metadata: Metadata = {
  title: "MyHRM",
  description: "MyHRM Platform",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F4EFE6" },
    { media: "(prefers-color-scheme: dark)", color: "#050C26" },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="it"
      data-theme="light"
      data-nav="side"
      className={`${bricolage.variable} ${newsreader.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Applica il tema prima del primo paint, così non si vede il lampo del tema sbagliato. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        {/* Posizione del menu (laterale o in basso) prima del rendering. */}
        <script dangerouslySetInnerHTML={{ __html: NAV_INIT_SCRIPT }} />
      </head>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
