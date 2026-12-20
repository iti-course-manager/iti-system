import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { GlobalTableResizer } from "@/components/ui/global-table-resizer";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ITI Course Manager",
  description: "Course management dashboard powered by Google Sheets",
  icons: {
    icon: "/ITI_icon.png",
  },
};

// Applies the persisted theme before first paint (no flash of wrong theme).
// Mirrors lib/theme.ts resolveTheme: iti-theme = light | dark | system.
const NO_FLASH_THEME = `(function(){try{var t=localStorage.getItem('iti-theme')||'system';var d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light';document.documentElement.style.colorScheme=d?'dark':'light';}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full">
        <script dangerouslySetInnerHTML={{ __html: NO_FLASH_THEME }} />
        <ThemeProvider>
          {children}
          <GlobalTableResizer />
        </ThemeProvider>
      </body>
    </html>
  );
}
